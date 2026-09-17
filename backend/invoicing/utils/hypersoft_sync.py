"""
Hypersoft -> the application synchronisation, launched from the "Import Hypersoft" page.

1. copy_to_work(): the company folder chosen by the user (under the Hypersoft folder shared
   read-only with the container, HYPERSOFT_SOURCE_DIR) is copied to the work folder
   (hypersoft_dossier, mounted on /hypersoft). The new copy replaces the previous one only
   once it is complete, so the work folder always holds exactly one company folder.
2. synchronise(): reads the copy and ADDS what the application does not have yet:
   * accounts of the chart (existing ones only get their Hypersoft name),
   * suppliers (existing ones only get their Hypersoft name: currency, terms and bank
     details entered in the application are kept),
   * articles, one per expense account used in purchases (existing articles untouched),
   * open supplier invoices that are not in the application yet,
   * payments made in Hypersoft on invoices taken over from Hypersoft: when Hypersoft owes a
     supplier less than the application, the difference is recorded as a payment
     (reference HYPERSOFT-SYNC), oldest invoices first. An amount owed is never increased.
   Invoices entered in the application (and exported to Hypersoft) are recognised by their number
   or their amount and are never imported a second time nor paid by the synchronisation.

The analysis runs the same code inside a transaction that is rolled back, so the preview
shows exactly what the import will do.
"""

import logging
import os
import shutil
import time
from collections import Counter, defaultdict
from dataclasses import dataclass, field
from datetime import date
from decimal import Decimal
from typing import Dict, List

from django.conf import settings
from django.db import transaction
from django.utils import timezone

from invoicing.utils import hypersoft_hf55 as hf
from invoicing.utils.factures_ouvertes import (IMPORT_ARTICLE_CODE, STANDARD_VAT_RATE, extract_open_invoices,
                                              import_rows, is_supplier_account, is_vat_account, parse_code,
                                              write_workbook)

logger = logging.getLogger(__name__)

REQUIRED_FILES = ("CG", "MV", "JO", "TI")
SYNC_PAYMENT_REFERENCE = "HYPERSOFT-SYNC"
SUPPLIER_PREFIX = "4011"
SUPPLIER_CODE_LENGTH = 10
TOLERANCE = Decimal("1")          # XOF
MAX_DETAILS = 200


class SyncError(Exception):
    """Message meant for the user (French)."""


class _Rollback(Exception):
    pass


# ----------------------------------------------------------------------------- folders

def source_mount() -> str:
    return settings.HYPERSOFT_SOURCE_MOUNT


def work_dir() -> str:
    return settings.HYPERSOFT_WORK_DIR


def source_configured() -> bool:
    mount = source_mount()
    return os.path.isdir(mount) and bool(os.listdir(mount))


def _has_file(folder: str, name: str) -> bool:
    return any(os.path.isfile(os.path.join(folder, n)) for n in (name + ".FIC", name + ".fic", name.lower() + ".fic"))


def is_company_folder(folder: str) -> bool:
    return os.path.isdir(folder) and all(_has_file(folder, n) for n in REQUIRED_FILES)


_FOLDER_CACHE = {"at": 0.0, "key": None, "value": []}
FOLDER_CACHE_SECONDS = 60


def list_source_folders(limit: int = 50) -> List[str]:
    """Company folders found in the shared Hypersoft folder (one or two levels), host paths.
    Scanning a Windows folder shared with Docker is slow: the list is kept for a minute."""
    key = (source_mount(), settings.HYPERSOFT_SOURCE_HOST_DIR, limit)
    if _FOLDER_CACHE["key"] == key and time.time() - _FOLDER_CACHE["at"] < FOLDER_CACHE_SECONDS:
        return list(_FOLDER_CACHE["value"])
    value = _scan_source_folders(limit)
    _FOLDER_CACHE.update(at=time.time(), key=key, value=value)
    return list(value)


def _scan_source_folders(limit: int) -> List[str]:
    mount = source_mount()
    found = []
    if not os.path.isdir(mount):
        return found
    for level1 in sorted(os.listdir(mount)):
        path1 = os.path.join(mount, level1)
        if is_company_folder(path1):
            found.append(level1)
        elif os.path.isdir(path1):
            try:
                found.extend(f"{level1}/{n}" for n in sorted(os.listdir(path1))
                             if is_company_folder(os.path.join(path1, n)))
            except OSError:
                continue
        if len(found) >= limit:
            break
    return [to_host_path(os.path.join(mount, f)) for f in found[:limit]]


