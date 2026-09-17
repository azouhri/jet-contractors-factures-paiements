"""
Usage (in the backend container): python verifier_tableau_de_bord_suite.py <dossier Hypersoft> [CRJETC-24 CRJETC-25 ...]

Independent check of dashboard tabs 6-10 (Fiscalité, Résultats, Factures, Cycle de vie,
Qualité des données), filter "Toutes les années". Accounting figures from the Hypersoft
files, invoice figures from raw SQL, compared with the API answers.
"""
import calendar
import os
import sys
from collections import defaultdict
from datetime import date, timedelta
from decimal import Decimal

import django

os.environ.setdefault("DJANGO_SETTINGS_MODULE", "core.settings")
sys.path.insert(0, "/app")
django.setup()

from django.contrib.auth import get_user_model  # noqa: E402
from django.db import connection  # noqa: E402
from django.utils import timezone  # noqa: E402
from rest_framework.test import APIClient  # noqa: E402

from invoicing.utils import hypersoft_hf55 as hf  # noqa: E402

ROOT = sys.argv[1] if len(sys.argv) > 1 else "/tmp/verif"
NAMES = [n.upper() for n in sys.argv[2:]]      # company folders to read (default: all under ROOT)


def company_folders():
    """Company folders (containing MV.FIC) under ROOT, two levels at most, filtered by NAMES."""
    found = []
    for dirpath, dirnames, filenames in os.walk(ROOT):
        depth = dirpath[len(ROOT):].count(os.sep)
        if any(f.upper() == "MV.FIC" for f in filenames):
            if not NAMES or os.path.basename(dirpath).upper() in NAMES:
                found.append(dirpath)
            dirnames[:] = []
        elif depth >= 2:
            dirnames[:] = []
    if NAMES and len(found) != len(NAMES):
        sys.exit(f"Dossiers demandes {NAMES}, trouves {[os.path.basename(f) for f in found]}")
    return sorted(found)
Z = Decimal(0)
TODAY = timezone.localdate()
results = []


def check(name, expected, actual, tol=1):
    if isinstance(expected, (str, type(None))) or isinstance(actual, (str, type(None))):
        ok = str(expected) == str(actual)
    else:
        ok = abs(float(expected or 0) - float(actual or 0)) <= tol
    results.append((name, expected, actual, ok))


def sql(query, params=()):
    with connection.cursor() as cur:
        cur.execute(query, params)
        return cur.fetchall()


client = APIClient()
client.force_authenticate(get_user_model().objects.filter(is_superuser=True).first())


def api(path, **params):
    response = client.get(path, {"year": "all", **params})
    assert response.status_code == 200, (path, response.status_code)
    return response.json()


taxes = api("/api/invoicing/kpi/fiscalite/")
results_api = api("/api/invoicing/kpi/resultats/")
invoices_api = api("/api/invoicing/dashboard/invoice-insights/")
workflow = api("/api/invoicing/kpi/workflow/")
quality = api("/api/invoicing/kpi/qualite/")
invoice_list = client.get("/api/invoicing/invoices/", {"page_size": 1000}).json()
invoice_list = invoice_list.get("results", invoice_list) if isinstance(invoice_list, dict) else invoice_list

# ------------------------------------------------------------------ Hypersoft files
folders = {}
for path in company_folders():
    name = os.path.basename(path)
    journals = hf.read_journals(path)
    closing = {j.code for j in journals if j.kind == 5}
    entries = hf.read_entries(path, journals, hf.read_accounts(path), hf.read_sites(path))
    years = defaultdict(int)
    for e in entries:
        if e.entry_date and e.journal != "AN":
            years[e.entry_date.year] += 1
    folders[max(years, key=years.get)] = (name, entries, closing)
latest_year = max(folders)
latest_name, latest, latest_closing = folders[latest_year]

# ------------------------------------------------------------------ tab 6: taxes (balances of the latest folder)
OBLIGATIONS = {  # code: account prefixes (seeded rules, CGI 2025)
    "TVA": ("443", "444", "445"),
    "AIB": ("44781", "44784", "44785", "44787"),
    "RET_LOYERS": ("44782",),
    "RET_NON_RESIDENTS": ("44783",),
    "ITS_VPS": ("4472",),
}
live = dict(sql("SELECT code, account_prefixes FROM invoicing_taxobligation WHERE is_active"))
for code, prefixes in OBLIGATIONS.items():
    check(f"T6 Règle {code} (comptes)", ",".join(prefixes), live.get(code, "").replace(" ", ""))
