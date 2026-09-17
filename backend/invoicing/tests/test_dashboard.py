from datetime import date
from decimal import Decimal
from unittest import mock

from django.contrib.auth import get_user_model
from django.core.management import call_command
from django.test import SimpleTestCase, TestCase
from rest_framework.test import APIClient

from invoicing import dashboard_metrics as dm
from invoicing.models import (Currency, GLAccount, Invoice, PaymentBatch, PaymentRecord, Supplier)
from invoicing.utils.factures_ouvertes import import_rows

TODAY = date(2026, 3, 15)


class RuleTests(SimpleTestCase):

    def test_due_date_standard_and_end_of_month(self):
        self.assertEqual(dm.due_date(date(2026, 1, 10), 30, False), date(2026, 2, 9))
        self.assertEqual(dm.due_date(date(2026, 1, 10), 30, True), date(2026, 3, 2))
        self.assertEqual(dm.due_date(date(2028, 2, 10), 0, True), date(2028, 2, 29))   # leap year

    def test_calendar_months(self):
        self.assertEqual(dm.month_starts(3, date(2026, 1, 31)),
                         [date(2025, 11, 1), date(2025, 12, 1), date(2026, 1, 1)])
        self.assertEqual(dm.month_starts(13, date(2028, 2, 29))[0], date(2027, 2, 1))
        self.assertEqual(dm.add_months(date(2028, 3, 31), -1), date(2028, 2, 29))
        self.assertEqual(dm.period_start(12, TODAY), date(2025, 4, 1))

    def test_overdue_rule_and_buckets(self):
        self.assertFalse(dm.is_overdue(TODAY, TODAY))
        self.assertTrue(dm.is_overdue(date(2026, 3, 14), TODAY))
        self.assertEqual(dm.aging_bucket(0, False), dm.AGING_NOT_DUE)
        self.assertEqual(dm.aging_bucket(1, False), '0-30')
        self.assertEqual(dm.aging_bucket(31, False), '31-60')
        self.assertEqual(dm.aging_bucket(91, False), '90+')
        self.assertEqual(dm.aging_bucket(200, True), dm.AGING_UNKNOWN)

    def test_xof_conversion(self):
        self.assertEqual(dm.xof(Decimal('100'), Decimal('655.957')), Decimal('65595.70'))
        self.assertEqual(dm.xof(Decimal('100'), None), Decimal('100.00'))


def row(number, ttc, day, currency="XOF", rate=None, paid=0, supplier="CIMBENIN", observation=""):
    return dict(code_fournisseur=supplier, numero_facture=number, date_facture=day, compte="604000",
                montant_ttc=Decimal(ttc), devise=currency, taux_change=rate, deja_paye=Decimal(paid),
                designation=f"FA N° {number}", observation=observation)


