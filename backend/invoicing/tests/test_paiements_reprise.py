import importlib
from datetime import date
from decimal import Decimal

from django.apps import apps
from django.contrib.auth import get_user_model
from django.core.management import call_command
from django.test import TestCase
from rest_framework.test import APIClient

from invoicing.models import (Company, CompanyBankAccount, CompanyContact, GLAccount, Invoice, InvoiceLine,
                              PaymentLine, PaymentRecord, VATRate)
from invoicing.utils.factures_ouvertes import PRIOR_PAYMENT_REFERENCE, import_rows

migration = importlib.import_module("invoicing.migrations.0006_reprise_paiements_en_reglements")


def row(number, ttc, paid=0, vat=0, ht=None):
    return {"code_fournisseur": "CIMBENIN", "numero_facture": number, "date_facture": date(2026, 3, 1),
            "compte": "604000", "montant_ht": ht, "montant_tva": vat, "montant_ttc": ttc, "deja_paye": paid}


class TakeOverPaymentsTests(TestCase):

    @classmethod
    def setUpTestData(cls):
        call_command("seed_users", verbosity=0)
        call_command("seed_data", verbosity=0)
        GLAccount.objects.create(code="604000", name="Achats", type="expense", account_class="6")
        GLAccount.objects.create(code="445200", name="TVA recuperable", type="asset", account_class="4")
        cls.admin = get_user_model().objects.get(email="admin@jet-contractors.bj")

    def setUp(self):
        self.client = APIClient()
        self.client.force_authenticate(self.admin)

    def import_invoice(self, number, ttc, paid=0, **kwargs):
        result = import_rows([row(number, ttc, paid, **kwargs)], self.admin)
        self.assertEqual(result.errors, 0, result.lines)
        return Invoice.objects.get(invoice_number=number)

    def pay(self, invoice, action, amount):
        return self.client.patch(f"/api/invoicing/invoices/{invoice.pk}/{action}/", {
            "payment_date": "2026-09-17", "payment_method": "bank_transfer", "amount": amount,
            "reference_number": "VIR-1"}, format="json")

    def test_import_records_prior_payment_with_date_and_note(self):
        invoice = self.import_invoice("F-1", 1000, paid=400)
        self.assertEqual(invoice.status, "paid_partial")
        self.assertEqual(invoice.remaining_amount, Decimal("600"))
        record = PaymentRecord.objects.get(invoice=invoice)
        self.assertEqual(record.reference_number, PRIOR_PAYMENT_REFERENCE)
        self.assertEqual(record.amount, Decimal("400"))
        self.assertFalse(PaymentLine.objects.filter(invoice=invoice).exists())

        history = self.client.get(f"/api/invoicing/invoices/{invoice.pk}/payment_history/").json()
        self.assertEqual(len(history["manual_payments"]), 1)
        self.assertEqual(Decimal(str(history["total_paid"])), Decimal("400"))

    def test_partial_then_full_payment_on_taken_over_invoice(self):
        invoice = self.import_invoice("F-2", 1000, paid=400)
        response = self.pay(invoice, "mark_paid_partial", "250.50")
        self.assertEqual(response.status_code, 200, response.content)
        invoice = Invoice.objects.get(pk=invoice.pk)
        self.assertEqual(invoice.status, "paid_partial")
        self.assertEqual(invoice.remaining_amount, Decimal("349.50"))

        self.assertEqual(self.pay(invoice, "mark_paid_full", "100").status_code, 400)
        self.assertEqual(self.pay(invoice, "mark_paid_partial", "500").status_code, 400)
        response = self.pay(invoice, "mark_paid_full", "349.50")
        self.assertEqual(response.status_code, 200, response.content)
        invoice = Invoice.objects.get(pk=invoice.pk)
        self.assertEqual(invoice.status, "paid_full")
        self.assertEqual(invoice.remaining_amount, Decimal("0"))

    def test_partial_payment_on_unpaid_invoice(self):
        invoice = self.import_invoice("F-3", 1000)
        self.assertEqual(invoice.status, "liability_posted")
        self.assertEqual(self.pay(invoice, "mark_paid_partial", 300).status_code, 200)
        invoice = Invoice.objects.get(pk=invoice.pk)
        self.assertEqual((invoice.status, invoice.remaining_amount), ("paid_partial", Decimal("700")))

    def test_batch_line_keeps_manual_payments_in_remaining(self):
        invoice = self.import_invoice("F-4", 1000, paid=400)
        PaymentLine.objects.create(batch=None, advance=None, invoice=invoice, amount_applied=Decimal("100"),
                                   inv_fx_rate=Decimal("1"))
        invoice = Invoice.objects.get(pk=invoice.pk)
        self.assertEqual(invoice.remaining_amount, Decimal("500"))

    def test_migration_turns_old_take_over_lines_into_records(self):
        invoice = self.import_invoice("F-5", 1000)
        PaymentRecord.objects.filter(invoice=invoice).delete()
        PaymentLine.objects.create(batch=None, advance=None, invoice=invoice, amount_applied=Decimal("400"),
                                   inv_fx_rate=Decimal("1"))
        migration.forwards(apps, None)
        record = PaymentRecord.objects.get(invoice=invoice)
        self.assertEqual((record.amount, record.reference_number), (Decimal("400"), "REPRISE-HYPERSOFT"))
        self.assertFalse(PaymentLine.objects.filter(invoice=invoice).exists())
        invoice = Invoice.objects.get(pk=invoice.pk)
        self.assertEqual(invoice.remaining_amount, Decimal("600"))