day = dict(sql("SELECT code, deadline_day FROM invoicing_taxobligation"))
shown = {o["code"]: o for o in taxes["obligations"]}
for code, prefixes in OBLIGATIONS.items():
    per_account = defaultdict(Decimal)
    for e in latest:
        if e.account.startswith(prefixes):
            per_account[e.account] += e.debit - e.credit
    per_account = {k: v for k, v in per_account.items() if v}
    if not per_account:
        check(f"T6 {code} carte cachée (aucun solde)", "absente", "absente" if code not in shown else "affichée")
        continue
    o = shown.get(code)
    net = sum(per_account.values())
    check(f"T6 {code} montant net", net, o and o["net"])
    check(f"T6 {code} position", "a_payer" if net < 0 else "a_recuperer", o and o["position"])
    check(f"T6 {code} nombre de comptes", len(per_account), o and len(o["accounts"]), 0)
    for account in (o or {}).get("accounts", []):
        check(f"T6 {code} compte {account['code']}", per_account.get(account["code"]), account["balance"])
    d = day[code]
    this = TODAY.replace(day=min(d, calendar.monthrange(TODAY.year, TODAY.month)[1]))
    if this < TODAY:
        nm = date(TODAY.year + (TODAY.month == 12), TODAY.month % 12 + 1, 1)
        this = nm.replace(day=min(d, calendar.monthrange(nm.year, nm.month)[1]))
    check(f"T6 {code} prochaine échéance", this.isoformat(), o and o["nextDeadline"])

# ------------------------------------------------------------------ tab 7: results by fiscal year
FAMILIES = [("ca", ("70",), 1), ("autres_produits", ("71", "72", "73", "75"), 1), ("achats", ("60",), -1),
            ("transports", ("61",), -1), ("services_exterieurs", ("62", "63"), -1), ("impots_taxes", ("64",), -1),
            ("autres_charges", ("65",), -1), ("personnel", ("66",), -1), ("dotations", ("68", "69"), -1),
            ("reprises", ("78", "79"), 1), ("frais_financiers", ("67",), -1), ("produits_financiers", ("77",), 1),
            ("hao", ("81", "82", "83", "84", "85", "86", "87", "88"), 1), ("impot_resultat", ("89",), -1)]


def pnl(entries, closing):
    f = defaultdict(Decimal)
    for e in entries:
        if e.journal in closing:
            continue
        for key, prefixes, sign in FAMILIES:
            if e.account.startswith(prefixes):
                f[key] += (e.credit - e.debit) if sign > 0 else (e.debit - e.credit)
                break
    g = lambda k: f[k]  # noqa: E731
    f["marge_brute"] = g("ca") - g("achats")
    f["valeur_ajoutee"] = (g("ca") + g("autres_produits") - g("achats") - g("transports") - g("services_exterieurs")
                           - g("impots_taxes") - g("autres_charges"))
    f["ebe"] = f["valeur_ajoutee"] - g("personnel")
    f["resultat_exploitation"] = f["ebe"] + g("reprises") - g("dotations")
    f["resultat_financier"] = g("produits_financiers") - g("frais_financiers")
    f["resultat_net"] = f["resultat_exploitation"] + f["resultat_financier"] + g("hao") - g("impot_resultat")
    return f


rows = {r["month"]: r for r in results_api["months"]}
total = defaultdict(Decimal)
for year, (name, entries, closing) in sorted(folders.items()):
    f = pnl(entries, closing)
    for k, v in f.items():
        total[k] += v
    for key in ("ca", "autres_produits", "achats", "transports", "services_exterieurs", "impots_taxes",
                "autres_charges", "personnel", "dotations", "reprises", "marge_brute", "valeur_ajoutee", "ebe",
                "resultat_exploitation", "resultat_financier", "resultat_net"):
        check(f"T7 {year} {key}", f[key], rows.get(str(year), {}).get(key, 0))
for key in ("ca", "ebe", "resultat_exploitation", "resultat_net"):
    check(f"T7 Total {key}", total[key], results_api["ytd"].get(key))
# the closing entry of a year must give the same net result as the computed one
for year, (name, entries, closing) in sorted(folders.items()):
    closed = sum((e.credit - e.debit) for e in entries if e.journal in closing and e.account.startswith("13"))
    if closed:
        check(f"T7 {year} résultat net = écriture de clôture (compte 13)", closed, pnl(entries, closing)["resultat_net"])

# ------------------------------------------------------------------ tab 8: invoices
counts = dict(sql("SELECT status, count(*) FROM invoicing_invoice GROUP BY status"))
api_counts = {r["status"]: r["count"] for r in invoices_api["invoiceStatusData"]}
check("T8 Total des factures", sum(counts.values()), sum(api_counts.values()), 0)
check("T8 Entièrement payées", counts.get("paid_full", 0) + counts.get("payment_posted", 0),
      api_counts.get("paid_full", 0) + api_counts.get("payment_posted", 0), 0)