def to_host_path(container_path: str) -> str:
    """Container path under the source mount -> path as typed on the server (Windows)."""
    host_root = (settings.HYPERSOFT_SOURCE_HOST_DIR or "").rstrip("\\/")
    rel = os.path.relpath(container_path, source_mount())
    rel = "" if rel == "." else rel
    if not host_root:
        return rel
    return host_root + ("\\" + rel.replace("/", "\\") if rel else "")


def resolve_source(user_path: str) -> str:
    """Path typed by the user (Windows path under HYPERSOFT_SOURCE_DIR, or relative) -> container path."""
    if not source_configured():
        raise SyncError("Le dossier Hypersoft du serveur n'est pas partagé avec l'application "
                        "(HYPERSOFT_SOURCE_DIR dans .env).")
    typed = (user_path or "").strip().strip('"').replace("\\", "/").rstrip("/")
    if not typed:
        raise SyncError("Indiquer le chemin du dossier Hypersoft (ex. CRJETC-26).")
    host_root = (settings.HYPERSOFT_SOURCE_HOST_DIR or "").replace("\\", "/").rstrip("/")
    if host_root and typed.lower() == host_root.lower():
        rel = ""
    elif host_root and typed.lower().startswith(host_root.lower() + "/"):
        rel = typed[len(host_root) + 1:]
    elif ":" in typed or typed.startswith("/"):
        raise SyncError(f"Le dossier doit se trouver dans {settings.HYPERSOFT_SOURCE_HOST_DIR or 'le dossier partage'}.")
    else:
        rel = typed
    mount = os.path.realpath(source_mount())
    candidate = os.path.realpath(os.path.join(mount, rel))
    if candidate != mount and not candidate.startswith(mount + os.sep):
        raise SyncError("Chemin refusé.")
    if not os.path.isdir(candidate):
        raise SyncError(f"Dossier introuvable : {user_path}")
    if not is_company_folder(candidate):
        raise SyncError(f"{user_path} n'est pas un dossier de société Hypersoft "
                        f"(fichiers attendus : {', '.join(n + '.FIC' for n in REQUIRED_FILES)}).")
    return candidate


def folder_signature(folder: str) -> str:
    parts = []
    for name in sorted(os.listdir(folder)):
        path = os.path.join(folder, name)
        if os.path.isfile(path):
            stat = os.stat(path)
            parts.append(f"{name}:{stat.st_size}:{int(stat.st_mtime)}")
    return "|".join(parts)


def current_work_folder():
    base = work_dir()
    if not os.path.isdir(base):
        return None
    folders = [n for n in sorted(os.listdir(base))
               if not n.startswith(".") and is_company_folder(os.path.join(base, n))]
    return os.path.join(base, folders[-1]) if folders else None


def copy_to_work(source: str) -> str:
    """Copy the company folder to the work folder, then remove everything else there."""
    base = work_dir()
    if not os.path.isdir(base):
        raise SyncError(f"Dossier de travail absent : {base}")
    name = os.path.basename(source.rstrip("/"))
    staging = os.path.join(base, f".copie-{int(time.time())}")
    try:
        shutil.copytree(source, staging)
    except (OSError, shutil.Error) as exc:
        shutil.rmtree(staging, ignore_errors=True)
        raise SyncError(f"Copie impossible (fichier ouvert dans Hypersoft ?) : {exc}") from exc
    if not is_company_folder(staging):
        shutil.rmtree(staging, ignore_errors=True)
        raise SyncError("La copie est incomplète : opération annulée, l'ancien dossier est conservé.")
    for entry in os.listdir(base):
        path = os.path.join(base, entry)
        if path == staging:
            continue
        if os.path.isdir(path) and not os.path.islink(path):
            shutil.rmtree(path)
        else:
            os.remove(path)
    final = os.path.join(base, name)
    os.rename(staging, final)
    return final


# ----------------------------------------------------------------------------- result

@dataclass
class SyncResult:
    execute: bool
    folder: str
    counts: Dict[str, Dict[str, object]] = field(default_factory=lambda: defaultdict(dict))
    details: Dict[str, List[list]] = field(default_factory=lambda: defaultdict(list))
    anomalies: List[str] = field(default_factory=list)

    def detail(self, sheet: str, row: list):
        self.details[sheet].append(row)

    def as_summary(self) -> dict:
        def clean(value):
            if isinstance(value, Decimal):
                return float(value)
            if isinstance(value, dict):
                return {k: clean(v) for k, v in value.items()}
            if isinstance(value, list):
                return [clean(v) for v in value]
            return value
        return clean({
            "dossier": os.path.basename(self.folder),
            "execute": self.execute,
            **self.counts,
            "anomalies": self.anomalies[:MAX_DETAILS],
            "exemples": {k: [r for r in v if r[2] != "déjà présente"][:15] for k, v in self.details.items()},
        })


