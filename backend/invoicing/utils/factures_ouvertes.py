"""
Open supplier invoices at go-live: Excel template, Hypersoft extraction and import.

Two entry points share the same Excel layout (sheet "Factures"):

* ``hypersoft_factures_ouvertes`` computes the open invoices of a Hypersoft company
  folder and writes them to the template, so the accountant can review them;
* ``import_factures_ouvertes`` loads a template (extracted, corrected or typed by hand)
  into the application.

Imported invoices are ALREADY in Hypersoft. They are created directly in status
``liability_posted`` (or ``paid_partial`` when part was already paid) so that the application
never produces an ``ACH_`` file for them; paying them in the application then produces the
``RGLT_`` files as usual. A payment already made before go-live is stored as a payment
line with neither batch nor advance, so the remaining amount stays right when the application
records the next payments.
"""

from __future__ import annotations

import csv
import re
import unicodedata
from collections import Counter, defaultdict
from dataclasses import dataclass, field
from datetime import date, datetime
from decimal import Decimal, InvalidOperation, ROUND_HALF_UP
from typing import Dict, Iterable, List, Optional

SHEET = "Factures"
SUMMARY_SHEET = "Contrôle par fournisseur"
IMPORT_ARTICLE_CODE = "REPRISE"
PRIOR_PAYMENT_REFERENCE = "REPRISE-HYPERSOFT"
PRIOR_PAYMENT_NOTE = ("Montant déjà réglé avant la mise en service de l'application "
                      "(repris du solde fournisseur Hypersoft).")
DEFAULT_ACCOUNT_CANDIDATES = ("471", "4710", "471000", "4711", "604", "601")
TOLERANCE = Decimal("1")          # XOF rounding tolerance between HT + TVA + autres and TTC
STANDARD_VAT_RATE = Decimal("18")  # Benin; used to split invoices mixing taxed and exempt items
CENT = Decimal("0.01")

# (key, header, required)
COLUMNS = [
    ("code_fournisseur", "Code fournisseur", True),
    ("nom_fournisseur", "Nom fournisseur", False),
    ("numero_facture", "Numéro facture", True),
    ("date_facture", "Date facture", True),
    ("designation", "Désignation", False),
    ("compte", "Compte d'imputation", False),
    ("montant_ht", "Montant HT", False),
    ("montant_tva", "Montant TVA", False),
    ("autres_taxes", "Autres taxes / retenues", False),
    ("montant_ttc", "Montant TTC", True),
    ("devise", "Devise", False),
    ("taux_change", "Taux de change", False),
    ("deja_paye", "Déjà payé", False),
    ("observation", "Observation", False),
]
AMOUNT_KEYS = ("montant_ht", "montant_tva", "autres_taxes", "montant_ttc", "deja_paye")

INSTRUCTIONS = [
    "Jet Contractors : factures fournisseurs ouvertes à reprendre depuis Hypersoft",
    "",
    "Une ligne par facture NON ENTIÈREMENT PAYÉE. Ces factures sont déjà comptabilisées dans Hypersoft :",
    "l'application les crée directement à l'état « Dette comptabilisée » et ne génère donc PAS de fichier ACH_.",
    "",
    "Colonnes obligatoires : Code fournisseur, Numéro facture, Date facture, Montant TTC.",
    "- Code fournisseur : code du fournisseur (ex. 000065 = sous-compte Hypersoft 4011000065).",
    "- Numéro facture : unique par fournisseur.",
    "- Date facture : JJ/MM/AAAA.",
    "- Compte d'imputation : compte de charge ; vide = compte par défaut de l'import.",
    "- Montant HT / TVA / Autres taxes : si vides, HT = TTC et TVA = 0.",
    "  HT + TVA + Autres taxes doit être égal au TTC (à 1 près). Montant TTC = ce qui est dû au fournisseur.",
    "- Autres taxes / retenues : positif pour une taxe ajoutée (AIB grossiste...), NÉGATIF pour une retenue",
    "  à la source (TVA retenue, AIB retenu) ou une remise.",
    "- Devise : XOF par défaut. Pour une facture en devise, montants dans la devise + Taux de change.",
    "- Déjà payé : montant déjà réglé AVANT la mise en service (0 si rien). Une facture entièrement",
    "  payée est ignorée.",
    "",
    "Import : page « Import Hypersoft » de l'application, ou reprise-donnees.bat (simulation d'abord, puis import).",
    "Une facture déjà présente (même fournisseur + même numéro) est ignorée : relancer l'import est sans risque.",
]


