import os
import tempfile
from datetime import date
from decimal import Decimal
from unittest import mock, skipUnless

from django.contrib.auth import get_user_model
from django.core.management import call_command
from django.test import TestCase, override_settings
from rest_framework.test import APIClient

from invoicing import views_hypersoft
from invoicing.models import (Currency, GLAccount, HypersoftSync, Invoice, InvoiceLine, PaymentBatch, PaymentLine,
                              PaymentRecord, Supplier)
from invoicing.utils import hypersoft_sync as sync
from invoicing.utils.factures_ouvertes import import_rows

LOCAL_SAMPLE = r"C:\DevOps\MUSTAPHA_JET_CONTROL\HYPERSOFT\Hypersoft\CRJETC-25"


def row(number, ttc, paid=0, day=1):
    ttc, paid = Decimal(ttc), Decimal(paid)
    return dict(code_fournisseur="CIMBENIN", nom_fournisseur="Ciment", numero_facture=number,
                date_facture=date(2026, 1, day), designation=f"FA N° {number}", compte="604000",
                montant_ht=ttc, montant_tva=Decimal("0"), autres_taxes=Decimal("0"), montant_ttc=ttc,
                devise="XOF", taux_change=Decimal("1"), deja_paye=paid, observation="")


class Base(TestCase):

    @classmethod
    def setUpTestData(cls):
        call_command("seed_users", verbosity=0)
        call_command("seed_data", verbosity=0)
        GLAccount.objects.create(code="604000", name="Achats", type="expense", account_class="6")
        cls.admin = get_user_model().objects.get(email="admin@jet-contractors.bj")

    def result(self, execute=True):
        return sync.SyncResult(execute=execute, folder="/hypersoft/CRJETC-26")

    def run_sync(self, rows):
        result = self.result()
        sync.sync_invoices(rows, [], self.admin, result)
        return result

    def invoice(self, number):
        return Invoice.objects.get(invoice_number=number)


class InvoiceSyncTests(Base):

    def test_new_invoices_are_added_once(self):
        first = self.run_sync([row("A1", 1000), row("A2", 500, paid=100)])
        self.assertEqual(first.counts["factures"]["nouvelles"], 2)
        second = self.run_sync([row("A1", 1000), row("A2", 500, paid=100), row("A3", 700)])
        self.assertEqual(second.counts["factures"]["nouvelles"], 1)
        self.assertEqual(second.counts["factures"]["deja_presentes"], 2)
        self.assertEqual(second.counts["paiements"]["factures"], 0)
        self.assertEqual(Invoice.objects.count(), 3)

    def test_payments_made_in_hypersoft_are_recorded_oldest_first(self):
        self.run_sync([row("B1", 1000, day=1), row("B2", 500, day=2), row("B3", 400, day=3)])
        # Hypersoft now: B1 partly paid (300 left), B2 fully paid (gone), B3 unchanged
        result = self.run_sync([row("B1", 1000, paid=700, day=1), row("B3", 400, day=3)])
        self.assertEqual(result.counts["paiements"]["factures"], 2)
        self.assertEqual(result.counts["paiements"]["soldees"], 1)
        b1, b2, b3 = self.invoice("B1"), self.invoice("B2"), self.invoice("B3")
        self.assertEqual((b1.status, b1.remaining_amount), ("paid_partial", Decimal("300")))
        self.assertEqual((b2.status, b2.remaining_amount), ("payment_posted", Decimal("0")))
        self.assertEqual((b3.status, b3.remaining_amount), ("liability_posted", Decimal("400")))
        self.assertEqual(PaymentRecord.objects.filter(reference_number=sync.SYNC_PAYMENT_REFERENCE).count(), 2)
        # running again changes nothing
        again = self.run_sync([row("B1", 1000, paid=700, day=1), row("B3", 400, day=3)])
        self.assertEqual(again.counts["paiements"]["factures"], 0)

    def test_amount_owed_is_never_increased(self):
        self.run_sync([row("C1", 1000, paid=600)])
        result = self.run_sync([row("C1", 1000, paid=100)])
        self.assertEqual(result.counts["paiements"]["factures"], 0)
        self.assertEqual(self.invoice("C1").remaining_amount, Decimal("400"))

    def test_invoice_renumbered_by_hypersoft_is_recognised_by_amount(self):
        self.run_sync([row("AN-5", 800)])
        result = self.run_sync([row("FA123", 800)])
        self.assertEqual(result.counts["factures"]["nouvelles"], 0)
        self.assertEqual(result.counts["factures"]["deja_presentes"], 1)
        self.assertEqual(Invoice.objects.count(), 1)

    def test_invoices_entered_in_jetcontrol_are_neither_imported_nor_paid(self):
        import_rows([row("N1", 900), row("N2", 300)], self.admin)
        InvoiceLine.objects.update(code_art="CIM-50KG")          # as if entered in JetControl
        result = self.run_sync([row("N1", 900)])                 # N2 not in Hypersoft
        self.assertEqual(result.counts["factures"]["nouvelles"], 0)
        self.assertEqual(result.counts["factures"]["saisies_jetcontrol"], 1)
        self.assertEqual(result.counts["paiements"]["factures"], 0)
        self.assertEqual(self.invoice("N2").remaining_amount, Decimal("300"))

    def test_invoice_in_unpaid_batch_is_not_paid_by_the_sync(self):
        self.run_sync([row("D1", 1000)])
        inv = self.invoice("D1")
        batch = PaymentBatch.objects.create(
            supplier=inv.supplier, code_tiers=inv.code_tiers, currency=Currency.objects.get(code="XOF"),
            fx_rate=1, total_amount=1000, payment_date=date(2026, 9, 17), type="single", created_by=self.admin)
        PaymentLine.objects.create(batch=batch, invoice=inv, amount_applied=Decimal("0"), inv_fx_rate=1)
        result = self.run_sync([])
        self.assertEqual(result.counts["paiements"]["factures"], 0)
        self.assertTrue(any("D1" in a for a in result.anomalies))