# ----------------------------------------------------------------------------- referentials

def _account_type(code: str) -> str:
    from invoicing.management.commands.hypersoft_import_referentiels import account_type_for
    return account_type_for(code)


def sync_accounts(accounts, origin: str, result: SyncResult):
    from invoicing.models import GLAccount
    valid = {a.code: a for a in accounts if a.code and a.code.isdigit() and not a.code.startswith("9")}
    existing = {g.code: g for g in GLAccount.objects.all()}
    codes = set(valid) | set(existing)

    def parent_of(code):
        for length in range(len(code) - 1, 0, -1):
            if code[:length] in codes:
                return code[:length]
        return None

    created = renamed = 0
    for code in sorted(valid, key=lambda c: (len(c), c)):
        name = (valid[code].name or code)[:100]
        current = existing.get(code)
        if current is None:
            parent_code = parent_of(code)
            parent = existing.get(parent_code) if parent_code else None
            obj = GLAccount.objects.create(
                code=code, name=name, type=_account_type(code), account_class=code[0],
                subclass=code[:2] if len(code) >= 2 else None, level=(parent.level + 1) if parent else 1,
                parent_account=parent, allow_posting=True, is_active=True, description=origin)
            existing[code] = obj
            if parent is not None and parent.allow_posting:
                GLAccount.objects.filter(pk=parent.pk).update(allow_posting=False)
            created += 1
            result.detail("Comptes", [code, name, "nouveau"])
        elif valid[code].name and current.name != name:
            result.detail("Comptes", [code, name, f"renomme (avant : {current.name})"])
            GLAccount.objects.filter(pk=code).update(name=name)
            renamed += 1
    result.counts["comptes"] = {"lus": len(valid), "nouveaux": created, "renommes": renamed}


def sync_suppliers(accounts, third_parties, origin: str, result: SyncResult):
    from invoicing.models import Currency, GLAccount, Supplier
    xof = Currency.objects.filter(code="XOF").first()
    if xof is None:
        raise SyncError("Devise XOF absente de l'application.")
    by_code = {tp.code.zfill(6): tp for tp in third_parties if tp.kind.strip().upper().startswith("F") and tp.code}
    subs = [a for a in accounts if a.code.startswith(SUPPLIER_PREFIX) and len(a.code) == SUPPLIER_CODE_LENGTH]
    existing = {s.code: s for s in Supplier.objects.all()}
    created = renamed = 0
    for account in sorted(subs, key=lambda a: a.code):
        code = account.code[len(SUPPLIER_PREFIX):]
        tp = by_code.get(code)
        name = (account.name or (tp.name if tp else "") or account.code)[:100]
        supplier = existing.get(code)
        if supplier is None:
            gl = GLAccount.objects.filter(code=account.code).first()
            if gl is None:
                parent = GLAccount.objects.filter(code=SUPPLIER_PREFIX).first()
                gl = GLAccount.objects.create(
                    code=account.code, name=name, type="liability", account_class="4", subclass="40",
                    level=(parent.level + 1) if parent else 3, parent_account=parent,
                    allow_posting=True, is_active=True, description=origin)
            Supplier.objects.create(code=code, legal_name=name, currency=xof, default_gl=gl,
                                    payment_terms=30, is_active=True, category="Hypersoft")
            created += 1
            result.detail("Fournisseurs", [code, name, "nouveau"])
        elif account.name and supplier.legal_name != name:
            result.detail("Fournisseurs", [code, name, f"renomme (avant : {supplier.legal_name})"])
            Supplier.objects.filter(pk=code).update(legal_name=name)
            renamed += 1
    result.counts["fournisseurs"] = {"lus": len(subs), "nouveaux": created, "renommes": renamed}


def expense_accounts_used(entries):
    """(Counter of purchase pieces per expense account, Counter of those with recoverable VAT)."""
    pieces = defaultdict(list)
    for e in entries:
        pieces[(e.journal, e.piece, e.entry_date)].append(e)
    used, with_vat = Counter(), Counter()
    for lines in pieces.values():
        if not any(is_supplier_account(l.account) and l.credit > 0 for l in lines):
            continue
        has_vat = any(is_vat_account(l.account) and l.debit > 0 for l in lines)
        for account in {l.account for l in lines if l.account[:1] in "236" and l.debit > 0}:
            used[account] += 1
            with_vat[account] += has_vat
    return used, with_vat