# --------------------------------------------------------------------------- parsing helpers

def _norm(text) -> str:
    text = unicodedata.normalize("NFKD", str(text or "")).encode("ascii", "ignore").decode()
    return re.sub(r"[^a-z0-9]+", " ", text.lower()).strip()


HEADER_KEYS = {_norm(header): key for key, header, _ in COLUMNS}


def parse_amount(value) -> Optional[Decimal]:
    if value is None or (isinstance(value, str) and not value.strip()):
        return None
    if isinstance(value, (int, float, Decimal)):
        return Decimal(str(value)).quantize(CENT, rounding=ROUND_HALF_UP)
    text = str(value).strip().replace("\u00a0", "").replace(" ", "")
    if "," in text and "." in text:
        text = text.replace(".", "").replace(",", ".") if text.rfind(",") > text.rfind(".") else text.replace(",", "")
    else:
        text = text.replace(",", ".")
    try:
        return Decimal(text).quantize(CENT, rounding=ROUND_HALF_UP)
    except InvalidOperation:
        raise ValueError(f"montant illisible : {value!r}")


def parse_date(value) -> Optional[date]:
    if value is None or (isinstance(value, str) and not value.strip()):
        return None
    if isinstance(value, datetime):
        return value.date()
    if isinstance(value, date):
        return value
    text = str(value).strip()
    for fmt in ("%d/%m/%Y", "%Y-%m-%d", "%d-%m-%Y", "%d.%m.%Y", "%d/%m/%y"):
        try:
            return datetime.strptime(text, fmt).date()
        except ValueError:
            continue
    raise ValueError(f"date illisible : {value!r}")


def parse_code(value) -> str:
    if value is None:
        return ""
    if isinstance(value, float) and value.is_integer():
        value = int(value)
    return str(value).strip()


# --------------------------------------------------------------------------- Excel I/O

