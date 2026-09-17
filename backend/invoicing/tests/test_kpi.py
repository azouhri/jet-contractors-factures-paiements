"""
KPI tests on a small fixed ledger (fiscal year 2026, data up to 31/03/2026) and on the real
CRJETC-24 copy when present.

Ledger 2026 (XOF):
  opening 31/12/2025: bank 521100 D 1000, cash 571100 D 50, customer 411101 D 300,
                      supplier 4011000001 C 500, advance 409100 D 80, VAT 443200 C 40, 445200 D 10,
                      withholding 447810 C 5
  10/01 sale    411101 D 1180 / 705100 C 1000 (site CAM) / 443200 C 180
  20/01 purchase 605700 D 600 (CAM) / 445200 D 108 / 4011000001 C 708
  15/02 receipt 521100 D 400 / 411101 C 400
  05/03 payment 4011000001 D 300 / 521100 C 300
  31/03 bank fee 631800 D 100 (SI) / 521100 C 100
  31/03 closing 605700 C 600 (journal Z-RES, ignored by the income statement)
Ledger 2025: 10/02 sale 411101 D 500 / 705100 C 500 ; 15/01 purchase 605700 D 200 / 4011000001 C 200
"""
import os
from datetime import date, datetime, timedelta
from decimal import Decimal
from unittest import skipUnless

from django.contrib.auth import get_user_model
from django.contrib.contenttypes.models import ContentType
from django.core.management import call_command
from django.db.models import Sum
from django.test import TestCase
from django.utils import timezone
from rest_framework.test import APIClient

from invoicing import kpi
from invoicing.models import (Currency, Customer, GLAccount, HypersoftAccountBalance, HypersoftFolder, Invoice,
                              PaymentBatch, StatusHistory, Supplier, TaxObligation)
from invoicing.utils import hypersoft_hf55 as hf
from invoicing.utils import hypersoft_sync as sync
from invoicing.utils.factures_ouvertes import import_rows

LOCAL = r"C:\DevOps\MUSTAPHA_JET_CONTROL\HYPERSOFT\Hypersoft"
JOURNALS = [hf.Journal(1, "BQ", "Banque", 1, 0), hf.Journal(2, "Z-RES", "Résultat", 5, 0)]


def e(journal, day, account, debit=0, credit=0, site=""):
    return hf.Entry(record_no=0, journal=journal, piece="1", entry_date=day, line_no=1, account=account,
                    account_name="", site=site, debit=Decimal(debit), credit=Decimal(credit), label="")


LEDGER_2026 = [
    e("AN", date(2025, 12, 31), "521100", debit=1000), e("AN", date(2025, 12, 31), "571100", debit=50),
    e("AN", date(2025, 12, 31), "411101", debit=300), e("AN", date(2025, 12, 31), "4011000001", credit=500),
    e("AN", date(2025, 12, 31), "409100", debit=80), e("AN", date(2025, 12, 31), "443200", credit=40),
    e("AN", date(2025, 12, 31), "445200", debit=10), e("AN", date(2025, 12, 31), "447810", credit=5),
    e("VEN", date(2026, 1, 10), "411101", debit=1180), e("VEN", date(2026, 1, 10), "705100", credit=1000, site="CAM"),
    e("VEN", date(2026, 1, 10), "443200", credit=180),
    e("ACH", date(2026, 1, 20), "605700", debit=600, site="CAM"), e("ACH", date(2026, 1, 20), "445200", debit=108),
    e("ACH", date(2026, 1, 20), "4011000001", credit=708),
    e("BQ", date(2026, 2, 15), "521100", debit=400), e("BQ", date(2026, 2, 15), "411101", credit=400),
    e("BQ", date(2026, 3, 5), "4011000001", debit=300), e("BQ", date(2026, 3, 5), "521100", credit=300),
    e("BQ", date(2026, 3, 31), "631800", debit=100, site="SI"), e("BQ", date(2026, 3, 31), "521100", credit=100),
    e("Z-RES", date(2026, 3, 31), "605700", credit=600, site="CAM"),
]
LEDGER_2025 = [
    e("VEN", date(2025, 2, 10), "411101", debit=500), e("VEN", date(2025, 2, 10), "705100", credit=500, site="CAM"),
    e("ACH", date(2025, 1, 15), "605700", debit=200, site="CAM"),
    e("ACH", date(2025, 1, 15), "4011000001", credit=200),
]


