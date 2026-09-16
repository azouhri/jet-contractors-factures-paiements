"""
Extract a Hypersoft company folder (Hyper File 5.5 files) to CSV, read-only.

Usage:
    python manage.py hypersoft_extract --source "C:/HYPERSOFT/CRJETC-25" --out ./hypersoft_export

Produces journals.csv, accounts.csv, sites.csv, third_parties.csv, supplier_accounts.csv,
entries.csv and supplier_balances.csv (semicolon separated, UTF-8 with BOM for Excel).
"""

from django.core.management.base import BaseCommand, CommandError

from invoicing.utils.hypersoft_hf55 import HF55Error, extract_company, invalid_amount_count


class Command(BaseCommand):
    help = "Extract Hypersoft (Hyper File 5.5) accounting data to CSV files, read-only"

    def add_arguments(self, parser):
        parser.add_argument("--source", required=True,
                            help="Hypersoft company folder containing MV.FIC, CG.FIC, JO.FIC, ...")
        parser.add_argument("--out", required=True, help="Output directory for the CSV files")

    def handle(self, *args, **options):
        try:
            counts = extract_company(options["source"], options["out"])
        except (HF55Error, OSError) as exc:
            raise CommandError(str(exc)) from exc
        for name, count in counts.items():
            self.stdout.write(f"{name}: {count} rows")

        rejected = invalid_amount_count()
        if rejected:
            lines = max(counts.get("entries", 0), 1)
            share = rejected / (lines * 2)  # two amounts (debit, credit) per line
            if share > 0.05:
                self.stdout.write(self.style.ERROR(
                    f"ATTENTION : {rejected} montants illisibles ({share:.0%} des montants). "
                    "La structure de ce dossier ne correspond probablement pas a celle attendue : "
                    "ne pas se fier aux ecritures extraites, et signaler ce message."))
            else:
                self.stdout.write(self.style.WARNING(
                    f"{rejected} montants illisibles ignores (emplacements d'enregistrement non ecrits) - "
                    "sans consequence sur les comptes et les tiers."))
        self.stdout.write(self.style.SUCCESS(f"Extracted to {options['out']}"))
