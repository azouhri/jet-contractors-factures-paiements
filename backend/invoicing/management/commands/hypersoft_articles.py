"""
Create JetControl articles from the expense accounts actually used in Hypersoft purchases.

Hypersoft has no article catalogue: every purchase is booked to an expense account, and Jet
Contractors' own invoice register is organised by that account ("Imputation"). This command
creates one article per expense account (classes 2, 3 and 6) that appears in supplier invoice
pieces, named after the account, with that account as default GL account and the VAT rate
those purchases usually carry (18 % when most of them have recoverable VAT, else 0 %).

Usage:
    python manage.py hypersoft_articles --source /hypersoft/CRJETC-26 --dry-run
    python manage.py hypersoft_articles --source /hypersoft/CRJETC-26 [--min-factures 2] \
        [--report /app/hypersoft_extract/articles.csv]

Existing articles with the same code are updated. Read-only on Hypersoft.
"""

import csv
from collections import Counter, defaultdict
from decimal import Decimal

from django.core.management.base import BaseCommand, CommandError
from django.db import transaction

from invoicing.management.commands.hypersoft_factures_ouvertes import describe_detection
from invoicing.models import Article, Currency, GLAccount, VATRate
from invoicing.utils import hypersoft_hf55 as hf
from invoicing.utils.factures_ouvertes import STANDARD_VAT_RATE, is_supplier_account, is_vat_account


class _Rollback(Exception):
    pass


class Command(BaseCommand):
    help = "Create articles from the expense accounts used in Hypersoft purchases"

    def add_arguments(self, parser):
        parser.add_argument("--source", required=True, help="Hypersoft company folder")
        parser.add_argument("--min-factures", dest="min_count", type=int, default=1,
                            help="Only accounts used in at least this many invoices (default 1)")
        parser.add_argument("--dry-run", action="store_true", help="Show what would be created, write nothing")
        parser.add_argument("--report", help="CSV report (code;nom;factures;tva;action)")

    def handle(self, *args, **options):
        folder = options["source"]
        try:
            journals = hf.read_journals(folder)
            accounts = hf.read_accounts(folder)
            sites = hf.read_sites(folder)
            entries = hf.read_entries(folder, journals, accounts, sites)
        except (hf.HF55Error, OSError) as exc:
            raise CommandError(str(exc)) from exc
        describe_detection(self.stdout, self.style)
        if not entries:
            raise CommandError("aucune ecriture lue : envoyer ce message pour ajouter la disposition de MV.FIC")

        names = {a.code: a.name for a in accounts}
        pieces = defaultdict(list)
        for e in entries:
            pieces[(e.journal, e.piece, e.entry_date)].append(e)
        used, with_vat = Counter(), Counter()
        for lines in pieces.values():
            if not any(is_supplier_account(l.account) and l.credit > 0 for l in lines):
                continue
            has_vat = any(is_vat_account(l.account) and l.debit > 0 for l in lines)
            for account in {l.account for l in lines if l.account[:1] in "236" and l.debit > 0}:
                used[account] += 1
                with_vat[account] += has_vat

        xof = Currency.objects.filter(code="XOF").first()
        standard = VATRate.objects.filter(rate=STANDARD_VAT_RATE, is_active=True).first()
        zero = VATRate.objects.filter(rate=0, is_active=True).first()
        if not (xof and standard and zero):
            raise CommandError("devise XOF, taux de TVA 18 % et 0 % requis (lancer 3-initialiser-donnees.bat)")

        if options["dry_run"]:
            self.stdout.write(self.style.WARNING("--dry-run : aucune ecriture en base"))
        report, created, updated, skipped = [], 0, 0, 0
        try:
            with transaction.atomic():
                for account, count in sorted(used.items()):
                    name = names.get(account, account)
                    share = with_vat[account] / count
                    rate = standard if share >= 0.5 else zero
                    if count < options["min_count"]:
                        continue
                    gl = GLAccount.objects.filter(code=account).first()
                    if gl is None:
                        skipped += 1
                        report.append([account, name, count, rate.rate, "ignore : compte absent (importer le plan)"])
                        continue
                    label = f"{name[:88]} ({account})"
                    _, was_created = Article.objects.update_or_create(
                        code=account,
                        defaults=dict(
                            name=label, type="product" if account.startswith("60") else "service",
                            default_gl=gl, default_vat=rate, currency=xof, is_active=True,
                            description=(f"Cree depuis Hypersoft : compte {account}, {count} facture(s), "
                                         f"{share:.0%} avec TVA recuperable"),
                        ),
                    )
                    created += was_created
                    updated += not was_created
                    report.append([account, name, count, rate.rate, "cree" if was_created else "mis a jour"])
                if options["dry_run"]:
                    raise _Rollback()
        except _Rollback:
            pass

        verb = "a creer" if options["dry_run"] else "crees"
        self.stdout.write(f"Comptes de charge utilises dans les factures : {len(used)}")
        self.stdout.write(self.style.SUCCESS(f"Articles {verb} : {created}, mis a jour : {updated}, ignores : {skipped}"))
        for row in sorted(report, key=lambda r: -r[2])[:10]:
            self.stdout.write(f"   {row[0]:10s} {row[1][:40]:40s} {row[2]:5d} factures  TVA {row[3]} %  {row[4]}")
        if options["report"]:
            with open(options["report"], "w", newline="", encoding="utf-8-sig") as handle:
                writer = csv.writer(handle, delimiter=";")
                writer.writerow(["code", "nom", "factures", "tva", "action"])
                writer.writerows(report)
            self.stdout.write(f"Rapport : {options['report']}")