class DashboardApiTests(TestCase):
    """
    Data set (today = 15/03/2026), supplier terms 30 days, CIMBENIN not end of month:
      A  XOF 1000, 01/01/2026 -> due 31/01, 43 days late   -> 31-60
      B  EUR 10 x 656 = 6560, 01/03/2026 -> due 31/03      -> not due
      C  XOF 500, 13/02/2026 -> due 15/03 (today)          -> not due
      D  XOF 2000 carried over (01/01/2026, report a nouveau) -> unknown age
      E  XOF 700 draft, 10/03/2026                         -> not owed, draft
      F  XOF 300 fully paid in February                    -> not owed
    """

    @classmethod
    def setUpTestData(cls):
        call_command("seed_users", verbosity=0)
        call_command("seed_data", verbosity=0)
        GLAccount.objects.create(code="604000", name="Achats", type="expense", account_class="6")
        Supplier.objects.update(payment_terms=30, payment_terms_eom=False, credit_limit=None)
        User = get_user_model()
        cls.admin = User.objects.get(email="admin@jet-contractors.bj")
        result = import_rows([
            row("A", 1000, date(2026, 1, 1)),
            row("B", 10, date(2026, 3, 1), currency="EUR", rate=Decimal("656")),
            row("C", 500, date(2026, 2, 13)),
            row("D", 2000, date(2026, 1, 1), observation="Hypersoft AN piece 3 ; report a nouveau : date reelle"),
            row("E", 700, date(2026, 3, 10)),
            row("F", 300, date(2026, 2, 5), supplier="QUINCAIL"),
        ], cls.admin)
        assert result.errors == 0, result.lines
        Invoice.objects.filter(invoice_number="E").update(status="draft", remaining_amount=700)
        Invoice.objects.filter(invoice_number="F").update(status="payment_posted", remaining_amount=0)
        xof = Currency.objects.get(code="XOF")
        eur = Currency.objects.get(code="EUR")
        inv_a = Invoice.objects.get(invoice_number="A")
        inv_b = Invoice.objects.get(invoice_number="B")
        batch = PaymentBatch.objects.create(
            supplier=inv_b.supplier, code_tiers=inv_b.code_tiers, currency=eur, fx_rate=Decimal("655"),
            total_amount=Decimal("2"), payment_date=date(2026, 3, 5), type="single", created_by=cls.admin)
        PaymentBatch.objects.filter(pk=batch.pk).update(status="paid")
        PaymentBatch.objects.create(   # paid last month: not this month
            supplier=inv_a.supplier, code_tiers=inv_a.code_tiers, currency=xof, fx_rate=1,
            total_amount=Decimal("999"), payment_date=date(2026, 2, 28), type="single", created_by=cls.admin)
        for amount, day, ref in ((Decimal("100"), date(2026, 3, 10), "CHQ-1"),
                                 (Decimal("5000"), date(2026, 3, 1), "REPRISE-HYPERSOFT"),
                                 (Decimal("40"), date(2026, 3, 12), "HYPERSOFT-SYNC")):
            PaymentRecord.objects.bulk_create([PaymentRecord(
                invoice=inv_a, payment_date=day, payment_method="other", amount=amount,
                reference_number=ref, created_by=cls.admin)])

    def setUp(self):
        self.client = APIClient()
        self.client.force_authenticate(self.admin)
        patcher = mock.patch("invoicing.views_dashboard._today", return_value=TODAY)
        patcher.start()
        self.addCleanup(patcher.stop)

    def get(self, name, **params):
        response = self.client.get(f"/api/invoicing/dashboard/{name}/", params)
        self.assertEqual(response.status_code, 200, response.content)
        return response.json()

    def test_overview_amounts_in_xof_and_partitioned(self):
        data = self.get("insights")
        m = data["metrics"]
        self.assertEqual(m["outstandingAmount"], 1000 + 6560 + 500 + 2000)
        self.assertEqual(m["overdueAmount"], 1000)
        self.assertEqual(data["totalDueAmount"], 6560 + 500)
        self.assertEqual(m["unknownAgeAmount"], 2000)
        self.assertEqual(m["overdueAmount"] + data["totalDueAmount"] + m["unknownAgeAmount"], m["outstandingAmount"])
        self.assertEqual((m["draftCount"], m["draftAmount"]), (1, 700))
        self.assertEqual(m["overdueInvoicePercent"], 25.0)
        eur = next(r for r in data["currencyTable"] if r["currency"] == "EUR")
        self.assertEqual((eur["outstanding"], eur["due"], eur["outstandingXof"]), (10, 10, 6560))

    def test_payments_of_the_month(self):
        m = self.get("insights")["metrics"]
        self.assertEqual(m["monthlyPaidBatches"], 2 * 655)
        self.assertEqual(m["monthlyPaidManual"], 100)          # take-over payment excluded
        self.assertEqual(m["monthlyPaidHypersoft"], 40)
        self.assertEqual(m["monthlyPaid"], 1310 + 100)

    def test_monthly_trend_uses_invoice_date_and_calendar_months(self):
        data = self.get("insights", months=3)
        trend = {r["monthKey"]: r for r in data["monthlyInvoiceData"]}
        self.assertEqual(list(trend), ["2026-01", "2026-02", "2026-03"])
        self.assertEqual(trend["2026-01"]["count"], 1)             # D (carried over) excluded
        self.assertEqual(trend["2026-02"]["amount"], 800)          # C + F
        self.assertEqual(trend["2026-03"]["amount"], 6560 + 700)   # B converted + draft E
        top = {r["supplier"]: r["amount"] for r in self.get("insights", months=1)["topSuppliersData"]}
        self.assertEqual(list(top.values()), [6560])               # period by invoice date, drafts excluded

    def test_year_filter(self):
        data = self.get("insights", year=2026)
        months = [r["monthKey"] for r in data["monthlyInvoiceData"]]
        self.assertEqual((len(months), months[0], months[-1]), (12, "2026-01", "2026-12"))
        self.assertEqual((data["year"], data["years"]), (2026, [2026]))
        self.assertEqual(data["metrics"]["outstandingAmount"], 1000 + 6560 + 500 + 2000)
        self.assertEqual([r["amount"] for r in data["topSuppliersData"]], [1000 + 6560 + 500 + 2000, 300])

        other = self.get("insights", year=2025)
        self.assertEqual((other["metrics"]["outstandingAmount"], other["metrics"]["draftCount"]), (0, 0))
        self.assertEqual((other["topSuppliersData"], other["invoiceStatusData"]), ([], []))
        self.assertEqual(sum(r["count"] for r in other["monthlyInvoiceData"]), 0)
        self.assertEqual(self.get("overdue-amounts", year=2025)["totalOverdueAmount"], 0)
        self.assertEqual(self.get("supplier-insights", year=2025)["topSuppliersByExposure"], [])
        invoices = self.get("invoice-insights", year=2025)
        self.assertEqual((sum(b["count"] for b in invoices["agingBuckets"]), invoices["invoiceStatusData"]), (0, []))

        # all years: every month from the first to the last invoice, nothing filtered
        every = self.get("insights", year="all")
        self.assertEqual([r["monthKey"] for r in every["monthlyInvoiceData"]], ["2026-01", "2026-02", "2026-03"])
        self.assertIsNone(every["year"])
        self.assertEqual(every["metrics"]["outstandingAmount"], data["metrics"]["outstandingAmount"])
        self.assertEqual(sum(b["count"] for b in self.get("invoice-insights", year="all")["agingBuckets"]), 4)

    def test_overdue_amounts_endpoint(self):
        data = self.get("overdue-amounts")
        self.assertEqual(data["totalOverdueAmount"], 1000)
        self.assertEqual(data["overdueCurrencyDistribution"][0]["value"], 1000)

    def test_invoice_insights(self):
        data = self.get("invoice-insights")
        buckets = {b["bucket"]: b for b in data["agingBuckets"]}
        self.assertEqual(buckets["31-60"]["amount"], 1000)
        self.assertEqual(buckets["Not Due"]["amount"], 7060)
        self.assertEqual(buckets["Unknown"]["amount"], 2000)
        self.assertEqual([i["invoice_number"] for i in data["allOutstandingInvoices"]], ["A"])
        self.assertEqual(data["allOutstandingInvoices"][0]["days_overdue"], 43)
        self.assertEqual(data["metrics"], {"averageDaysOverdue": 43, "percentOverdue": 25.0})
        exposure = {r["supplier"]: r["amount"] for r in data["supplierExposure"]}
        self.assertEqual(sum(exposure.values()), 10060)
        gl = data["glDistribution"][0]
        self.assertTrue(gl["gl_account"].startswith("604000"))
        self.assertEqual(gl["amount"], 1000 + 6560 + 500 + 2000 + 300)   # drafts excluded
        status = {r["status"]: r for r in data["dueInvoiceStatusData"]}
        self.assertEqual(status["liability_posted"]["amount"], 1000)

    def test_supplier_insights_without_credit_limits(self):
        data = self.get("supplier-insights")
        self.assertFalse(data["hasCreditLimits"])
        self.assertIsNone(data["metrics"]["creditLimitUsagePercentage"])
        self.assertEqual(data["metrics"]["totalOutstandingAmount"], 10060)
        self.assertEqual(data["suppliersWithHighDelay"][0]["avg_days_overdue"], 43)
        Supplier.objects.filter(code="CIMBENIN").update(credit_limit=Decimal("5000"))
        data = self.get("supplier-insights")
        self.assertTrue(data["hasCreditLimits"])
        self.assertEqual(data["suppliersExceedingCreditLimit"][0]["current_exposure"], 10060)

    def test_only_admin_and_managers(self):
        User = get_user_model()
        for email, expected in (("manager1@jet-contractors.bj", 200), ("treasury1@jet-contractors.bj", 403),
                                ("accountant1@jet-contractors.bj", 403), ("assistant1@jet-contractors.bj", 403)):
            self.client.force_authenticate(User.objects.get(email=email))
            self.assertEqual(self.client.get("/api/invoicing/dashboard/insights/").status_code, expected, email)