class FolderTests(TestCase):

    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.source = os.path.join(self.tmp.name, "source")
        self.work = os.path.join(self.tmp.name, "work")
        os.makedirs(os.path.join(self.source, "Hypersoft", "CRJETC-26"))
        os.makedirs(os.path.join(self.source, "Hypersoft", "Autre"))
        os.makedirs(self.work)
        for name in ("CG", "MV", "JO", "TI"):
            open(os.path.join(self.source, "Hypersoft", "CRJETC-26", name + ".FIC"), "wb").close()
        self.settings = override_settings(HYPERSOFT_SOURCE_MOUNT=self.source, HYPERSOFT_WORK_DIR=self.work,
                                          HYPERSOFT_SOURCE_HOST_DIR="D:\\Compta")
        self.settings.enable()

    def tearDown(self):
        self.settings.disable()
        self.tmp.cleanup()

    def test_typed_paths_are_resolved_inside_the_shared_folder_only(self):
        expected = os.path.realpath(os.path.join(self.source, "Hypersoft", "CRJETC-26"))
        self.assertEqual(sync.resolve_source(r"D:\Compta\Hypersoft\CRJETC-26"), expected)
        self.assertEqual(sync.resolve_source(r'"d:\compta\Hypersoft\CRJETC-26\"'), expected)
        self.assertEqual(sync.resolve_source("Hypersoft/CRJETC-26"), expected)
        for bad in (r"C:\Windows", "../..", r"D:\Compta\Hypersoft\Autre", r"D:\Compta\Hypersoft\Absent", ""):
            with self.assertRaises(sync.SyncError, msg=bad):
                sync.resolve_source(bad)
        self.assertEqual(sync.list_source_folders(), [r"D:\Compta\Hypersoft\CRJETC-26"])

    def test_copy_replaces_the_previous_folder(self):
        os.makedirs(os.path.join(self.work, "CRJETC-25"))
        open(os.path.join(self.work, "vieux.txt"), "w").close()
        folder = sync.copy_to_work(sync.resolve_source("Hypersoft/CRJETC-26"))
        self.assertEqual(sorted(os.listdir(self.work)), ["CRJETC-26"])
        self.assertEqual(folder, os.path.join(self.work, "CRJETC-26"))
        self.assertEqual(sync.current_work_folder(), folder)


