"""
Extract the open supplier invoices of a Hypersoft company folder to the Excel template.

Usage:
    python manage.py hypersoft_factures_ouvertes --source /hypersoft/CRJETC-26 \
        --out /app/hypersoft_extract/factures_ouvertes_CRJETC-26.xlsx

Read-only on Hypersoft. The file is meant to be reviewed by the accountant, then loaded
with import_factures_ouvertes. The "Controle par fournisseur" sheet compares, for each
supplier, the balance still owed in Hypersoft with the total of the invoices extracted.
"""

from django.core.management.base import BaseCommand, CommandError

from invoicing.utils import hypersoft_hf55 as hf
from invoicing.utils.factures_ouvertes import extract_open_invoices, write_workbook


def describe_detection(stdout, style):
    """Print how the entries layout was validated when the record size was not a known one."""
    info = hf.LAST_ENTRIES_DETECTION
    if not info:
        return
    if info.get("shift") is None:
        stdout.write(style.ERROR(f"MV.FIC : taille {info.get('record_size')} inconnue, aucun decalage valide."))
        for t in info.get("tried", []):
            stdout.write(f"   decalage +{t['shift']} : {t['balanced']:.1%} pieces equilibrees, "
                         f"{t['non_zero']:.1%} pieces avec montants, {t['resolved']:.1%} comptes reconnus, "
                         f"{t['labelled']:.1%} libelles lisibles, {t['unreadable']:.1%} montants illisibles")
        return
    stdout.write(style.SUCCESS(
        f"MV.FIC : taille {info['record_size']}, decalage +{info['shift']} valide : "
        f"{info['balanced']:.1%} des {info['pieces']} pieces equilibrees, "
        f"{info['resolved']:.1%} des {info['lines']} lignes sur un compte connu"))


class Command(BaseCommand):
    help = "Extract open supplier invoices from a Hypersoft folder to an Excel file (read-only)"

    def add_arguments(self, parser):
        parser.add_argument("--source", required=True, help="Hypersoft company folder (MV.FIC, CG.FIC, ...)")
        parser.add_argument("--out", required=True, help="Excel file to write (.xlsx)")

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
        rows, summary = extract_open_invoices(entries, names)
        count = write_workbook(options["out"], rows, summary, source=folder)

        opening = sum(1 for e in entries if e.journal == "AN")
        owed = sum((s["solde"] for s in summary if s["solde"] > 0), 0)
        extracted = sum((r["montant_ttc"] - r["deja_paye"] for r in rows), 0)
        gaps = [s for s in summary if s["remarque"].startswith("ECART")]
        advances = [s for s in summary if s["solde"] < 0]

        self.stdout.write(f"Ecritures lues : {len(entries)} (dont {opening} lignes de report a nouveau)")
        if hf.invalid_amount_count():
            self.stdout.write(self.style.WARNING(f"{hf.invalid_amount_count()} montants illisibles ignores"))
        self.stdout.write(f"Fournisseurs avec un solde : {len(summary)}")
        self.stdout.write(f"Factures ouvertes extraites : {count}")
        self.stdout.write(f"Total du aux fournisseurs (Hypersoft) : {owed:,.0f}".replace(",", " "))
        self.stdout.write(f"Total restant des factures extraites  : {extracted:,.0f}".replace(",", " "))
        if gaps:
            self.stdout.write(self.style.WARNING(
                f"{len(gaps)} fournisseur(s) avec un ecart a verifier (feuille 'Contrôle par fournisseur')"))
        if advances:
            self.stdout.write(f"{len(advances)} fournisseur(s) en solde debiteur (avance ou trop-paye), sans facture")
        if not opening:
            self.stdout.write(self.style.WARNING(
                "Aucune ligne de report a nouveau : les factures impayees de l'exercice precedent ne sont pas "
                "dans ce dossier (report non encore genere dans Hypersoft ?)."))
        self.stdout.write(self.style.SUCCESS(f"Fichier ecrit : {options['out']}"))
