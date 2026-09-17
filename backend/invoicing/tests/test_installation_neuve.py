"""
New installation: reference data without demonstration data, administrator typed at the prompt,
then a full Hypersoft import on that minimal base (real CRJETC-25 copy when present).
"""
import os
from decimal import Decimal
from io import StringIO
from unittest import mock, skipUnless

from django.contrib.auth import get_user_model
from django.contrib.auth.models import Group
from django.core.management import call_command
from django.core.management.base import CommandError
from django.test import TestCase

from invoicing.models import (Article, Company, CompanyBankAccount, Currency, GLAccount, HypersoftFolder, Invoice,
                              Supplier, VATRate)
from invoicing.utils import hypersoft_sync as sync

LOCAL = r"C:\DevOps\MUSTAPHA_JET_CONTROL\HYPERSOFT\Hypersoft"


class ReferenceDataTests(TestCase):

    def test_reference_data_without_demo(self):
        call_command("installer_referentiels", stdout=StringIO())
        call_command("installer_referentiels", stdout=StringIO())      # running it twice changes nothing
        self.assertLessEqual({"assistant", "accountant", "manager", "treasury"},
                             set(Group.objects.values_list("name", flat=True)))
        self.assertTrue(Currency.objects.get(code="XOF").is_base_currency)
        self.assertEqual(set(VATRate.objects.values_list("code", flat=True)), {"VAT-18", "VAT-0"})
        self.assertEqual(VATRate.objects.get(code="VAT-18").rate, Decimal("18"))
        company = Company.objects.get(code="JETCON")
        self.assertEqual((company.name, company.tax_id), ("JET CONTRACTORS", "3202294147839"))
        for model in (Supplier, Article, GLAccount, CompanyBankAccount, Invoice):
            self.assertFalse(model.objects.exists(), model.__name__)
        self.assertFalse(get_user_model().objects.filter(is_superuser=True).exists())

    def test_administrator_created_with_typed_password(self):
        User = get_user_model()
        with mock.patch("getpass.getpass", side_effect=["Cotonou-2026!x", "Cotonou-2026!x"]):
            call_command("creer_administrateur", stdout=StringIO())
        admin = User.objects.get(email="admin@jet-contractors.bj")
        self.assertTrue(admin.is_superuser and admin.check_password("Cotonou-2026!x"))
        # a second run leaves the existing administrator alone
        with mock.patch("getpass.getpass") as prompt:
            call_command("creer_administrateur", stdout=StringIO())
            prompt.assert_not_called()

    def test_administrator_without_password(self):
        call_command("creer_administrateur", "--mot-de-passe-plus-tard", stdout=StringIO())
        admin = get_user_model().objects.get(email="admin@jet-contractors.bj")
        self.assertTrue(admin.is_superuser)
        self.assertFalse(admin.has_usable_password())

    def test_administrator_not_created_when_passwords_differ(self):
        with mock.patch("getpass.getpass", side_effect=["a-Long-pass-1", "other-Pass-2"] * 3), \
                self.assertRaises(CommandError):
            call_command("creer_administrateur", stdout=StringIO(), stderr=StringIO())
        self.assertFalse(get_user_model().objects.filter(is_superuser=True).exists())


@skipUnless(os.path.isdir(os.path.join(LOCAL, "CRJETC-25")), "copie locale d'Hypersoft absente")
class FirstImportTests(TestCase):

    def test_full_import_then_settings_on_a_new_base(self):
        call_command("installer_referentiels", stdout=StringIO())
        with mock.patch("getpass.getpass", side_effect=["Cotonou-2026!x", "Cotonou-2026!x"]):
            call_command("creer_administrateur", stdout=StringIO())
        admin = get_user_model().objects.get(email="admin@jet-contractors.bj")

        result = sync.synchronise(os.path.join(LOCAL, "CRJETC-25"), admin, execute=True)
        self.assertGreater(GLAccount.objects.count(), 100)
        self.assertGreater(Supplier.objects.count(), 100)
        self.assertEqual(Invoice.objects.count(), 311)
        self.assertEqual(HypersoftFolder.objects.get().fiscal_year, 2025)
        control = result.counts["controle"]
        self.assertEqual(control["ecart"], 0)

        # VAT linked to the imported recoverable VAT account; company kept
        call_command("configurer_parametres", "--executer", stdout=StringIO())
        self.assertEqual(VATRate.objects.get(code="VAT-18").gl_account_id, "445200")
        self.assertEqual(set(VATRate.objects.values_list("code", flat=True)), {"VAT-18", "VAT-0"})
        self.assertEqual(Company.objects.get(code="JETCON").tax_id, "3202294147839")
