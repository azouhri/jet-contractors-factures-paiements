"""
Usage (in the backend container): python verifier_tableau_de_bord.py <dossier Hypersoft> [CRJETC-24 CRJETC-25 ...]

Independent check of dashboard tabs 1-5 (filter "Toutes les années", today = server date).

* accounting figures: recomputed from the Hypersoft files themselves (MV.FIC lines),
  not from the database;
* invoice figures: raw SQL on the invoice tables;
* app figures: the API responses (in-process client, admin user).
Prints one line per figure: name | recomputed | app | OK / DIFF.
"""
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
    ok = abs(float(expected or 0) - float(actual or 0)) <= tol
    results.append((name, expected, actual, ok))


def sql(query, params=()):
    with connection.cursor() as cur:
        cur.execute(query, params)
        return cur.fetchall()


# ------------------------------------------------------------------ API values
client = APIClient()
client.force_authenticate(get_user_model().objects.filter(is_superuser=True).first()
                          or get_user_model().objects.get(email="admin@jet-contractors.bj"))


def api(path):
    response = client.get(path, {"year": "all"})
    assert response.status_code == 200, (path, response.status_code)
    return response.json()


overview = api("/api/invoicing/dashboard/insights/")
treasury = api("/api/invoicing/kpi/tresorerie/")
debts = api("/api/invoicing/kpi/dettes/")
customers = api("/api/invoicing/kpi/clients/")
suppliers = api("/api/invoicing/kpi/fournisseurs/")
advances = api("/api/invoicing/kpi/avances-fournisseurs/")
sites = api("/api/invoicing/kpi/chantiers/")

# ------------------------------------------------------------------ tab 1: invoices (raw SQL)
OPEN = ("validated", "approved", "liability_posted", "paid_partial")
rows = sql("""
    SELECT i.remaining_amount * i.fx_rate, i.invoice_date, s.payment_terms, s.payment_terms_eom,
           c.code, i.remaining_amount, coalesce(i.label,'') || ' ' || coalesce(i.notes,''), i.invoice_number
    FROM invoicing_invoice i JOIN invoicing_supplier s ON s.code = i.supplier_id
    JOIN invoicing_currency c ON c.code = i.currency_id
    WHERE i.status IN %s AND i.remaining_amount > 0""", (OPEN,))
owed = overdue = due = unknown = Z
for xof, day, terms, eom, cur, rem, text, number in rows:
    owed += xof
    carried = 'report a nouveau' in text.lower() or 'report à nouveau' in text.lower() or number.startswith('AN-')
    if carried:
        unknown += xof
        continue
    base = (date(day.year + (day.month == 12), day.month % 12 + 1, 1) - timedelta(days=1)) if eom else day
    if base + timedelta(days=terms or 0) < TODAY:
        overdue += xof
    else:
        due += xof
m = overview["metrics"]
check("T1 Total à payer", owed, m["outstandingAmount"])
check("T1 Montants échus", overdue, m["overdueAmount"])
check("T1 Montants à échéance", due, overview["totalDueAmount"])
check("T1 Âge inconnu", unknown, m["unknownAgeAmount"])
drafts = sql("SELECT count(*), coalesce(sum(total_ttc*fx_rate),0) FROM invoicing_invoice WHERE status='draft'")[0]
check("T1 Brouillons (montant)", drafts[1], m["draftAmount"])
first = TODAY.replace(day=1)
manual = sql("""SELECT coalesce(sum(p.amount*i.fx_rate),0) FROM invoicing_paymentrecord p
                JOIN invoicing_invoice i ON i.id=p.invoice_id
                WHERE p.payment_date BETWEEN %s AND %s
                AND p.reference_number NOT IN ('REPRISE-HYPERSOFT','HYPERSOFT-SYNC')""", (first, TODAY))[0][0]
batches = sql("""SELECT coalesce(sum(total_amount*fx_rate),0) FROM invoicing_paymentbatch
                 WHERE status IN ('paid','posted') AND payment_date BETWEEN %s AND %s""", (first, TODAY))[0][0]
check("T1 Payé ce mois", manual + batches, m["monthlyPaid"])
invoiced = sql("""SELECT coalesce(sum(total_ttc*fx_rate),0) FROM invoicing_invoice
                  WHERE status<>'draft' AND invoice_date BETWEEN %s AND %s""", (first, TODAY))[0][0]
check("T1 Facturé ce mois", invoiced, m["monthlyInvoiced"])
statuses = dict(sql("SELECT status, count(*) FROM invoicing_invoice GROUP BY status"))
for item in overview["invoiceStatusData"]:
    check(f"T1 Statut {item['name']} (nombre)", statuses.get(item["name"], 0), item["value"], 0)