check("T8 Comptabilisées", sum(counts.get(s, 0) for s in ("liability_posted", "paid_partial", "paid_full", "payment_posted")),
      sum(api_counts.get(s, 0) for s in ("liability_posted", "paid_partial", "paid_full", "payment_posted")), 0)
check("T8 À payer", sum(counts.get(s, 0) for s in ("validated", "approved", "liability_posted", "paid_partial")),
      sum(api_counts.get(s, 0) for s in ("validated", "approved", "liability_posted", "paid_partial")), 0)
rows = sql("""SELECT i.id, i.status, i.remaining_amount*i.fx_rate, i.invoice_date, s.payment_terms, s.payment_terms_eom,
                     coalesce(i.label,'')||' '||coalesce(i.notes,''), i.invoice_number
              FROM invoicing_invoice i JOIN invoicing_supplier s ON s.code=i.supplier_id
              WHERE i.status IN ('validated','approved','liability_posted','paid_partial') AND i.remaining_amount>0""")
buckets = defaultdict(Decimal)
remaining_by_status = defaultdict(Decimal)
overdue_by_status = defaultdict(lambda: [0, Z])
for _id, status, xof, day_, terms, eom, text, number in rows:
    remaining_by_status[status] += xof
    if 'report a nouveau' in text.lower() or 'report à nouveau' in text.lower() or number.startswith('AN-'):
        buckets["Unknown"] += xof
        continue
    base = day_.replace(day=calendar.monthrange(day_.year, day_.month)[1]) if eom else day_
    late = (TODAY - (base + timedelta(days=terms or 0))).days
    bucket = "Not Due" if late <= 0 else "0-30" if late <= 30 else "31-60" if late <= 60 else "61-90" if late <= 90 else "90+"
    buckets[bucket] += xof
    if late > 0:
        overdue_by_status[status][0] += 1
        overdue_by_status[status][1] += xof
for b in invoices_api["agingBuckets"]:
    check(f"T8 Ancienneté {b['bucket']}", buckets.get(b["bucket"], Z), b["amount"])
for r in invoices_api["invoiceStatusData"]:
    check(f"T8 Reste à payer {r['status']}", remaining_by_status.get(r["status"]), r["amount"])
for r in invoices_api["dueInvoiceStatusData"]:
    check(f"T8 Échu {r['status']} (montant)", overdue_by_status[r["status"]][1], r["amount"])
    check(f"T8 Échu {r['status']} (nombre)", overdue_by_status[r["status"]][0], r["count"], 0)
check("T8 Liste des impayées (lignes)", sum(v[0] for v in overdue_by_status.values()),
      len(invoices_api["allOutstandingInvoices"]), 0)
first = invoices_api["allOutstandingInvoices"][0] if invoices_api["allOutstandingInvoices"] else None
if first:
    inv = sql("""SELECT i.invoice_date, s.payment_terms FROM invoicing_invoice i
                 JOIN invoicing_supplier s ON s.code=i.supplier_id WHERE i.id=%s""", (first["id"],))[0]
    check(f"T8 Facture {first['invoice_number']} jours depuis la facture", (TODAY - inv[0]).days, first["days_outstanding"], 0)
    check(f"T8 Facture {first['invoice_number']} jours de retard",
          (TODAY - inv[0] - timedelta(days=inv[1])).days, first["days_overdue"], 0)
gl = sql("""SELECT l.gl_account_id, sum(l.amount_ht*i.fx_rate) FROM invoicing_invoiceline l
            JOIN invoicing_invoice i ON i.id=l.invoice_id WHERE i.status<>'draft'
            GROUP BY 1 ORDER BY 2 DESC LIMIT 10""")
for (code, amount), row in zip(gl, invoices_api["glDistribution"]):
    check(f"T8 Compte GL {code}", amount, row["amount"] if row["gl_account"].startswith(code) else -1)

# ------------------------------------------------------------------ tab 9: lifecycle
entered = sql("""SELECT count(DISTINCT i.id) FROM invoicing_invoice i
                 WHERE NOT EXISTS (SELECT 1 FROM invoicing_invoiceline l WHERE l.invoice_id=i.id AND l.code_art='REPRISE')""")[0][0]