def sync_articles(entries, names: Dict[str, str], result: SyncResult):
    from invoicing.models import Article, Currency, GLAccount, VATRate
    used, with_vat = expense_accounts_used(entries)
    xof = Currency.objects.filter(code="XOF").first()
    standard = VATRate.objects.filter(rate=STANDARD_VAT_RATE, is_active=True).first()
    zero = VATRate.objects.filter(rate=0, is_active=True).first()
    if not (xof and standard and zero):
        raise SyncError("Devise XOF et taux de TVA 18 % et 0 % requis.")
    existing = set(Article.objects.values_list("code", flat=True))
    created = 0
    for account, count in sorted(used.items()):
        if account in existing:
            continue
        gl = GLAccount.objects.filter(code=account).first()
        if gl is None:
            result.anomalies.append(f"Article {account} non créé : compte absent du plan comptable")
            continue
        share = with_vat[account] / count
        rate = standard if share >= 0.5 else zero
        name = names.get(account, account)
        Article.objects.create(
            code=account, name=f"{name[:88]} ({account})", type="product" if account.startswith("60") else "service",
            default_gl=gl, default_vat=rate, currency=xof, is_active=True,
            description=f"Créé depuis Hypersoft : compte {account}, {count} facture(s), "
                        f"{share:.0%} avec TVA recuperable")
        created += 1
        result.detail("Articles", [account, name, f"TVA {rate.rate} %", count])
    result.counts["articles"] = {"comptes_utilises": len(used), "nouveaux": created}


# ----------------------------------------------------------------------------- invoices and payments

def _xof(amount, invoice) -> Decimal:
    return (amount * invoice.fx_rate).quantize(Decimal("0.01"))


def _is_takeover(invoice) -> bool:
    return any(line.code_art == IMPORT_ARTICLE_CODE for line in invoice.lines.all())


def _record_status(invoice, user) -> bool:
    """
    Update remaining amount and status after a payment found in Hypersoft, without the
    notifications of Invoice.save() (one per invoice). A fully paid invoice goes straight to
    payment_posted: its payment is already in Hypersoft, nothing is to be exported.
    Returns True when the invoice is fully paid.
    """
    from django.contrib.contenttypes.models import ContentType
    from invoicing.models import Invoice, StatusHistory

    fresh = Invoice.objects.get(pk=invoice.pk)
    remaining = fresh.recompute_remaining()
    now = timezone.now()
    content_type = ContentType.objects.get_for_model(Invoice)
    changes = []
    values = {"remaining_amount": remaining}
    if remaining <= Decimal("0.01"):
        values.update(remaining_amount=Decimal("0"), status="payment_posted", paid_full_at=now,
                      paid_full_by=user, payment_posted_at=now, payment_posted_by=user)
        changes = [(fresh.status, "paid_full"), ("paid_full", "payment_posted")]
    elif fresh.status != "paid_partial":
        values.update(status="paid_partial", paid_partial_at=now, paid_partial_by=user)
        changes = [(fresh.status, "paid_partial")]
    Invoice.objects.filter(pk=fresh.pk).update(**values)
    for before, after in changes:
        StatusHistory.objects.create(content_type=content_type, object_id=fresh.pk, from_status=before,
                                     to_status=after, changed_by=user)
    return remaining <= Decimal("0.01")