by_month = {k.strftime('%Y-%m'): (n, a) for k, n, a in sql("""
    SELECT date_trunc('month', invoice_date)::date, count(*), sum(total_ttc*fx_rate) FROM invoicing_invoice
    WHERE NOT (lower(coalesce(label,'')||' '||coalesce(notes,'')) LIKE '%%report a nouveau%%'
               OR lower(coalesce(label,'')||' '||coalesce(notes,'')) LIKE '%%report à nouveau%%'
               OR invoice_number LIKE 'AN-%%')
    GROUP BY 1""")}
for row in overview["monthlyInvoiceData"]:
    n, a = by_month.get(row["monthKey"], (0, 0))
    check(f"T1 Tendance {row['monthKey']} nombre", n, row["count"], 0)
    check(f"T1 Tendance {row['monthKey']} montant", a, row["amount"])
top = sql("""SELECT s.legal_name, sum(i.total_ttc*i.fx_rate) FROM invoicing_invoice i
             JOIN invoicing_supplier s ON s.code=i.supplier_id WHERE i.status<>'draft'
             GROUP BY 1 ORDER BY 2 DESC LIMIT 5""")
for (name, amount), row in zip(top, overview["topSuppliersData"]):
    check(f"T1 Top fournisseur {name[:25]}", amount, row["amount"] if row["supplier"] == name else -1)
by_currency = dict(sql(f"""SELECT currency_id, sum(remaining_amount*fx_rate) FROM invoicing_invoice
                          WHERE status IN {OPEN} AND remaining_amount>0 GROUP BY 1"""))
for row in overview["currencyTable"]:
    check(f"T1 Devise {row['currency']} (XOF)", by_currency.get(row["currency"]), row["outstandingXof"])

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
    year = max(years, key=years.get)
    folders[year] = (name, entries, closing)
latest_year = max(folders)
name, latest, latest_closing = folders[latest_year]
last_day = max(e.entry_date for e in latest if e.entry_date and e.journal not in latest_closing)
print(f"Dossiers lus : {', '.join(f'{v[0]} ({k})' for k, v in sorted(folders.items()))} ; "
      f"dossier le plus récent {name}, dernière écriture {last_day}")


def balance(entries, prefixes, up_to=None, exclude=()):
    out = defaultdict(Decimal)
    for e in entries:
        if e.account.startswith(prefixes) and not (exclude and e.account.startswith(exclude)):
            if up_to is None or (e.entry_date and e.entry_date <= up_to):
                out[e.account] += e.debit - e.credit
    return out


# ------------------------------------------------------------------ tab 2: treasury
cash = balance(latest, ("52", "53", "57"))
t = treasury["totals"]
check("T2 Trésorerie totale", sum(cash.values()), t["total"])
check("T2 Banques", sum(v for k, v in cash.items() if not k.startswith("57")), t["bank"])
check("T2 Caisse", sum(v for k, v in cash.items() if k.startswith("57")), t["cash"])
before = balance(latest, ("52", "53", "57"), up_to=last_day - timedelta(days=30))
check("T2 Variation 30 jours", sum(cash.values()) - sum(before.values()), t["change"])
for row in treasury["accounts"]:
    check(f"T2 Solde {row['code']}", cash.get(row["code"]), row["balance"])
    check(f"T2 Variation {row['code']}", cash.get(row["code"], Z) - before.get(row["code"], Z), row["change"])
first_chart_day = last_day - timedelta(days=89)
check("T2 Courbe 1er jour", sum(balance(latest, ("52", "53", "57"), up_to=first_chart_day).values()),
      treasury["daily"][0]["balance"])
check("T2 Courbe dernier jour", sum(cash.values()), treasury["daily"][-1]["balance"])

# ------------------------------------------------------------------ tab 3: customers
cust = balance(latest, ("41",), exclude=("419",))
receivables = sum(v for v in cust.values() if v > 0)
check("T3 Créances clients", receivables, customers["total"])
check("T3 Créances clients (onglet Trésorerie)", receivables, debts["customerReceivables"])
check("T3 Avances reçues (419)", -sum(balance(latest, ("419",)).values()), customers["advancesReceived"])
for row in customers["customers"]:
    check(f"T3 Solde client {row['code']}", cust.get(row["code"]), row["balance"])
for row in customers["creditBalances"]:
    check(f"T3 Client créditeur {row['code']}", -cust.get(row["code"], Z), row["amount"])
window_start = last_day - timedelta(days=89)
sales = sum(e.debit for _, entries, closing in folders.values() for e in entries
            if e.account.startswith("41") and not e.account.startswith("419") and e.journal != "AN"
            and e.journal not in closing and e.entry_date and window_start <= e.entry_date <= last_day)