def write_workbook(path: str, rows: Iterable[dict], summary: Optional[List[dict]] = None,
                   source: str = "") -> int:
    """Write the template (with rows, possibly none) and optional control sheet."""
    from openpyxl import Workbook
    from openpyxl.styles import Alignment, Font, PatternFill
    from openpyxl.utils import get_column_letter

    wb = Workbook()
    ws = wb.active
    ws.title = SHEET
    bold = Font(bold=True, color="FFFFFF")
    fill = PatternFill("solid", fgColor="1F4E78")
    for col, (key, header, required) in enumerate(COLUMNS, start=1):
        cell = ws.cell(row=1, column=col, value=header + (" *" if required else ""))
        cell.font = bold
        cell.fill = fill
        cell.alignment = Alignment(wrap_text=True, vertical="center")
    count = 0
    for r, row in enumerate(rows, start=2):
        count += 1
        for col, (key, _, _) in enumerate(COLUMNS, start=1):
            value = row.get(key)
            if isinstance(value, Decimal):
                value = float(value)
            cell = ws.cell(row=r, column=col, value=value)
            if key in AMOUNT_KEYS or key == "taux_change":
                cell.number_format = "#,##0.00" if key == "taux_change" else "#,##0"
            elif key == "date_facture":
                cell.number_format = "DD/MM/YYYY"
            elif key in ("code_fournisseur", "numero_facture", "compte"):
                cell.number_format = "@"
    widths = {"code_fournisseur": 12, "nom_fournisseur": 30, "numero_facture": 20, "date_facture": 12,
              "designation": 50, "compte": 12, "devise": 8, "taux_change": 10, "observation": 45}
    for col, (key, _, _) in enumerate(COLUMNS, start=1):
        ws.column_dimensions[get_column_letter(col)].width = widths.get(key, 14)
    ws.row_dimensions[1].height = 30
    ws.freeze_panes = "A2"
    ws.auto_filter.ref = f"A1:{get_column_letter(len(COLUMNS))}1"

    if summary is not None:
        ss = wb.create_sheet(SUMMARY_SHEET)
        heads = ["Code fournisseur", "Compte", "Nom", "Solde Hypersoft (dû)", "Total ouvert extrait",
                 "Écart", "Factures ouvertes", "Remarque"]
        for col, head in enumerate(heads, start=1):
            c = ss.cell(row=1, column=col, value=head)
            c.font = bold
            c.fill = fill
        for r, s in enumerate(summary, start=2):
            values = [s["code"], s["compte"], s["nom"], float(s["solde"]), float(s["ouvert"]),
                      float(s["solde"] - s["ouvert"]) if s["solde"] > 0 else 0, s["nb"], s["remarque"]]
            for col, v in enumerate(values, start=1):
                c = ss.cell(row=r, column=col, value=v)
                if col in (4, 5, 6):
                    c.number_format = "#,##0"
        for col, w in enumerate([12, 12, 32, 18, 18, 10, 10, 60], start=1):
            ss.column_dimensions[get_column_letter(col)].width = w
        ss.freeze_panes = "A2"

    info = wb.create_sheet("Instructions")
    lines = list(INSTRUCTIONS)
    if source:
        lines += ["", f"Source : {source}", f"Généré le : {datetime.now():%d/%m/%Y %H:%M}"]
    for r, text in enumerate(lines, start=1):
        info.cell(row=r, column=1, value=text).font = Font(bold=(r == 1))
    info.column_dimensions["A"].width = 110
    wb.save(path)
    return count


def read_workbook(path: str) -> List[dict]:
    """Read the template; returns dicts keyed like COLUMNS plus '_ligne' (Excel row number)."""
    from openpyxl import load_workbook

    wb = load_workbook(path, read_only=True, data_only=True)
    ws = wb[SHEET] if SHEET in wb.sheetnames else wb.worksheets[0]
    rows = ws.iter_rows(values_only=True)
    mapping = None
    header_line = 0
    for header_line, row in enumerate(rows, start=1):
        keys = {i: HEADER_KEYS.get(_norm(str(v).rstrip(" *"))) for i, v in enumerate(row) if v is not None}
        keys = {i: k for i, k in keys.items() if k}
        if {"code_fournisseur", "numero_facture"} <= set(keys.values()):
            mapping = keys
            break
        if header_line > 20:
            break
    if mapping is None:
        raise ValueError("en-tete introuvable : il faut au moins les colonnes 'Code fournisseur' et 'Numero facture'")
    missing = [h for k, h, req in COLUMNS if req and k not in mapping.values()]
    if missing:
        raise ValueError("colonnes obligatoires absentes : " + ", ".join(missing))
    out = []
    for line, row in enumerate(rows, start=header_line + 1):
        if not any(v not in (None, "") for v in row):
            continue
        item = {k: row[i] if i < len(row) else None for i, k in mapping.items()}
        item["_ligne"] = line
        out.append(item)
    wb.close()
    return out


# --------------------------------------------------------------------------- import

@dataclass
class ImportResult:
    created: int = 0
    partial: int = 0
    skipped: int = 0
    errors: int = 0
    lines: List[list] = field(default_factory=list)

    def add(self, row, action, message="", invoice=None):
        self.lines.append([row.get("_ligne", ""), parse_code(row.get("code_fournisseur")),
                           parse_code(row.get("numero_facture")), action, message])


