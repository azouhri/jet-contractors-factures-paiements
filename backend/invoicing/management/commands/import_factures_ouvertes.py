"""
Import open supplier invoices from the Excel template into the application.

Usage:
    python manage.py import_factures_ouvertes --modele /app/hypersoft_extract/modele_factures_ouvertes.xlsx
    python manage.py import_factures_ouvertes --fichier /app/hypersoft_extract/factures.xlsx --dry-run
    python manage.py import_factures_ouvertes --fichier /app/hypersoft_extract/factures.xlsx \
        --report /app/hypersoft_extract/factures_import.csv [--compte-defaut 471] [--utilisateur admin@...]

Invoices are created as already posted to Hypersoft (see invoicing/utils/factures_ouvertes.py).
Existing invoices (same supplier and number) are skipped, so the import can be run again.
"""

from django.contrib.auth import get_user_model
from django.core.management.base import BaseCommand, CommandError
from django.db import transaction

from invoicing.utils.factures_ouvertes import import_rows, read_workbook, write_report, write_workbook


class _Rollback(Exception):
    pass


class Command(BaseCommand):
    help = "Import open supplier invoices (already posted in Hypersoft) from the Excel template"

    def add_arguments(self, parser):
        parser.add_argument("--fichier", help="Excel file to import (.xlsx)")
        parser.add_argument("--modele", help="Write an empty template to this path and stop")
        parser.add_argument("--dry-run", action="store_true", help="Check everything, write nothing")
        parser.add_argument("--report", help="CSV report of every line (action and detail)")
        parser.add_argument("--compte-defaut", dest="compte_defaut",
                            help="Expense account for lines without one (default: 471, else 604/601)")
        parser.add_argument("--utilisateur", help="Email of the user recorded as author (default: first superuser)")

    def handle(self, *args, **options):
        if options["modele"]:
            write_workbook(options["modele"], [])
            self.stdout.write(self.style.SUCCESS(f"Modele vide ecrit : {options['modele']}"))
            return
        if not options["fichier"]:
            raise CommandError("--fichier ou --modele requis")

        User = get_user_model()
        if options["utilisateur"]:
            user = User.objects.filter(email=options["utilisateur"]).first()
            if user is None:
                raise CommandError(f"utilisateur {options['utilisateur']} introuvable")
        else:
            user = User.objects.filter(is_superuser=True, is_active=True).order_by("id").first()
            if user is None:
                raise CommandError("aucun administrateur actif : preciser --utilisateur")

        try:
            rows = read_workbook(options["fichier"])
        except (OSError, ValueError) as exc:
            raise CommandError(f"lecture impossible : {exc}") from exc
        self.stdout.write(f"{len(rows)} ligne(s) lue(s) dans {options['fichier']} (auteur : {user.email})")
        if options["dry_run"]:
            self.stdout.write(self.style.WARNING("--dry-run : aucune ecriture en base"))

        result = None
        try:
            with transaction.atomic():
                result = import_rows(rows, user, options["compte_defaut"])
                if options["dry_run"] or result.errors:
                    raise _Rollback()
        except _Rollback:
            pass

        verb = "a creer" if options["dry_run"] or result.errors else "creees"
        self.stdout.write(f"Factures {verb} : {result.created} (dont {result.partial} partiellement payees)")
        self.stdout.write(f"Lignes ignorees : {result.skipped}")
        if result.errors:
            self.stdout.write(self.style.ERROR(
                f"Lignes en erreur : {result.errors} -> RIEN n'a ete importe. Corriger le fichier et relancer."))
            for line in [l for l in result.lines if l[3] == "ERREUR"][:15]:
                self.stdout.write(f"  ligne {line[0]} ({line[1]} / {line[2]}) : {line[4]}")
        if options["report"]:
            write_report(options["report"], result)
            self.stdout.write(f"Rapport : {options['report']}")
        if not options["dry_run"] and not result.errors:
            self.stdout.write(self.style.SUCCESS("Import termine."))