check("T3 Ventes 90 jours", sales, customers["dso"]["sales"])
check("T3 Délai moyen d'encaissement (jours)", round(float(receivables) / float(sales) * 90) if sales else 0,
      customers["dso"]["value"], 0)
overdue_total = sum(r["overdue"] for r in customers["customers"])
check("T3 Créances échues = somme des tranches échues",
      sum(sum(v for k, v in r["buckets"].items() if k not in ("Not Due", "Unknown")) for r in customers["customers"]),
      overdue_total)
check("T3 Tranches = solde", receivables, sum(sum(r["buckets"].values()) for r in customers["customers"]))

# ------------------------------------------------------------------ tab 4: suppliers
sup = balance(latest, ("401",))
payables = -sum(v for v in sup.values() if v < 0)
check("T4 Dettes fournisseurs (401)", payables, suppliers["dpo"]["payables"])
check("T4 Dettes fournisseurs (40 hors 409, onglet Trésorerie)",
      -sum(v for v in balance(latest, ("40",), exclude=("409",)).values() if v < 0), debts["supplierDebt"])
start365 = last_day - timedelta(days=364)
purchases365 = sum(e.credit for _, entries, closing in folders.values() for e in entries
                   if e.account.startswith("401") and e.journal != "AN" and e.journal not in closing
                   and e.entry_date and start365 <= e.entry_date <= last_day)
check("T4 Achats 365 jours (DPO)", purchases365, suppliers["dpo"]["purchases"])
first_day = min(e.entry_date for _, entries, _c in folders.values() for e in entries if e.entry_date)
days = min(365, (last_day - first_day).days + 1)
check("T4 Délai moyen de paiement (jours)", round(float(payables) / float(purchases365) * days), suppliers["dpo"]["value"], 0)
per_supplier = defaultdict(Decimal)
for _, entries, closing in folders.values():
    for e in entries:
        if e.account.startswith("401") and e.journal != "AN" and e.journal not in closing:
            per_supplier[e.account] += e.credit
total_purchases = sum(per_supplier.values())
check("T4 Achats (toutes années)", total_purchases, suppliers["totalPurchases"])
top10 = sorted(per_supplier.items(), key=lambda kv: -kv[1])[:10]
check("T4 Poids des 10 premiers (%)", round(float(sum(v for _, v in top10)) / float(total_purchases) * 100, 1),
      suppliers["top10Share"], 0.05)
for (code, amount), row in zip(top10, suppliers["topSuppliers"]):
    check(f"T4 Top {code}", amount, row["amount"] if row["code"] == code else -1)
categories = defaultdict(Decimal)
for _, entries, closing in folders.values():
    for e in entries:
        if e.account[:2] in ("60", "61", "62", "63") and e.journal not in closing:
            categories[e.account[:3]] += e.debit - e.credit
for row in suppliers["categories"]:
    check(f"T4 Nature {row['code']}", categories.get(row["code"]), row["amount"])
adv = {k: v for k, v in balance(latest, ("409", "401")).items() if v > 0}
check("T4 Avances et soldes débiteurs (total)", sum(adv.values()), advances["total"])
check("T4 Avances : nombre de comptes", len(adv), len(advances["rows"]), 0)

# ------------------------------------------------------------------ tab 5: sites
site_totals = defaultdict(lambda: [Z, Z])
for _, entries, closing in folders.values():
    for e in entries:
        if e.journal in closing or not e.account[:1] in ("6", "7"):
            continue
        if e.account.startswith("6"):
            site_totals[e.site][1] += e.debit - e.credit
        else:
            site_totals[e.site][0] -= e.debit - e.credit
for row in sites["sites"]:
    revenue, costs = site_totals.get(row["code"], (Z, Z))
    check(f"T5 Chantier {row['code'] or '-'} produits", revenue, row["revenue"])
    check(f"T5 Chantier {row['code'] or '-'} charges", costs, row["costs"])
    check(f"T5 Chantier {row['code'] or '-'} marge", revenue - costs, row["margin"])
check("T5 Nombre de chantiers", len([k for k, v in site_totals.items() if v != [Z, Z]]), len(sites["sites"]), 0)

# ------------------------------------------------------------------ report
bad = [r for r in results if not r[3]]
width = max(len(r[0]) for r in results)
for name, expected, actual, ok in results:
    print(f"{'OK  ' if ok else 'DIFF'} {name:<{width}}  recalculé {float(expected or 0):>20,.0f}   appli {float(actual or 0):>20,.0f}")
print(f"\n{len(results)} contrôles, {len(results) - len(bad)} identiques, {len(bad)} différences")
