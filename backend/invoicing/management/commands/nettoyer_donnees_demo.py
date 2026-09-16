"""
Remove the demonstration and test data before go-live.

Without --executer the command only LISTS what would be removed. With --executer it removes,
in one transaction:

* every invoice, payment batch, payment line, manual payment and advance, with their status
  history, plus every notification and every document record;
* the demo suppliers created by seed_data (with their contacts and bank accounts);
* the demo articles created by seed_data, only if other articles exist (otherwise nobody
  could enter an invoice any more);
* the role test accounts created by seed_users (assistant1@, manager1@... on the old and the new
  domain; never the administrator nor real staff), only with --supprimer-comptes-test.

Entry files already written for Hypersoft (ACH_, RGLT_, AVANCE_) are moved to an archive
sub-folder so they are never imported into Hypersoft by mistake.

It refuses to run once invoices have been taken over from Hypersoft (import_factures_ouvertes),
so it cannot wipe real data by accident.

Kept: chart of accounts, suppliers imported from Hypersoft, company and its bank accounts,
currencies, VAT rates, users.
"""

import os
import shutil
from datetime import datetime

from django.conf import settings
from django.contrib.auth import get_user_model
from django.core.management.base import BaseCommand, CommandError
from django.db import transaction
from django.db.models import Count

from documents.models import Document
from invoicing.models import (Advance, Article, CompanyBankAccount, Invoice, PaymentBatch, PaymentLine,
                              PaymentRecord, StatusHistory, Supplier)
from invoicing.utils.factures_ouvertes import IMPORT_ARTICLE_CODE
from notifications.models import Notification
from users.accounts import LEGACY_EMAIL_DOMAIN, test_account_emails

DEMO_SUPPLIERS = ["CIMBENIN", "QUINCAIL", "ELECTRICBJ", "SCHNEIDER", "HUAWEI"]
DEMO_ARTICLES = ["CIM-50KG", "FER-8MM", "FER-10MM", "FER-12MM", "GRAV-M3", "SABL-M3", "BOIS-CHARP",
                 "PAR-BRIK", "CARR-30X30", "PEINT-INT", "PEINT-EXT", "CLIM-12000", "SOLAIRE-KIT",
                 "SERV-ARCHI", "SERV-TOPO", "SERV-TERR", "MAIN-OEUVRE", "MAINT-ELEC", "PLOMB-SERV"]
DEMO_BANK_ACCOUNTS = ["BOA-XOF", "ECOBANK-XOF"]
EXPORT_PREFIXES = ("ACH_", "RGLT_", "AVANCE_")


class Command(BaseCommand):
    help = "List (default) or remove (--executer) the demonstration data before go-live"

    def add_arguments(self, parser):
        parser.add_argument("--executer", action="store_true", help="Really remove (default: list only)")
        parser.add_argument("--supprimer-comptes-test", dest="delete_test_users", action="store_true",
                            help="Also delete the seed_users role test accounts (admin kept)")

    def handle(self, *args, **options):
        User = get_user_model()
        taken_over = Invoice.objects.filter(lines__code_art=IMPORT_ARTICLE_CODE).distinct().count()
        if taken_over:
            raise CommandError(
                f"{taken_over} facture(s) reprise(s) d'Hypersoft sont deja en base : nettoyage refuse pour ne pas "
                "effacer de vraies donnees. Le nettoyage se fait AVANT l'import des factures ouvertes.")

        demo_suppliers = Supplier.objects.filter(code__in=DEMO_SUPPLIERS)
        demo_articles = Article.objects.filter(code__in=DEMO_ARTICLES)
        other_articles = Article.objects.exclude(code__in=DEMO_ARTICLES).count()
        test_users = User.objects.filter(
            email__in=test_account_emails() + test_account_emails(LEGACY_EMAIL_DOMAIN), is_superuser=False)
        export_dir = getattr(settings, "HYPERSOFT_EXPORT_DIR", "")
        export_files = sorted(f for f in (os.listdir(export_dir) if export_dir and os.path.isdir(export_dir) else [])
                              if f.startswith(EXPORT_PREFIXES) and os.path.isfile(os.path.join(export_dir, f)))

        plan = [
            ("Factures (avec lignes et reglements manuels)", Invoice.objects.count()),
            ("Lignes de paiement", PaymentLine.objects.count()),
            ("Reglements manuels", PaymentRecord.objects.count()),
            ("Lots de paiement", PaymentBatch.objects.count()),
            ("Avances", Advance.objects.count()),
            ("Historique des statuts", StatusHistory.objects.count()),
            ("Notifications", Notification.objects.count()),
            ("Documents (fiches)", Document.objects.count()),
            ("Fournisseurs de demonstration", demo_suppliers.count()),
            ("Articles de demonstration", demo_articles.count() if other_articles else 0),
            ("Fichiers Hypersoft de test (archives, pas supprimes)", len(export_files)),
            ("Comptes de test", test_users.count() if options["delete_test_users"] else 0),
        ]
        self.stdout.write("Donnees de demonstration :" if not options["executer"] else "Suppression :")
        for label, count in plan:
            self.stdout.write(f"   {label:55s} {count:6d}")

        by_author = (Invoice.objects.values("created_by__email").annotate(n=Count("id")).order_by("-n"))
        if by_author:
            self.stdout.write("Factures par auteur (a verifier : tout sera supprime) :")
            for row in by_author:
                self.stdout.write(f"   {row['created_by__email'] or '?':40s} {row['n']:6d}")
        if demo_articles.exists() and not other_articles:
            self.stdout.write(self.style.WARNING(
                "Articles de demonstration CONSERVES : aucun autre article n'existe. Creer d'abord les articles "
                "(hypersoft_articles), puis relancer le nettoyage."))
        kept = ", ".join(CompanyBankAccount.objects.filter(code__in=DEMO_BANK_ACCOUNTS).values_list("code", flat=True))
        if kept:
            self.stdout.write(self.style.WARNING(
                f"Comptes bancaires de la societe fictifs conserves ({kept}) : les corriger dans Parametres > "
                "Entreprises avec les vrais numeros."))

        if not options["executer"]:
            self.stdout.write(self.style.WARNING("Rien n'a ete supprime. Relancer avec --executer apres sauvegarde."))
            return

        with transaction.atomic():
            PaymentLine.objects.all().delete()
            PaymentBatch.objects.all().delete()
            Invoice.objects.all().delete()          # lines and manual payments follow (cascade)
            PaymentRecord.objects.all().delete()
            Advance.objects.all().delete()
            StatusHistory.objects.all().delete()
            Notification.objects.all().delete()
            Document.objects.all().delete()
            demo_suppliers.delete()                 # contacts and bank accounts follow (cascade)
            if other_articles:
                demo_articles.delete()
            if options["delete_test_users"]:
                test_users.delete()

        if export_files:
            archive = os.path.join(export_dir, f"_demo_archive_{datetime.now():%Y%m%d_%H%M}")
            os.makedirs(archive, exist_ok=True)
            for name in export_files:
                shutil.move(os.path.join(export_dir, name), os.path.join(archive, name))
            self.stdout.write(f"Fichiers Hypersoft de test deplaces dans {archive}")
        self.stdout.write(self.style.SUCCESS("Nettoyage termine."))