def load(name, entries, user):
    result = sync.SyncResult(execute=True, folder=f"/hypersoft/{name}")
    sync.sync_accounting(result.folder, JOURNALS, entries, user, result)
    folder = HypersoftFolder.objects.get(name=name)
    HypersoftFolder.objects.filter(pk=folder.pk).update(first_entry_date=min(x.entry_date for x in entries))
    return HypersoftFolder.objects.get(pk=folder.pk)


class KpiTests(TestCase):

    @classmethod
    def setUpTestData(cls):
        call_command("seed_users", verbosity=0)
        call_command("seed_data", verbosity=0)
        cls.admin = get_user_model().objects.get(email="admin@jet-contractors.bj")
        for code, name, kind, cls_ in (("521100", "BSIC", "asset", "5"), ("571100", "Caisse", "asset", "5"),
                                       ("411101", "CLIENT SIRAT", "asset", "4"), ("604000", "Achats", "expense", "6"),
                                       ("4011000001", "FOURNISSEUR UN", "liability", "4"),
                                       ("605", "Autres achats", "expense", "6"), ("631", "Frais bancaires", "expense", "6")):
            GLAccount.objects.get_or_create(code=code, defaults=dict(name=name, type=kind, account_class=cls_))
        Customer.objects.create(code="411101", name="CLIENT SIRAT", payment_terms=30)
        cls.previous = load("CRJETC-25", LEDGER_2025, cls.admin)
        cls.folder = load("CRJETC-26", LEDGER_2026, cls.admin)

    def test_current_folder_and_reference_date(self):
        self.assertEqual(kpi.current_folder().name, "CRJETC-26")
        self.assertEqual(kpi.previous_folder(self.folder).name, "CRJETC-25")
        self.assertEqual(kpi.reference_date(self.folder), date(2026, 3, 31))

    def test_treasury(self):
        data = kpi.treasury(self.folder)
        self.assertEqual(data["totals"], {"bank": 1000, "cash": 50, "total": 1050, "change": -400})
        bank = next(a for a in data["accounts"] if a["code"] == "521100")
        self.assertEqual((bank["name"], bank["balance"], bank["change"]), ("BSIC", 1000, -400))
        self.assertEqual(len(data["daily"]), 90)
        self.assertEqual(data["daily"][-1], {"date": date(2026, 3, 31), "balance": 1050})
        self.assertEqual(next(d["balance"] for d in data["daily"] if d["date"] == date(2026, 2, 15)), 1450)
        # agrees with the stored monthly balances
        stored = HypersoftAccountBalance.objects.filter(folder=self.folder, account_code__startswith="5")
        self.assertEqual(stored.aggregate(s=Sum("balance"))["s"], Decimal("1050"))

    def test_customers_aging_and_dso(self):
        data = kpi.customers_kpi(self.folder)
        self.assertEqual(data["total"], 1080)
        customer = data["customers"][0]
        self.assertEqual((customer["name"], customer["overdue"]), ("CLIENT SIRAT", 1080))
        self.assertEqual(customer["buckets"]["31-60"], 1080)          # due 09/02, 50 days late
        self.assertEqual(data["topLate"][0]["code"], "411101")
        self.assertEqual(data["dso"]["value"], round(1080 / 1180 * 90))
        self.assertEqual([t["month"] for t in data["dso"]["trend"]], ["2026-01", "2026-02", "2026-03"])

    def test_open_items_fifo(self):
        lines = [{"entry_date": date(2026, 1, 1), "debit": Decimal(100), "credit": 0, "journal": "AN"},
                 {"entry_date": date(2026, 2, 1), "debit": Decimal(50), "credit": 0, "journal": "VEN"},
                 {"entry_date": date(2026, 3, 1), "debit": 0, "credit": Decimal(70), "journal": "BQ"}]
        items = kpi.open_items(lines, Decimal(80))
        self.assertEqual([(i.entry_date, i.amount, i.opening) for i in items],
                         [(date(2026, 2, 1), 50, False), (date(2026, 1, 1), 30, True)])

    def test_supplier_advances(self):
        data = kpi.supplier_advances(self.folder)
        self.assertEqual(data["total"], 80)
        self.assertEqual((data["rows"][0]["code"], data["rows"][0]["unknownAge"]), ("409100", True))

    def test_taxes_with_legal_deadlines(self):
        data = kpi.taxes(self.folder, today=date(2026, 4, 11))
        vat = next(o for o in data["obligations"] if o["code"] == "TVA")
        self.assertEqual((vat["net"], vat["position"]), (-102, "a_payer"))
        self.assertEqual(vat["nextDeadline"], date(2026, 5, 10))
        self.assertIn("art. 259", vat["legalReference"])
        aib = next(o for o in data["obligations"] if o["code"] == "AIB")
        self.assertEqual(aib["net"], -5)
        self.assertNotIn("ITS_VPS", [o["code"] for o in data["obligations"]])   # no data: no card
        self.assertEqual(kpi.next_deadline(date(2026, 2, 10), 10), date(2026, 2, 10))
        self.assertEqual(kpi.next_deadline(date(2026, 1, 31), 31), date(2026, 1, 31))
        self.assertEqual(kpi.next_deadline(date(2026, 2, 1), 31), date(2026, 2, 28))

    def test_sites(self):
        data = kpi.sites(self.folder)
        sites = {s["code"]: s for s in data["sites"]}
        self.assertEqual((sites["CAM"]["revenue"], sites["CAM"]["costs"], sites["CAM"]["margin"]), (1000, 600, 400))
        self.assertEqual(sites["CAM"]["marginPercent"], 40.0)
        self.assertEqual((sites["SI"]["margin"], sites["SI"]["marginPercent"]), (-100, None))
        self.assertEqual(data["topLosses"][0]["code"], "SI")
        detail = kpi.site_detail(self.folder, "CAM")
        self.assertEqual({a["code"]: a["amount"] for a in detail["accounts"]}, {"705100": 1000, "605700": 600})

    def test_results_and_comparison(self):
        data = kpi.results(self.folder)
        self.assertEqual([f["key"] for f in data["families"]], ["ca", "achats", "services_exterieurs"])
        ytd = data["ytd"]
        self.assertEqual((ytd["ca"], ytd["achats"], ytd["services_exterieurs"]), (1000, 600, 100))
        self.assertEqual((ytd["marge_brute"], ytd["valeur_ajoutee"], ytd["resultat_exploitation"],
                          ytd["resultat_net"]), (400, 300, 300, 300))
        self.assertEqual([m["month"] for m in data["months"]], ["2026-01", "2026-03"])
        comparison = data["comparison"]
        self.assertEqual((comparison["fiscalYear"], comparison["untilMonth"]), (2025, 3))
        self.assertEqual((comparison["previous"]["ca"], comparison["previous"]["achats"]), (500, 200))

    def test_year_and_all_years(self):
        self.assertEqual(kpi.folder_for_year(2025).name, "CRJETC-25")
        self.assertIsNone(kpi.folder_for_year(2020))
        # flows added up over both folders: CAM 2025 (500 - 200) + 2026 (1000 - 600)
        cam = next(s for s in kpi.sites(self.folder, all_years=True)["sites"] if s["code"] == "CAM")
        self.assertEqual((cam["revenue"], cam["costs"], cam["margin"]), (1500, 800, 700))
        detail = kpi.site_detail(self.folder, "CAM", all_years=True)
        self.assertEqual({a["code"]: a["amount"] for a in detail["accounts"]}, {"705100": 1500, "605700": 800})
        by_year = kpi.results_by_year()
        self.assertEqual([(r["month"], r["ca"], r["achats"], r["resultat_net"]) for r in by_year["months"]],
                         [("2025", 500, 200, 300), ("2026", 1000, 600, 300)])
        self.assertEqual((by_year["ytd"]["ca"], by_year["ytd"]["resultat_net"]), (1500, 600))
        self.assertEqual(by_year["asOf"]["folder"], "CRJETC-26")
        suppliers = kpi.suppliers_kpi(self.folder, all_years=True)
        self.assertEqual(suppliers["totalPurchases"], 200 + 708)
        self.assertEqual({c["code"]: c["amount"] for c in suppliers["categories"]}, {"605": 800, "631": 100})
        # negative income (reversals): no margin percentage
        HypersoftAccountBalance.objects.create(folder=self.folder, account_code="706000", site_code="Z",
                                               month=date(2026, 1, 1), debit=50, credit=0, balance=50)
        z = next(s for s in kpi.sites(self.folder)["sites"] if s["code"] == "Z")
        self.assertEqual((z["revenue"], z["marginPercent"]), (-50, None))

    def test_api_year_parameter(self):
        client = APIClient()
        client.force_authenticate(self.admin)
        self.assertEqual(client.get("/api/invoicing/kpi/annees/").json()["folderYears"], [2026, 2025])
        data = client.get("/api/invoicing/kpi/resultats/", {"year": 2025}).json()
        self.assertEqual((data["asOf"]["folder"], data["asOf"]["year"], data["asOf"]["allYears"]),
                         ("CRJETC-25", 2025, False))
        self.assertEqual(data["ytd"]["ca"], 500)
        self.assertEqual(client.get("/api/invoicing/kpi/clients/", {"year": 2020}).json()["asOf"],
                         {"available": False, "year": 2020, "allYears": False})
        every = client.get("/api/invoicing/kpi/resultats/", {"year": "all"}).json()
        self.assertTrue(every["byYear"] and every["asOf"]["allYears"])
        self.assertEqual(client.get("/api/invoicing/kpi/tresorerie/").json()["asOf"]["folder"], "CRJETC-26")
        detail = client.get("/api/invoicing/kpi/chantiers/CAM/", {"year": 2025}).json()
        self.assertEqual({a["code"]: a["amount"] for a in detail["accounts"]}, {"705100": 500, "605700": 200})
        for section in kpi_sections():
            response = client.get(f"/api/invoicing/kpi/{section}/", {"year": 2020})
            self.assertEqual(response.status_code, 200, (section, response.content[:200]))

    def test_debts_without_loans(self):
        data = kpi.debts(self.folder)
        self.assertEqual((data["supplierDebt"], data["customerReceivables"], data["net"]), (908, 1080, 172))
        self.assertNotIn("loans", data)

    def test_suppliers(self):
        data = kpi.suppliers_kpi(self.folder)
        self.assertEqual(data["dpo"], {"value": round(908 / 708 * 365), "payables": 908, "purchases": 708, "days": 365})
        self.assertEqual((data["topSuppliers"][0]["name"], data["top10Share"]), ("FOURNISSEUR UN", 100.0))
        self.assertEqual({c["code"]: c["amount"] for c in data["categories"]}, {"605": 600, "631": 100})
        # invoices taken over from Hypersoft (article REPRISE) are not listed as purchase items
        GLAccount.objects.get_or_create(code="604000", defaults=dict(name="Achats", type="expense", account_class="6"))
        import_rows([dict(code_fournisseur="CIMBENIN", numero_facture="R-1", date_facture=date(2026, 2, 1),
                          compte="604000", montant_ttc=Decimal(500))], self.admin)
        self.assertEqual(kpi.suppliers_kpi(self.folder)["articles"], [])

    def test_forecast(self):
        Supplier.objects.update(payment_terms=30, payment_terms_eom=False)
        GLAccount.objects.get_or_create(code="604000", defaults=dict(name="Achats", type="expense", account_class="6"))
        rows = [dict(code_fournisseur="CIMBENIN", numero_facture=n, date_facture=d, compte="604000",
                     montant_ttc=Decimal(a)) for n, d, a in (("OLD", date(2026, 1, 1), 3000),
                                                             ("NEW", date(2026, 3, 20), 200))]
        self.assertEqual(import_rows(rows, self.admin).errors, 0)
        supplier = Supplier.objects.get(code="CIMBENIN")
        batch = PaymentBatch.objects.create(supplier=supplier, code_tiers="CIMBENIN",
                                            currency=Currency.objects.get(code="XOF"), fx_rate=1,
                                            total_amount=Decimal(50), payment_date=date(2026, 4, 9),
                                            type="single", created_by=self.admin)
        PaymentBatch.objects.filter(pk=batch.pk).update(status="validated")
        data = kpi.forecast(self.folder, today=date(2026, 4, 1))
        weeks = data["weeks"]
        self.assertEqual(data["cash"], 1050)
        self.assertEqual((weeks[0]["supplierInvoices"], weeks[0]["customerReceipts"], weeks[0]["balance"]),
                         (3000, 1080, -870))
        self.assertEqual((weeks[1]["batches"], weeks[1]["balance"]), (50, -920))
        self.assertEqual((weeks[2]["supplierInvoices"], weeks[2]["balance"]), (200, -1120))
        self.assertTrue(weeks[0]["negative"])
        self.assertEqual(data["firstNegativeWeek"], date(2026, 4, 1))

    def test_data_quality(self):
        Supplier.objects.filter(code="CIMBENIN").update(category="Hypersoft", payment_terms=30,
                                                         payment_terms_eom=False)
        rows = [dict(code_fournisseur="CIMBENIN", numero_facture="ACH-12", date_facture=date(2026, 1, 5),
                     compte="604000", montant_ttc=Decimal(100),
                     observation="Hypersoft ACH piece 12 ; numero de facture absent du libelle : numero de piece utilise"),
                dict(code_fournisseur="CIMBENIN", numero_facture="AN-3", date_facture=date(2025, 12, 31),
                     compte="604000", montant_ttc=Decimal(40), observation="report a nouveau : date reelle et TVA a verifier")]
        import_rows(rows, self.admin)
        data = kpi.data_quality()
        self.assertEqual((data["missingNumbers"]["count"], data["missingNumbers"]["amount"]), (1, 100))
        self.assertEqual(data["carriedOver"]["invoices"][0]["number"], "AN-3")
        self.assertEqual(data["defaultTerms"]["suppliers"][0]["code"], "CIMBENIN")
        self.assertEqual({f["name"] for f in data["folders"]}, {"CRJETC-25", "CRJETC-26"})

    def test_workflow(self):
        supplier = Supplier.objects.get(code="CIMBENIN")
        invoice = Invoice.objects.create(supplier=supplier, code_tiers="CIMBENIN",
                                         currency=Currency.objects.get(code="XOF"), fx_rate=1, total_ht=100,
                                         total_ttc=100, remaining_amount=100, created_by=self.admin,
                                         invoice_date=date(2026, 3, 1), invoice_number="W-1")
        start = timezone.now() - timedelta(days=20)
        Invoice.objects.filter(pk=invoice.pk).update(created_at=start, validated_at=start + timedelta(days=2),
                                                     approved_at=start + timedelta(days=5), status="approved")
        content_type = ContentType.objects.get_for_model(Invoice)
        StatusHistory.objects.filter(object_id=invoice.pk).delete()
        for to_status, offset in (("validated", 2), ("approved", 5)):
            history = StatusHistory.objects.create(content_type=content_type, object_id=invoice.pk,
                                                   from_status="x", to_status=to_status, changed_by=self.admin)
            StatusHistory.objects.filter(pk=history.pk).update(changed_at=start + timedelta(days=offset))
        data = kpi.workflow()
        self.assertEqual(data["averageDays"]["validation"], 2.0)
        self.assertEqual(data["averageDays"]["approbation"], 3.0)
        self.assertEqual(data["stuck"][0]["status"], "approved")
        self.assertGreaterEqual(data["stuck"][0]["oldestDays"], 15)
        self.assertEqual(data["people"][0]["actions"], 2)

    def test_api_sections_and_access(self):
        client = APIClient()
        client.force_authenticate(self.admin)
        for section in kpi_sections():
            response = client.get(f"/api/invoicing/kpi/{section}/")
            self.assertEqual(response.status_code, 200, (section, response.content[:200]))
        self.assertEqual(client.get("/api/invoicing/kpi/chantiers/CAM/").json()["accounts"][0]["code"], "705100")
        self.assertEqual(client.patch("/api/invoicing/kpi/fiscalite/TVA/", {"deadline_day": 15}, format="json")
                         .status_code, 200)
        self.assertEqual(TaxObligation.objects.get(pk="TVA").deadline_day, 15)
        self.assertEqual(client.patch("/api/invoicing/kpi/fiscalite/TVA/", {"deadline_day": 40}, format="json")
                         .status_code, 400)
        manager = get_user_model().objects.get(email="manager1@jet-contractors.bj")
        client.force_authenticate(manager)
        self.assertEqual(client.get("/api/invoicing/kpi/tresorerie/").status_code, 200)
        self.assertEqual(client.patch("/api/invoicing/kpi/fiscalite/TVA/", {"deadline_day": 10}, format="json")
                         .status_code, 403)
        client.force_authenticate(get_user_model().objects.get(email="treasury1@jet-contractors.bj"))
        self.assertEqual(client.get("/api/invoicing/kpi/tresorerie/").status_code, 403)


