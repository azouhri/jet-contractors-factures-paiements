"""
Reference data of a new installation, without any demonstration data.

Creates (or leaves as they are when they already exist):

* the role groups (assistant, accountant, manager, treasury);
* the currencies (XOF base currency, EUR, USD, CNY, TRY, MAD);
* the two VAT rates used in Benin: 18 % and 0 % (exempt). The 18 % rate is linked to the
  recoverable VAT account (445200) by `configurer_parametres --executer` once the chart of
  accounts has been imported from Hypersoft;
* the company JETCON with the name and tax id (IFU) read from Hypersoft.

The chart of accounts, suppliers, articles, invoices and payments come from the Hypersoft
import page. Company bank accounts are entered in Parametres > Entreprises.

    python manage.py installer_referentiels
"""

from django.contrib.auth.models import Group
from django.core.management.base import BaseCommand
from django.db import transaction

from invoicing.management.commands.configurer_parametres import (COMPANY_CODE, HYPERSOFT_IFU, HYPERSOFT_NAME,
                                                                  KEPT_VAT)
from invoicing.management.commands.seed_data import Command as SeedData
from invoicing.models import Company, Currency, VATRate
from users.accounts import SEED_ROLES


class Command(BaseCommand):
    help = "Create the reference data of a new installation (roles, currencies, VAT 18 % / 0 %, company)"

    def handle(self, *args, **options):
        with transaction.atomic():
            for role in SEED_ROLES:
                _, created = Group.objects.get_or_create(name=role)
                self.stdout.write(f"   role {role} : {'cree' if created else 'deja present'}")

            before = set(Currency.objects.values_list('code', flat=True))
            seeder = SeedData(stdout=self.stdout, stderr=self.stderr)
            seeder.style = self.style
            seeder.seed_currencies()
            added = set(Currency.objects.values_list('code', flat=True)) - before
            self.stdout.write(f"   devises ajoutees : {', '.join(sorted(added)) or 'aucune'}")

            for code, values in KEPT_VAT.items():
                _, created = VATRate.objects.get_or_create(
                    code=code, defaults=dict(values, is_active=True, country="Benin",
                                             applicable_for_purchases=True, applicable_for_sales=True))
                self.stdout.write(f"   TVA {code} : {'creee' if created else 'deja presente'}")

            xof = Currency.objects.get(code='XOF')
            company, created = Company.objects.get_or_create(
                code=COMPANY_CODE,
                defaults=dict(name=HYPERSOFT_NAME, legal_name=HYPERSOFT_NAME, tax_id=HYPERSOFT_IFU,
                              address_city="Cotonou", address_country="Benin", industry="Construction",
                              default_currency=xof, is_active=True))
            self.stdout.write(f"   societe {company.code} ({company.name}) : {'creee' if created else 'deja presente'}")

        self.stdout.write(self.style.SUCCESS(
            "Referentiels prets. Suite : creer l'administrateur, puis importer Hypersoft depuis l'application."))