def _default_account(code: Optional[str]):
    from invoicing.models import GLAccount
    if code:
        return GLAccount.objects.filter(code=code).first()
    for candidate in DEFAULT_ACCOUNT_CANDIDATES:
        account = GLAccount.objects.filter(code=candidate).first()
        if account:
            return account
    return None


def import_rows(rows: List[dict], user, default_account_code: Optional[str] = None) -> ImportResult:
    """Create the invoices. Call inside transaction.atomic(); raise to roll back a dry run."""
    from django.contrib.contenttypes.models import ContentType
    from django.utils import timezone
    from invoicing.models import (Article, Currency, GLAccount, Invoice, InvoiceLine, PaymentRecord,
                                  StatusHistory, Supplier, VATRate)

    result = ImportResult()
    default_account = _default_account(default_account_code)
    currencies = {c.code: c for c in Currency.objects.all()}
    vat_rates = list(VATRate.objects.filter(is_active=True))
    zero_vat = next((v for v in vat_rates if v.rate == 0), None)
    content_type = ContentType.objects.get_for_model(Invoice)
    now = timezone.now()
    seen = set()
    article = None

    for row in rows:
        try:
            code = parse_code(row.get("code_fournisseur"))
            number = parse_code(row.get("numero_facture"))[:50]
            if not code or not number:
                raise ValueError("code fournisseur et numero de facture obligatoires")
            supplier = Supplier.objects.filter(code=code).first()
            if supplier is None and code.isdigit() and len(code) < 6:
                supplier = Supplier.objects.filter(code=code.zfill(6)).first()
            if supplier is None:
                raise ValueError(f"fournisseur {code} inconnu dans l'application")
            invoice_date = parse_date(row.get("date_facture"))
            if invoice_date is None:
                raise ValueError("date de facture obligatoire")
            ttc = parse_amount(row.get("montant_ttc"))
            if ttc is None or ttc <= 0:
                raise ValueError("montant TTC obligatoire et positif")
            vat = parse_amount(row.get("montant_tva")) or Decimal("0")
            other = parse_amount(row.get("autres_taxes")) or Decimal("0")
            ht = parse_amount(row.get("montant_ht"))
            if ht is None:
                ht = ttc - vat - other
            if ht < 0 or abs(ht + vat + other - ttc) > TOLERANCE:
                raise ValueError(f"HT {ht} + TVA {vat} + autres {other} different du TTC {ttc}")
            paid = parse_amount(row.get("deja_paye")) or Decimal("0")
            if paid < 0:
                raise ValueError("montant déjà payé négatif")

            cur_code = (parse_code(row.get("devise")) or "XOF").upper()
            currency = currencies.get(cur_code)
            if currency is None:
                raise ValueError(f"devise {cur_code} inconnue")
            fx = Decimal("1") if cur_code == "XOF" else parse_amount(row.get("taux_change"))
            if fx is None or fx <= 0:
                raise ValueError(f"taux de change obligatoire pour une facture en {cur_code}")

            account_code = parse_code(row.get("compte"))
            account = GLAccount.objects.filter(code=account_code).first() if account_code else default_account
            if account is None:
                raise ValueError(f"compte {account_code or '(defaut)'} introuvable ; utiliser --compte-defaut")

            if zero_vat is None:
                raise ValueError("aucun taux de TVA à 0 % dans l'application")
            # (amount excl. tax, VAT rate) for each invoice line
            if vat == 0:
                line_specs = [(ht, zero_vat)]
            else:
                if ht <= 0:
                    raise ValueError("TVA sans montant HT")
                pct = vat / ht * 100
                exact = min(vat_rates, key=lambda v: abs(v.rate - pct))
                standard = next((v for v in vat_rates if v.rate == STANDARD_VAT_RATE), None) \
                    or max((v for v in vat_rates if v.rate > 0), key=lambda v: v.rate)
                if abs(exact.rate - pct) <= Decimal("0.5"):
                    line_specs = [(ht, exact)]
                elif pct < standard.rate:
                    # mixed invoice: part taxed at the standard rate, the rest exempt
                    taxable = (vat * 100 / standard.rate).quantize(CENT, rounding=ROUND_HALF_UP)
                    line_specs = [(taxable, standard), (ht - taxable, zero_vat)]
                else:
                    # VAT above the standard rate: the "other taxes" column usually holds part of
                    # the taxable base (a line booked outside the expense accounts)
                    taxable = (vat * 100 / standard.rate).quantize(CENT, rounding=ROUND_HALF_UP)
                    moved = taxable - ht
                    if moved > other + TOLERANCE:
                        raise ValueError(f"TVA de {pct:.2f} % du HT, superieure au taux normal de "
                                         f"{standard.rate} % : verifier HT et TVA")
                    moved = min(moved, other)
                    ht, other = ht + moved, other - moved
                    line_specs = [(ht, standard)]

            key = (supplier.code, number.upper())
            if key in seen:
                result.skipped += 1
                result.add(row, "ignorée", "numéro en double dans le fichier")
                continue
            seen.add(key)
            if Invoice.objects.filter(supplier=supplier, invoice_number=number).exists():
                result.skipped += 1
                result.add(row, "ignorée", "facture déjà présente dans l'application")
                continue
            if paid >= ttc:
                result.skipped += 1
                result.add(row, "ignorée", "facture déjà entièrement payée")
                continue

            if article is None:
                article, _ = Article.objects.get_or_create(
                    code=IMPORT_ARTICLE_CODE,
                    defaults=dict(name="Reprise des factures ouvertes", type="service",
                                  default_gl=account, default_vat=zero_vat,
                                  currency=currencies["XOF"], purchase_price=0,
                                  description="Article technique des factures reprises a la mise en service"),
                )

            invoice = Invoice(
                supplier=supplier, code_tiers=supplier.code, currency=currency, fx_rate=fx,
                total_ht=ht, total_ttc=ttc, remaining_amount=ttc, created_by=user,
                invoice_date=invoice_date, invoice_number=number, document_type="invoice",
                label=str(row.get("designation") or "")[:255], notes=str(row.get("observation") or ""),
            )
            # bulk_create sends no post_save signal: a normal save would notify the author once
            # per imported invoice (hundreds of notifications for a go-live import)
            Invoice.objects.bulk_create([invoice])
            for line_no, (line_ht, line_rate) in enumerate(line_specs, start=1):
                InvoiceLine.objects.create(
                    invoice=invoice, line_no=line_no, article=article, code_art=article.code,
                    gl_account=account, qty=Decimal("1"), unit_price=line_ht, vat_rate=line_rate,
                    tva=line_rate.rate, amount_ht=line_ht,
                )
            Invoice.objects.filter(pk=invoice.pk).update(
                status="liability_posted", validated_at=now, validated_by=user, approved_at=now,
                approved_by=user, liability_posted_at=now, liability_posted_by=user,
            )
            StatusHistory.objects.create(content_type=content_type, object_id=invoice.pk,
                                         from_status="draft", to_status="liability_posted", changed_by=user)
            message = f"{ttc} {cur_code} à payer"
            if paid > 0:
                # payment made before go-live: a manual payment record, counted in the remaining
                # amount (Invoice.recompute_remaining) and shown with its note on the invoice
                PaymentRecord.objects.bulk_create([PaymentRecord(
                    invoice=invoice, payment_date=now.date(), payment_method="other",
                    reference_number=PRIOR_PAYMENT_REFERENCE, amount=paid, notes=PRIOR_PAYMENT_NOTE,
                    created_by=user,
                )])
                Invoice.objects.filter(pk=invoice.pk).update(status="paid_partial", paid_partial_at=now,
                                                             paid_partial_by=user, remaining_amount=ttc - paid)
                StatusHistory.objects.create(content_type=content_type, object_id=invoice.pk,
                                             from_status="liability_posted", to_status="paid_partial",
                                             changed_by=user)
                result.partial += 1
                message = f"{ttc - paid} {cur_code} restant sur {ttc} (déjà payé {paid})"
            result.created += 1
            result.add(row, "créée", message)
        except ValueError as exc:
            result.errors += 1
            result.add(row, "ERREUR", str(exc))
    return result