def sync_invoices(rows, summary, user, result: SyncResult):
    from invoicing.models import Invoice, PaymentRecord, Supplier

    payable = Invoice.PAYABLE_STATUSES
    suppliers = {s.code: s for s in Supplier.objects.all()}

    def supplier_for(code):
        code = parse_code(code)
        return suppliers.get(code) or (suppliers.get(code.zfill(6)) if code.isdigit() else None)

    invoices_by_supplier = defaultdict(list)
    for inv in (Invoice.objects.exclude(status="draft").select_related("supplier")
                .prefetch_related("lines")):
        invoices_by_supplier[inv.supplier_id].append(inv)

    matched = set()
    new_rows = []
    hypersoft_open = defaultdict(Decimal)       # per supplier, excluding invoices entered in the application
    targets = defaultdict(dict)                 # supplier -> {invoice pk: Hypersoft amount still owed}
    already = native = 0
    for row in rows:
        supplier = supplier_for(row["code_fournisseur"])
        if supplier is None:
            new_rows.append(row)          # import_rows reports the unknown supplier
            continue
        ttc, remaining = row["montant_ttc"], row["montant_ttc"] - row["deja_paye"]
        candidates = [i for i in invoices_by_supplier[supplier.pk] if i.pk not in matched]
        number = str(row["numero_facture"]).upper()
        found = next((i for i in candidates if i.invoice_number.upper() == number), None)
        if found is None:
            found = next((i for i in candidates if abs(_xof(i.total_ttc, i) - ttc) <= TOLERANCE
                          and i.status in payable + ("paid_full", "payment_posted")), None)
        if found is None:
            new_rows.append(row)
            hypersoft_open[supplier.pk] += remaining
            continue
        matched.add(found.pk)
        if _is_takeover(found):
            already += 1
            if not found.label and not found.notes and (row.get("designation") or row.get("observation")):
                # invoices imported before the label/notes fields existed
                Invoice.objects.filter(pk=found.pk).update(label=str(row.get("designation") or "")[:255],
                                                           notes=str(row.get("observation") or ""))
            hypersoft_open[supplier.pk] += remaining
            targets[supplier.pk][found.pk] = remaining
            result.detail("Factures", [supplier.code, found.invoice_number, "déjà présente",
                                       f"reste Hypersoft {remaining:,.0f} / application "
                                       f"{_xof(found.remaining_amount, found):,.0f}".replace(",", " ")])
        else:
            native += 1
            result.detail("Factures", [supplier.code, found.invoice_number, "saisie dans l'application, ignorée"])

    # new invoices
    imported = import_rows(new_rows, user)
    for line in imported.lines:
        _, code, number, action, message = line
        if action == "ERREUR":
            result.anomalies.append(f"Facture {code} {number} non importée : {message}")
        result.detail("Factures", [code, number, action, message])
    result.counts["factures"] = {
        "hypersoft": len(rows), "deja_presentes": already, "saisies_jetcontrol": native,
        "nouvelles": imported.created, "dont_partiellement_payees": imported.partial,
        "ignorees": imported.skipped, "erreurs": imported.errors,
        "montant_nouveau": sum((r["montant_ttc"] - r["deja_paye"] for r in new_rows), Decimal("0")),
    }

    # payments recorded in Hypersoft on invoices taken over from Hypersoft
    today = timezone.now().date()
    note = (f"Réglé dans Hypersoft : constaté le {today:%d/%m/%Y} lors de la synchronisation "
            f"du dossier {os.path.basename(result.folder)}.")
    paid_invoices = settled = 0
    paid_total = Decimal("0")
    blocked = []
    takeover = (Invoice.objects.filter(status__in=payable, lines__code_art=IMPORT_ARTICLE_CODE)
                .distinct().select_related("supplier").order_by("invoice_date", "created_at"))
    by_supplier = defaultdict(list)
    for inv in takeover:
        by_supplier[inv.supplier_id].append(inv)
    for supplier_pk, invoices in by_supplier.items():
        owed_jc = sum((_xof(i.remaining_amount, i) for i in invoices), Decimal("0"))
        excess = owed_jc - hypersoft_open[supplier_pk]
        if excess <= TOLERANCE:
            continue
        known = targets[supplier_pk]
        # invoices Hypersoft still shows, reduced to its amount first; then the others, oldest first
        plan = []
        for inv in invoices:
            if inv.pk in known:
                plan.append((0, inv, max(Decimal("0"), _xof(inv.remaining_amount, inv) - known[inv.pk])))
        for inv in invoices:
            if inv.pk not in known:
                plan.append((1, inv, _xof(inv.remaining_amount, inv)))
        for _, inv, reducible in plan:
            if excess <= TOLERANCE:
                break
            amount_xof = min(reducible, excess)
            if amount_xof <= TOLERANCE:
                continue
            if inv.payments.filter(batch__isnull=False).exclude(batch__status__in=("paid", "posted")).exists():
                blocked.append(inv.invoice_number)
                continue
            amount = (amount_xof / inv.fx_rate).quantize(Decimal("0.01"))
            PaymentRecord.objects.bulk_create([PaymentRecord(
                invoice=inv, payment_date=today, payment_method="other", reference_number=SYNC_PAYMENT_REFERENCE,
                amount=amount, notes=note, created_by=user)])
            full = _record_status(inv, user)
            settled += full
            excess -= amount_xof
            paid_invoices += 1
            paid_total += amount_xof
            result.detail("Paiements", [inv.supplier_id, inv.invoice_number, float(amount_xof),
                                        "soldée" if full else "partielle"])
    for number in blocked:
        result.anomalies.append(f"Facture {number} : payée dans Hypersoft mais dans un lot de paiement non payé, "
                                "à vérifier")
    result.counts["paiements"] = {"factures": paid_invoices, "soldees": settled, "montant": paid_total}

    for s in summary:
        if s["remarque"].startswith("ECART") or s["solde"] < 0:
            balance = f"{s['solde']:,.0f}".replace(",", " ")
            result.anomalies.append(f"Fournisseur {s['code']} {s['nom']} : {s['remarque']} "
                                    f"(solde Hypersoft {balance})")


# ----------------------------------------------------------------------------- accounting data