def kpi_sections():
    from invoicing.views_kpi import SECTIONS
    return list(SECTIONS)


class EmptyKpiTests(TestCase):
    """Without any Hypersoft folder the sections answer 'no data' instead of failing."""

    def test_no_folder(self):
        for builder in (kpi.treasury, kpi.customers_kpi, kpi.supplier_advances, kpi.taxes, kpi.sites,
                        kpi.results, kpi.suppliers_kpi, kpi.debts):
            self.assertEqual(builder(None)["asOf"], {"available": False})
        self.assertEqual(kpi.forecast(None, today=date(2026, 1, 1))["cash"], 0)


@skipUnless(os.path.isdir(os.path.join(LOCAL, "CRJETC-24")), "copie locale d'Hypersoft absente")
class RealFolderKpiTests(TestCase):

    @classmethod
    def setUpTestData(cls):
        call_command("seed_users", verbosity=0)
        call_command("seed_data", verbosity=0)
        admin = get_user_model().objects.get(email="admin@jet-contractors.bj")
        sync.synchronise(os.path.join(LOCAL, "CRJETC-24"), admin, execute=True, accounting_only=True)
        cls.folder = HypersoftFolder.objects.get(name="CRJETC-24")
        folder = os.path.join(LOCAL, "CRJETC-24")
        journals = hf.read_journals(folder)
        cls.entries = hf.read_entries(folder, journals, hf.read_accounts(folder), hf.read_sites(folder))

    def hypersoft_balance(self, prefix):
        return sum((b.balance for b in hf.account_balances(self.entries, prefix).values()), Decimal(0))

    def test_treasury_equals_hypersoft_521_and_57(self):
        totals = kpi.treasury(self.folder)["totals"]
        self.assertEqual(Decimal(str(totals["bank"])), self.hypersoft_balance("52"))
        self.assertEqual(Decimal(str(totals["cash"])), self.hypersoft_balance("57"))
        self.assertEqual(Decimal(str(totals["bank"])), Decimal("763109822"))

    def test_debts_and_results_reconcile(self):
        debts = kpi.debts(self.folder)
        per_account = hf.account_balances(self.entries, "40")
        expected_payables = -sum((b.balance for code, b in per_account.items()
                                  if not code.startswith("409") and b.balance < 0), Decimal(0))
        self.assertEqual(Decimal(str(debts["supplierDebt"])), expected_payables)
        results = kpi.results(self.folder)
        revenue = -sum((b.balance for b in hf.account_balances(
            [x for x in self.entries if x.journal != "Z-RES"], "70").values()), Decimal(0))
        self.assertEqual(Decimal(str(results["ytd"]["ca"])), revenue)
        self.assertGreater(len(kpi.sites(self.folder)["sites"]), 3)