def write_report(path: str, result: ImportResult) -> None:
    with open(path, "w", newline="", encoding="utf-8-sig") as handle:
        writer = csv.writer(handle, delimiter=";")
        writer.writerow(["ligne Excel", "code fournisseur", "numero facture", "action", "detail"])
        writer.writerows(result.lines)


# --------------------------------------------------------------------------- Hypersoft extraction

SUPPLIER_PREFIX = "4011"
OPENING_JOURNAL = "AN"
# "FACT N°125", "FACTURE N°965008731", "FAC N°0170", "FACT NO 12", "FAC N.12" ; the number
# itself is upper case / digits, so "20FT02121corde" yields "20FT02121".
INVOICE_NUMBER = re.compile(
    r"(?i:\bFA(?:C(?:T(?:URE)?)?)?\.?\s*(?:N\s*[°º]|NO\b\.?|N\.))\s*[:.]?\s*([A-Z0-9][A-Z0-9/_.\-]*)"
)


# SYSCOHADA recoverable VAT (4451 fixed assets, 4452 purchases, 4453 transport, 4454 services,
# 4455 invoices not received). Other 44x accounts (withheld VAT 445600, AIB 447840, VAT on
# behalf of third parties 443300...) are shown in the "other taxes / withholdings" column.
VAT_PREFIXES = ("4451", "4452", "4453", "4454", "4455")