CLOSING_JOURNAL_KIND = 5          # Hypersoft "Résultat de la période" (Z-RES)
OPENING_JOURNAL = "AN"            # opening entries ("report à nouveau"), dated the previous year-end
CUSTOMER_PREFIX = "411"
NOT_CUSTOMER_PREFIXES = ("4117", "4118", "4119")   # retentions and generic customer accounts
ENTRY_BATCH = 2000


def fiscal_year_of(folder_name: str, entries) -> int:
    years = Counter(e.entry_date.year for e in entries if e.entry_date and e.journal != OPENING_JOURNAL)
    if years:
        return years.most_common(1)[0][0]
    digits = "".join(ch for ch in folder_name[-2:] if ch.isdigit())
    return 2000 + int(digits) if len(digits) == 2 else None


def sync_sites(sites, result: SyncResult, create_only: bool):
    from invoicing.models import HypersoftSite
    existing = {s.code: s for s in HypersoftSite.objects.all()}
    created = renamed = 0
    for site in sites:
        code = (site.code or "").strip()
        if not code:
            continue
        name = (site.name or code).strip()[:100]
        current = existing.get(code)
        if current is None:
            HypersoftSite.objects.create(code=code, name=name)
            existing[code] = HypersoftSite(code=code, name=name)
            created += 1
            result.detail("Chantiers", [code, name, "nouveau"])
        elif not create_only and current.name != name:
            HypersoftSite.objects.filter(pk=code).update(name=name)
            renamed += 1
    result.counts["chantiers"] = {"lus": len(sites), "nouveaux": created, "renommes": renamed}


def sync_customers(accounts, third_parties, result: SyncResult, create_only: bool):
    """Customers = 411 sub-accounts (and third parties of kind C when Hypersoft has any)."""
    from invoicing.models import Customer, GLAccount
    existing = {c.code: c for c in Customer.objects.all()}
    wanted = {}
    for account in accounts:
        code = account.code
        if code.startswith(CUSTOMER_PREFIX) and len(code) >= 6 and not code.startswith(NOT_CUSTOMER_PREFIXES):
            wanted[code] = ((account.name or code).strip()[:100], code)
    for tp in third_parties:
        if tp.kind.strip().upper().startswith("C") and tp.code:
            code = f"C{tp.code.strip()}"
            wanted.setdefault(code, ((tp.name or code).strip()[:100], None))
    gl = {g.code: g for g in GLAccount.objects.filter(code__in=[a for _, a in wanted.values() if a])}
    created = renamed = 0
    for code, (name, account_code) in sorted(wanted.items()):
        current = existing.get(code)
        if current is None:
            Customer.objects.create(code=code, name=name, account=gl.get(account_code))
            created += 1
            result.detail("Clients", [code, name, "nouveau"])
        elif not create_only and current.name != name:
            Customer.objects.filter(pk=code).update(name=name)
            renamed += 1
    result.counts["clients"] = {"lus": len(wanted), "nouveaux": created, "renommes": renamed}


def sync_accounting(folder: str, journals, entries, user, result: SyncResult):
    """Replace the entries and monthly balances of this company folder (only when executing)."""
    from invoicing.models import HypersoftAccountBalance, HypersoftEntry, HypersoftFolder

    name = os.path.basename(folder.rstrip("/"))
    closing = {j.code for j in journals if j.kind == CLOSING_JOURNAL_KIND}
    dated = [e.entry_date for e in entries if e.entry_date]
    fiscal_year = fiscal_year_of(name, entries)
    opening = sum(1 for e in entries if e.journal == OPENING_JOURNAL)
    counts = {
        "exercice": fiscal_year, "ecritures": len(entries), "reports_a_nouveau": opening,
        "ecritures_de_cloture": sum(1 for e in entries if e.journal in closing),
        "premiere_date": min(dated).isoformat() if dated else None,
        "derniere_date": max(dated).isoformat() if dated else None,
        "lignes_avec_chantier": sum(1 for e in entries if (e.site or "").strip()),
    }
    result.counts["comptabilite"] = counts
    if not opening:
        result.anomalies.append(f"{name} : aucune écriture de report à nouveau ; les soldes de ce dossier "
                                "ne comptent que les mouvements de l'exercice.")
    if not result.execute:
        return

    record, _ = HypersoftFolder.objects.update_or_create(name=name, defaults=dict(
        fiscal_year=fiscal_year, first_entry_date=min(dated) if dated else None,
        last_entry_date=max(dated) if dated else None, entry_count=len(entries),
        has_opening_entries=bool(opening), imported_at=timezone.now(), imported_by=user))
    HypersoftAccountBalance.objects.filter(folder=record).delete()
    HypersoftEntry.objects.filter(folder=record).delete()

    batch, totals = [], defaultdict(lambda: [Decimal("0"), Decimal("0")])
    for e in entries:
        is_closing = e.journal in closing
        site = (e.site or "").strip()[:10]
        batch.append(HypersoftEntry(
            folder=record, fiscal_year=fiscal_year, journal=e.journal[:10], entry_date=e.entry_date,
            piece=(e.piece or "")[:20], line_no=e.line_no or 0, account_code=e.account[:20],
            site_code=site, label=(e.label or "")[:120],
            debit=e.debit, credit=e.credit, is_closing=is_closing))
        if len(batch) >= ENTRY_BATCH:
            HypersoftEntry.objects.bulk_create(batch)
            batch = []
        if e.entry_date:
            key = (e.account[:20], site, e.entry_date.replace(day=1), is_closing)
            totals[key][0] += e.debit
            totals[key][1] += e.credit
    if batch:
        HypersoftEntry.objects.bulk_create(batch)
    HypersoftAccountBalance.objects.bulk_create(
        [HypersoftAccountBalance(folder=record, account_code=account, site_code=site, month=month,
                                 is_closing=is_closing, debit=debit, credit=credit, balance=debit - credit)
         for (account, site, month, is_closing), (debit, credit) in totals.items()],
        batch_size=ENTRY_BATCH)
    counts["soldes_mensuels"] = len(totals)