class SettingsTests(TestCase):

    @classmethod
    def setUpTestData(cls):
        call_command("seed_users", verbosity=0)
        call_command("seed_data", verbosity=0)
        GLAccount.objects.create(code="604000", name="Achats", type="expense", account_class="6")
        GLAccount.objects.create(code="445200", name="TVA recuperable", type="asset", account_class="4")
        cls.admin = get_user_model().objects.get(email="admin@jet-contractors.bj")

    def test_real_settings_replace_demo_ones_and_split_mixed_vat(self):
        # 100 VAT on 1000 excl. tax = 10 %: the import picks the fictitious 10 % rate
        import_rows([row("MIX-1", 1100, vat=100, ht=1000)], self.admin)
        line = InvoiceLine.objects.get(invoice__invoice_number="MIX-1")
        self.assertEqual(line.vat_rate.code, "VAT-10")

        call_command("configurer_parametres", verbosity=0)  # preview changes nothing
        self.assertTrue(VATRate.objects.filter(code="VAT-10").exists())

        call_command("configurer_parametres", "--executer", verbosity=0)
        self.assertEqual(set(VATRate.objects.values_list("code", flat=True)), {"VAT-0", "VAT-18"})
        vat18 = VATRate.objects.get(code="VAT-18")
        self.assertEqual((vat18.gl_account_id, vat18.is_default), ("445200", True))

        lines = list(InvoiceLine.objects.filter(invoice__invoice_number="MIX-1").order_by("line_no"))
        self.assertEqual([(l.vat_rate_id, l.amount_ht) for l in lines],
                         [("VAT-18", Decimal("555.56")), ("VAT-0", Decimal("444.44"))])
        vat = sum(l.amount_ht * l.tva / 100 for l in lines)
        self.assertAlmostEqual(float(vat), 100, delta=0.01)

        company = Company.objects.get(code="JETCON")
        self.assertEqual((company.name, company.tax_id, company.address_street), ("JET CONTRACTORS", "3202294147839", None))
        self.assertFalse(CompanyBankAccount.objects.filter(code__in=["BOA-XOF", "ECOBANK-XOF"]).exists())
        self.assertFalse(CompanyContact.objects.filter(email="p.mensah@jetcontractors.bj").exists())

        call_command("configurer_parametres", "--executer", verbosity=0)  # can be run again
        self.assertEqual(VATRate.objects.count(), 2)