check("T9 Factures saisies dans l'application", entered, workflow["invoiceCount"], 0)
check("T9 Lignes du tableau Cycle de vie", sum(counts.values()), len(invoice_list), 0)
dates = dict(sql("SELECT id::text, invoice_date FROM invoicing_invoice"))
names = dict(sql("SELECT i.id::text, s.legal_name FROM invoicing_invoice i JOIN invoicing_supplier s ON s.code=i.supplier_id"))
takeover = {r[0] for r in sql("SELECT DISTINCT invoice_id::text FROM invoicing_invoiceline WHERE code_art='REPRISE'")}
check("T9 Date de facture = date Hypersoft (toutes les lignes)", len(invoice_list),
      sum(1 for i in invoice_list if i["invoice_date"] == dates[i["id"]].isoformat()), 0)
check("T9 Nom du fournisseur (toutes les lignes)", len(invoice_list),
      sum(1 for i in invoice_list if i["supplier_name"] == names[i["id"]]), 0)
check("T9 Mention Reprise Hypersoft", len(takeover), sum(1 for i in invoice_list if i["is_takeover"]), 0)

# ------------------------------------------------------------------ tab 10: data quality
sup = defaultdict(Decimal)
for e in latest:
    if e.account.startswith("401"):
        sup[e.account] += e.credit - e.debit
owed = sum(v for v in sup.values() if v > 0)
app_owed = sql("""SELECT coalesce(sum(remaining_amount*fx_rate),0) FROM invoicing_invoice
                  WHERE status IN ('approved','liability_posted','paid_partial')""")[0][0]
gap = quality["gap"] or {}
check("T10 Dû selon Hypersoft", owed, gap.get("du_hypersoft"))
check("T10 Reste à payer dans l'application", app_owed, gap.get("reste_jetcontrol"))
check("T10 Écart", app_owed - owed, gap.get("ecart"))
missing = sql("""SELECT count(*), coalesce(sum(remaining_amount*fx_rate),0) FROM invoicing_invoice
                 WHERE status IN ('validated','approved','liability_posted','paid_partial') AND remaining_amount>0
                 AND notes ILIKE '%%numero de facture absent%%'""")[0]
check("T10 Factures sans numéro (nombre)", missing[0], quality["missingNumbers"]["count"], 0)
check("T10 Factures sans numéro (montant)", missing[1], quality["missingNumbers"]["amount"])
carried = sql("""SELECT count(*) FROM invoicing_invoice
                 WHERE status IN ('validated','approved','liability_posted','paid_partial') AND remaining_amount>0
                 AND (lower(coalesce(label,'')||' '||coalesce(notes,'')) LIKE '%%report a nouveau%%'
                      OR lower(coalesce(label,'')||' '||coalesce(notes,'')) LIKE '%%report à nouveau%%'
                      OR invoice_number LIKE 'AN-%%')""")[0][0]
check("T10 Reports à nouveau", carried, quality["carriedOver"]["count"], 0)
default_terms = sql("""SELECT count(DISTINCT s.code) FROM invoicing_supplier s JOIN invoicing_invoice i ON i.supplier_id=s.code
                       WHERE s.category='Hypersoft' AND s.payment_terms=30 AND NOT s.payment_terms_eom
                       AND i.status IN ('validated','approved','liability_posted','paid_partial') AND i.remaining_amount>0""")[0][0]
check("T10 Fournisseurs au délai par défaut", default_terms, quality["defaultTerms"]["count"], 0)
by_name = {f["name"]: f for f in quality["folders"]}
for year, (name, entries, closing) in sorted(folders.items()):
    f = by_name.get(name, {})
    check(f"T10 {name} écritures", len(entries), f.get("entries"), 0)
    check(f"T10 {name} dernière écriture", max(e.entry_date for e in entries if e.entry_date).isoformat(), f.get("lastEntryDate"))
    check(f"T10 {name} report à nouveau présent", any(e.journal == "AN" for e in entries), f.get("hasOpeningEntries"))
last = sql("SELECT folder, accounting_only FROM invoicing_hypersoftsync WHERE kind='import' AND status='done' ORDER BY created_at DESC LIMIT 1")
if last:
    check("T10 Dernier import (dossier)", last[0][0], quality["lastSync"]["folder"])

bad = [r for r in results if not r[3]]
width = max(len(r[0]) for r in results)
for name, expected, actual, ok in results:
    fmt = (lambda v: f"{float(v or 0):>20,.0f}") if not isinstance(expected, (str, bool, type(None))) else (lambda v: f"{str(v):>20}")
    print(f"{'OK  ' if ok else 'DIFF'} {name:<{width}}  recalculé {fmt(expected)}   appli {fmt(actual)}")
print(f"\n{len(results)} contrôles, {len(results) - len(bad)} identiques, {len(bad)} différences")