# ----------------------------------------------------------------------------- entry point

def synchronise(folder: str, user, execute: bool, report_path: str = None,
                accounting_only: bool = False) -> SyncResult:
    """
    accounting_only: earlier fiscal years, kept for comparisons. Only the entries, balances,
    new sites and new customers are loaded; accounts, suppliers, articles, invoices and
    payments are left alone (an old folder must not rename or pay anything).
    """
    from invoicing.models import Invoice
    result = SyncResult(execute=execute, folder=folder)
    invalid_before = hf.invalid_amount_count()
    try:
        journals = hf.read_journals(folder)
        accounts = [a for a in hf.read_accounts(folder) if a.code]
        third_parties = hf.read_third_parties(folder)
        sites = hf.read_sites(folder)
        entries = hf.read_entries(folder, journals, accounts, sites)
    except (hf.HF55Error, OSError) as exc:
        raise SyncError(f"Lecture Hypersoft impossible : {exc}") from exc
    if not entries:
        raise SyncError("Aucune écriture lue dans MV.FIC : format de fichier non reconnu.")
    invalid = hf.invalid_amount_count() - invalid_before
    if invalid:
        result.anomalies.append(f"{invalid} montants illisibles ignorés dans MV.FIC")
    names = {a.code: a.name for a in accounts}
    rows, summary = extract_open_invoices(entries, names)
    origin = f"Importe d'Hypersoft ({os.path.basename(folder)}) le {date.today():%d/%m/%Y}"
    owed = sum((s["solde"] for s in summary if s["solde"] > 0), Decimal("0"))
    result.counts["lecture"] = {"ecritures": len(entries), "comptes": len(accounts),
                                "reports_a_nouveau": sum(1 for e in entries if e.journal == "AN")}

    result.counts["mode"] = {"comptabilite_seulement": accounting_only}
    try:
        with transaction.atomic():
            if not accounting_only:
                sync_accounts(accounts, origin, result)
                sync_suppliers(accounts, third_parties, origin, result)
                sync_articles(entries, names, result)
            sync_sites(sites, result, create_only=accounting_only)
            sync_customers(accounts, third_parties, result, create_only=accounting_only)
            sync_accounting(folder, journals, entries, user, result)
            if not accounting_only:
                sync_invoices(rows, summary, user, result)
                open_jc = sum((i.remaining_amount * i.fx_rate for i in
                               Invoice.objects.filter(status__in=Invoice.PAYABLE_STATUSES)), Decimal("0"))
                result.counts["controle"] = {"du_hypersoft": owed,
                                             "reste_jetcontrol": open_jc.quantize(Decimal("1")),
                                             "ecart": (open_jc - owed).quantize(Decimal("1"))}
            if not execute:
                raise _Rollback()
    except _Rollback:
        pass

    if report_path:
        write_report(report_path, rows, summary, result)
    return result


