import os
from datetime import date
from decimal import Decimal
from unittest import skipUnless

from django.contrib.auth import get_user_model
from django.core.management import call_command
from django.db.models import Sum
from django.test import TestCase

from invoicing.models import (Customer, GLAccount, HypersoftAccountBalance, HypersoftEntry, HypersoftFolder,
                              HypersoftSite, Invoice, Supplier)
from invoicing.utils import hypersoft_hf55 as hf
from invoicing.utils import hypersoft_sync as sync

LOCAL = r"C:\DevOps\MUSTAPHA_JET_CONTROL\HYPERSOFT\Hypersoft"


def entry(no, journal, day, account, debit=0, credit=0, site="CAM", label="x"):
    return hf.Entry(record_no=no, journal=journal, piece=str(no), entry_date=day, line_no=1, account=account,
                    account_name="", site=site, debit=Decimal(debit), credit=Decimal(credit), label=label)


JOURNALS = [hf.Journal(1, "BSIC", "Banque", 1, 0), hf.Journal(2, "Z-RES", "Résultat", 5, 0)]
ENTRIES = [
    entry(1, "AN", date(2024, 12, 31), "521100", debit=1000, site=""),     # opening balance
    entry(2, "BSIC", date(2025, 1, 5), "521100", credit=300),
    entry(3, "BSIC", date(2025, 1, 5), "605700", debit=300),
    entry(4, "BSIC", date(2025, 2, 1), "521100", debit=50, site="AN"),
    entry(5, "Z-RES", date(2025, 12, 31), "605700", credit=300),           # closing entry
]


class AccountingSyncTests(TestCase):

    @classmethod
    def setUpTestData(cls):
        cls.user = get_user_model().objects.create_user(email="c@jet-contractors.bj", name="C", password="x")
        GLAccount.objects.create(code="411101", name="CLIENT SIRAT", type="asset", account_class="4")

    def run_sync(self, entries, execute=True, name="CRJETC-25"):
        result = sync.SyncResult(execute=execute, folder=f"/hypersoft/{name}")
        sync.sync_accounting(result.folder, JOURNALS, entries, self.user, result)
        return result

    def test_entries_and_monthly_balances(self):
        result = self.run_sync(ENTRIES)
        folder = HypersoftFolder.objects.get(name="CRJETC-25")
        self.assertEqual((folder.fiscal_year, folder.entry_count, folder.has_opening_entries),
                         (2025, 5, True))
        self.assertEqual((folder.first_entry_date, folder.last_entry_date), (date(2024, 12, 31), date(2025, 12, 31)))
        self.assertEqual(result.counts["comptabilite"]["ecritures_de_cloture"], 1)
        self.assertEqual(HypersoftEntry.objects.filter(is_closing=True).count(), 1)
        bank = HypersoftAccountBalance.objects.filter(account_code="521100")
        self.assertEqual(bank.aggregate(s=Sum("balance"))["s"], Decimal("750"))
        self.assertEqual(bank.get(month=date(2025, 2, 1)).site_code, "AN")
        expense = HypersoftAccountBalance.objects.filter(account_code="605700", is_closing=False)
        self.assertEqual(expense.get().balance, Decimal("300"))            # P&L without the closing entry

    def test_reimport_replaces_the_folder_only(self):
        self.run_sync(ENTRIES)
        self.run_sync(ENTRIES[:2], name="CRJETC-24")
        self.run_sync(ENTRIES[:3])
        self.assertEqual(HypersoftEntry.objects.filter(folder__name="CRJETC-25").count(), 3)
        self.assertEqual(HypersoftEntry.objects.filter(folder__name="CRJETC-24").count(), 2)

    def test_analysis_writes_nothing(self):
        result = self.run_sync(ENTRIES, execute=False)
        self.assertEqual(result.counts["comptabilite"]["ecritures"], 5)
        self.assertFalse(HypersoftFolder.objects.exists())

    def test_folder_without_opening_entries_is_flagged(self):
        result = self.run_sync(ENTRIES[1:])
        self.assertTrue(any("report à nouveau" in a for a in result.anomalies))
        self.assertFalse(HypersoftFolder.objects.get().has_opening_entries)

    def test_sites_and_customers(self):
        result = sync.SyncResult(execute=True, folder="/hypersoft/CRJETC-25")
        sync.sync_sites([hf.Site(1, "CAM", "Centre d'affaires maritime"), hf.Site(2, "", "vide")], result, False)
        accounts = [hf.Account(1, "411101", "CLIENT SIRAT", "", ""), hf.Account(2, "411700", "Clients, retenues", "", ""),
                    hf.Account(3, "411", "Clients", "", "")]
        tiers = [hf.ThirdParty(1, "C", "77", "SONEB", "", ""), hf.ThirdParty(2, "F", "12", "Fournisseur", "", "")]
        sync.sync_customers(accounts, tiers, result, False)
        self.assertEqual(list(HypersoftSite.objects.values_list("code", flat=True)), ["CAM"])
        self.assertEqual(sorted(Customer.objects.values_list("code", flat=True)), ["411101", "C77"])
        self.assertEqual(Customer.objects.get(code="411101").account_id, "411101")
        # an earlier-year folder only adds, never renames
        sync.sync_sites([hf.Site(1, "CAM", "Ancien nom")], result, create_only=True)
        self.assertEqual(HypersoftSite.objects.get().name, "Centre d'affaires maritime")


@skipUnless(os.path.isdir(os.path.join(LOCAL, "CRJETC-24")), "copie locale d'Hypersoft absente")
class RealFolderAccountingTests(TestCase):

    @classmethod
    def setUpTestData(cls):
        call_command("seed_users", verbosity=0)
        call_command("seed_data", verbosity=0)
        cls.admin = get_user_model().objects.get(email="admin@jet-contractors.bj")

    def test_earlier_year_accounting_only_matches_hypersoft_balances(self):
        folder = os.path.join(LOCAL, "CRJETC-24")
        accounts_before = GLAccount.objects.count()
        suppliers_before = Supplier.objects.count()
        result = sync.synchronise(folder, self.admin, execute=True, accounting_only=True)
        self.assertEqual((GLAccount.objects.count(), Supplier.objects.count()), (accounts_before, suppliers_before))
        self.assertFalse(Invoice.objects.exists())
        self.assertNotIn("factures", result.counts)

        record = HypersoftFolder.objects.get(name="CRJETC-24")
        self.assertEqual((record.fiscal_year, record.has_opening_entries), (2024, True))
        journals = hf.read_journals(folder)
        accounts = hf.read_accounts(folder)
        entries = hf.read_entries(folder, journals, accounts, hf.read_sites(folder))
        self.assertEqual(record.entry_count, len(entries))
        for prefix in ("521", "401", "411", "445"):
            expected = sum((b.balance for b in hf.account_balances(entries, prefix).values()), Decimal(0))
            stored = (HypersoftAccountBalance.objects.filter(folder=record, account_code__startswith=prefix)
                      .aggregate(s=Sum("balance"))["s"])
            self.assertEqual(stored, expected, prefix)
        # classes 6 and 7 are brought to zero by the closing entries; without them the result remains
        pnl = (HypersoftAccountBalance.objects.filter(folder=record, is_closing=False, account_code__regex=r"^[67]")
               .aggregate(s=Sum("balance"))["s"])
        self.assertNotEqual(pnl, 0)
        self.assertGreater(HypersoftSite.objects.count(), 5)
        self.assertTrue(Customer.objects.filter(code__startswith="411").exists())