def is_supplier_account(code: str) -> bool:
    return code.startswith(SUPPLIER_PREFIX) and len(code) == 10 and code.isdigit()


def is_expense_account(code: str) -> bool:
    """Part of the amount excl. tax: fixed assets, stock, expenses, prepaid expenses (476)."""
    return code[:1] in "236" or code.startswith("476")


def is_vat_account(code: str) -> bool:
    return code.startswith(VAT_PREFIXES)


def invoice_number_from_label(label: str) -> Optional[str]:
    match = INVOICE_NUMBER.search(label or "")
    if not match:
        return None
    number = match.group(1).strip("-./_")
    return number if len(number) >= 2 else None


def extract_open_invoices(entries, account_names: Dict[str, str]):
    """
    Open supplier invoices from Hypersoft entries (one company folder).

    Per supplier sub-account: invoices are the credit lines (opening items carried forward by
    Hypersoft in the opening journal, and purchases of the year); payments are the debit lines
    and negative credits. The balance still owed is allocated to the most recent invoices,
    oldest settled first. Returns (rows, summary) in the template format.
    """
    pieces = defaultdict(list)
    by_supplier = defaultdict(list)
    for e in entries:
        pieces[(e.journal, e.piece, e.entry_date)].append(e)
        if is_supplier_account(e.account):
            by_supplier[e.account].append(e)

    # usual expense account per supplier, from its purchase pieces
    usual = defaultdict(Counter)
    for key, lines in pieces.items():
        suppliers = {l.account for l in lines if is_supplier_account(l.account) and l.credit > 0}
        expenses = [l for l in lines if l.account[:1] in "236" and l.debit > 0]
        for s in suppliers:
            for l in expenses:
                usual[s][l.account] += l.debit

    rows, summary = [], []
    for account in sorted(by_supplier):
        lines = by_supplier[account]
        # Each line counts by its net effect on the debt: credits, but also cancelled payments
        # (negative debits), increase it; payments and cancelled invoices (negative credits)
        # reduce it.
        invoices, settled = [], Decimal("0")
        for l in lines:
            net = l.credit - l.debit
            if net > 0:
                invoices.append((l, net))
            elif net < 0:
                settled -= net
        balance = sum((amount for _, amount in invoices), Decimal("0")) - settled
        code = account[len(SUPPLIER_PREFIX):]
        name = account_names.get(account, "")
        invoices.sort(key=lambda item: (item[0].entry_date or date.min, item[0].record_no))

        remaining_settlement = settled
        open_items = []
        for inv, amount in invoices:
            if remaining_settlement >= amount:
                remaining_settlement -= amount
                continue
            open_items.append((inv, amount, remaining_settlement))
            remaining_settlement = Decimal("0")

        numbers = Counter()
        total_open = Decimal("0")
        for inv, amount, already in open_items:
            piece = pieces[(inv.journal, inv.piece, inv.entry_date)]
            supplier_credits = sum((l.credit for l in piece if is_supplier_account(l.account) and l.credit > 0),
                                   Decimal("0")) or amount
            share = amount / supplier_credits
            expense_lines = [l for l in piece if is_expense_account(l.account) and l.debit > 0]
            plain_credit = inv.credit > 0 and inv.debit == 0
            notes = []
            if inv.journal == OPENING_JOURNAL or not expense_lines or not plain_credit:
                ht, vat = amount, Decimal("0")
                best = usual[account].most_common(1)
                expense_account = best[0][0] if best else ""
                if inv.journal == OPENING_JOURNAL:
                    notes.append("report a nouveau : date reelle et TVA a verifier")
                elif not plain_credit:
                    notes.append("annulation de paiement ou ligne mixte : a verifier")
                else:
                    notes.append("piece sans ligne de charge : HT = TTC")
            else:
                ht = (sum((l.debit for l in expense_lines), Decimal("0")) * share).quantize(CENT)
                vat = (sum((l.debit - l.credit for l in piece if is_vat_account(l.account)), Decimal("0"))
                       * share).quantize(CENT)
                main_lines = [l for l in expense_lines if l.account[:1] in "236"] or expense_lines
                expense_account = max(main_lines, key=lambda l: l.debit).account
                other_accounts = sorted({l.account for l in piece
                                         if not is_supplier_account(l.account) and not is_expense_account(l.account)
                                         and not is_vat_account(l.account) and (l.debit or l.credit)})
                if other_accounts:
                    notes.append("autres : " + ", ".join(
                        f"{a} {account_names.get(a, '')}".strip() for a in other_accounts))
            other = amount - ht - vat
            if abs(other) < TOLERANCE:
                ht += other
                other = Decimal("0")
            elif other < 0:
                # the supplier is owed less than HT + TVA: VAT or AIB withheld at source, or a discount
                notes.append("montant negatif : retenue a la source (TVA, AIB) ou remise")

            number = invoice_number_from_label(inv.label)
            if not number:
                number = f"{inv.journal}-{inv.piece}"
                notes.append("numero de facture absent du libelle : numero de piece utilise")
            numbers[number.upper()] += 1
            if numbers[number.upper()] > 1:
                number = f"{number}-{numbers[number.upper()]}"
                notes.append("numero en double chez ce fournisseur : suffixe ajoute")
            notes.insert(0, f"Hypersoft {inv.journal} piece {inv.piece}")

            total_open += amount - already
            rows.append(dict(
                code_fournisseur=code, nom_fournisseur=name, numero_facture=number,
                date_facture=inv.entry_date, designation=inv.label, compte=expense_account,
                montant_ht=ht, montant_tva=vat, autres_taxes=other, montant_ttc=amount,
                devise="XOF", taux_change=Decimal("1"), deja_paye=already, observation=" ; ".join(notes),
            ))

        if balance < 0:
            remark = "solde débiteur : avance ou trop-payé, aucune facture ouverte"
        elif balance == 0:
            remark = "solde"
        elif abs(balance - total_open) > TOLERANCE:
            remark = "ECART : paiements non rattachés à une facture, à vérifier"
        else:
            remark = ""
        if balance != 0 or open_items:
            summary.append(dict(code=code, compte=account, nom=name, solde=balance, ouvert=total_open,
                                nb=len(open_items), remarque=remark))
    return rows, summary