LABELS = {
    "lecture": ("Lecture d'Hypersoft", {"ecritures": "Écritures lues", "comptes": "Comptes lus",
                                        "reports_a_nouveau": "Lignes de report à nouveau"}),
    "comptes": ("Plan comptable", {"lus": "Comptes dans Hypersoft", "nouveaux": "Nouveaux comptes",
                                   "renommes": "Comptes renommés"}),
    "fournisseurs": ("Fournisseurs", {"lus": "Fournisseurs dans Hypersoft", "nouveaux": "Nouveaux fournisseurs",
                                      "renommes": "Fournisseurs renommés"}),
    "articles": ("Articles", {"comptes_utilises": "Comptes de charge utilisés", "nouveaux": "Nouveaux articles"}),
    "factures": ("Factures ouvertes", {"hypersoft": "Factures ouvertes dans Hypersoft",
                                       "deja_presentes": "Déjà présentes", "saisies_jetcontrol": "Saisies directement",
                                       "nouvelles": "Nouvelles factures",
                                       "dont_partiellement_payees": "dont partiellement payées",
                                       "ignorees": "Ignorées", "erreurs": "En erreur",
                                       "montant_nouveau": "Montant des nouvelles factures (XOF)"}),
    "paiements": ("Paiements faits dans Hypersoft", {"factures": "Factures concernées", "soldees": "Factures soldées",
                                                     "montant": "Montant enregistré (XOF)"}),
    "mode": ("Mode", {"comptabilite_seulement": "Comptabilité seulement (factures non touchées)"}),
    "chantiers": ("Chantiers", {"lus": "Chantiers dans Hypersoft", "nouveaux": "Nouveaux chantiers",
                                "renommes": "Chantiers renommés"}),
    "clients": ("Clients", {"lus": "Clients dans Hypersoft", "nouveaux": "Nouveaux clients",
                            "renommes": "Clients renommés"}),
    "comptabilite": ("Écritures comptables", {"exercice": "Exercice", "ecritures": "Écritures",
                                              "reports_a_nouveau": "Lignes de report à nouveau",
                                              "ecritures_de_cloture": "Écritures de clôture",
                                              "premiere_date": "Première date", "derniere_date": "Dernière date",
                                              "lignes_avec_chantier": "Lignes avec un chantier",
                                              "soldes_mensuels": "Soldes mensuels enregistrés"}),
    "controle": ("Contrôle", {"du_hypersoft": "Dû aux fournisseurs selon Hypersoft (XOF)",
                              "reste_jetcontrol": "Reste à payer dans l'application (XOF)",
                              "ecart": "Écart (XOF)"}),
}
DETAIL_SHEETS = {
    "Comptes": ("Détail comptes", ["Compte", "Nom", "Action"]),
    "Fournisseurs": ("Détail fournisseurs", ["Code", "Nom", "Action"]),
    "Articles": ("Détail articles", ["Compte", "Nom", "TVA", "Factures"]),
    "Factures": ("Détail factures", ["Fournisseur", "Numéro", "Action", "Détail"]),
    "Paiements": ("Détail paiements", ["Fournisseur", "Facture", "Montant XOF", "État"]),
    "Chantiers": ("Détail chantiers", ["Code", "Nom", "Action"]),
    "Clients": ("Détail clients", ["Code", "Nom", "Action"]),
}


def write_report(path: str, rows, summary, result: SyncResult):
    from openpyxl import load_workbook
    from openpyxl.styles import Font

    write_workbook(path, rows, summary, source=result.folder)
    wb = load_workbook(path)
    bold = Font(bold=True)
    sheet = wb.create_sheet("Synthèse", 0)
    sheet.append(["Import Hypersoft", "Import effectué" if result.execute else "Analyse : rien n'a été enregistré"])
    sheet.append(["Dossier", os.path.basename(result.folder)])
    sheet.append(["Date", timezone.localtime().strftime("%d/%m/%Y %H:%M")])
    for group, values in result.counts.items():
        title, labels = LABELS.get(group, (group, {}))
        sheet.append([])
        sheet.append([title])
        sheet.cell(row=sheet.max_row, column=1).font = bold
        for key, value in values.items():
            cell_value = float(value) if isinstance(value, Decimal) else value
            sheet.append([labels.get(key, key.replace("_", " ")), cell_value])
            if isinstance(cell_value, (int, float)):
                sheet.cell(row=sheet.max_row, column=2).number_format = "#,##0"
    sheet.append([])
    sheet.append([f"Points à vérifier ({len(result.anomalies)})"])
    sheet.cell(row=sheet.max_row, column=1).font = bold
    for text in result.anomalies or ["Aucun"]:
        sheet.append([text])
    sheet.column_dimensions["A"].width = 70
    sheet.column_dimensions["B"].width = 36

    for key, (title, header) in DETAIL_SHEETS.items():
        ws = wb.create_sheet(title)
        ws.append(header)
        for cell in ws[1]:
            cell.font = bold
        detail = result.details.get(key, [])
        for row in detail:
            ws.append(row)
        if not detail:
            ws.append(["Aucun élément nouveau : tout est déjà dans l'application."])
        for col, width in zip("ABCD", (14, 45, 30, 50)):
            ws.column_dimensions[col].width = width
    wb.save(path)