class ApiTests(Base):

    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        source = os.path.join(self.tmp.name, "source", "CRJETC-26")
        self.work = os.path.join(self.tmp.name, "work")
        os.makedirs(source)
        os.makedirs(self.work)
        for name in ("CG", "MV", "JO", "TI"):
            open(os.path.join(source, name + ".FIC"), "wb").close()
        self.settings = override_settings(
            HYPERSOFT_SOURCE_MOUNT=os.path.join(self.tmp.name, "source"), HYPERSOFT_WORK_DIR=self.work,
            HYPERSOFT_SOURCE_HOST_DIR="C:\\Hypersoft", HYPERSOFT_EXTRACT_DIR=os.path.join(self.tmp.name, "extract"))
        self.settings.enable()
        self.client = APIClient()
        self.client.force_authenticate(self.admin)
        # run the background job synchronously, in the test transaction
        patches = [mock.patch.object(views_hypersoft, "_start", lambda run, source=None: views_hypersoft._run(run.pk, source)),
                   mock.patch.object(views_hypersoft, "close_old_connections", lambda: None)]
        for p in patches:
            p.start()
            self.addCleanup(p.stop)

    def tearDown(self):
        self.settings.disable()
        self.tmp.cleanup()

    def fake_synchronise(self, folder, user, execute, report_path=None, accounting_only=False):
        if execute:
            import_rows([row("API-1", 1000)], user)
        open(report_path, "wb").close()
        result = sync.SyncResult(execute=execute, folder=folder)
        result.counts["factures"] = {"nouvelles": 1}
        return result

    def test_analyse_then_import(self):
        with mock.patch.object(sync, "synchronise", self.fake_synchronise):
            response = self.client.post("/api/invoicing/hypersoft-sync/analyser/",
                                        {"chemin": r"C:\Hypersoft\CRJETC-26"}, format="json")
            self.assertEqual(response.status_code, 202, response.content)
            analysis = HypersoftSync.objects.get(pk=response.json()["id"])
            self.assertEqual((analysis.status, analysis.folder), ("done", "CRJETC-26"), analysis.message)
            self.assertFalse(Invoice.objects.exists())

            config = self.client.get("/api/invoicing/hypersoft-sync/").json()["config"]
            self.assertEqual(config["current_folder"], "CRJETC-26")
            self.assertEqual(config["folders"], [r"C:\Hypersoft\CRJETC-26"])

            response = self.client.post(f"/api/invoicing/hypersoft-sync/{analysis.pk}/importer/")
            self.assertEqual(response.status_code, 202, response.content)
            self.assertEqual(HypersoftSync.objects.get(pk=response.json()["id"]).status, "done")
            self.assertTrue(Invoice.objects.filter(invoice_number="API-1").exists())

            again = self.client.post(f"/api/invoicing/hypersoft-sync/{analysis.pk}/importer/")
            self.assertEqual(again.status_code, 400)
            report = self.client.get(f"/api/invoicing/hypersoft-sync/{analysis.pk}/rapport/")
            self.assertEqual(report.status_code, 200)
            b"".join(report.streaming_content)   # reading it closes the file

    def test_import_refused_when_folder_changed(self):
        with mock.patch.object(sync, "synchronise", self.fake_synchronise):
            response = self.client.post("/api/invoicing/hypersoft-sync/analyser/", {"chemin": "CRJETC-26"}, format="json")
            analysis_id = response.json()["id"]
            with open(os.path.join(self.work, "CRJETC-26", "MV.FIC"), "wb") as handle:
                handle.write(b"changed")
            response = self.client.post(f"/api/invoicing/hypersoft-sync/{analysis_id}/importer/")
            run = HypersoftSync.objects.get(pk=response.json()["id"])
            self.assertEqual(run.status, "failed")
            self.assertIn("chang", run.message)
            self.assertFalse(Invoice.objects.exists())

    def test_only_accountants_and_admins(self):
        treasury = get_user_model().objects.get(email="treasury1@jet-contractors.bj")
        self.client.force_authenticate(treasury)
        self.assertEqual(self.client.get("/api/invoicing/hypersoft-sync/").status_code, 403)
        self.client.force_authenticate(get_user_model().objects.get(email="accountant1@jet-contractors.bj"))
        self.assertEqual(self.client.get("/api/invoicing/hypersoft-sync/").status_code, 200)


@skipUnless(os.path.isdir(LOCAL_SAMPLE), "copie locale d'un dossier Hypersoft absente")
class RealFolderTests(Base):

    def test_analysis_of_a_real_folder_writes_nothing(self):
        with tempfile.TemporaryDirectory() as tmp:
            report = os.path.join(tmp, "rapport.xlsx")
            accounts_before, suppliers_before = GLAccount.objects.count(), Supplier.objects.count()
            result = sync.synchronise(LOCAL_SAMPLE, self.admin, execute=False, report_path=report)
            self.assertGreater(result.counts["comptes"]["nouveaux"], 100)
            self.assertGreater(result.counts["factures"]["nouvelles"], 0)
            self.assertEqual((GLAccount.objects.count(), Supplier.objects.count()), (accounts_before, suppliers_before))
            self.assertFalse(Invoice.objects.exists())
            self.assertTrue(os.path.getsize(report) > 0)

            done = sync.synchronise(LOCAL_SAMPLE, self.admin, execute=True)
            self.assertEqual(done.counts["factures"]["nouvelles"], result.counts["factures"]["nouvelles"])
            again = sync.synchronise(LOCAL_SAMPLE, self.admin, execute=False)
            self.assertEqual((again.counts["comptes"]["nouveaux"], again.counts["fournisseurs"]["nouveaux"],
                              again.counts["articles"]["nouveaux"], again.counts["factures"]["nouvelles"],
                              again.counts["paiements"]["factures"]), (0, 0, 0, 0, 0))
            self.assertLessEqual(abs(again.counts["controle"]["ecart"]), Decimal("1"))
