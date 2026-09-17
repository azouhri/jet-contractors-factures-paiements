"""
Replace the demonstration settings created by seed_data with Jet Contractors' real ones.

Without --executer the command only shows what it would change. With --executer, in one
transaction:

* VAT: keeps the two rates used in Benin, 18 % (booked to the recoverable VAT account,
  445200 by default) and 0 % (exempt / outside VAT). The fictitious 5, 10, 15, 20 and 25 %
  rates are deleted. An invoice line that the take-over import put on one of them (mixed
  invoice: part taxed, part exempt) is split into an 18 % line and a 0 % line with the same
  VAT amount; articles move to 18 %. A rate above 18 % that is still used is only deactivated
  and its invoices listed for review;
* company JETCON: name and tax id (IFU) from the Hypersoft company file (SO.FIC), the invented
  address, VAT number, website and year founded are cleared, the invented contacts removed;
* company bank accounts BOA-XOF and ECOBANK-XOF (invented numbers): deleted when no payment
  batch uses them, deactivated otherwise. The real accounts are then created in
  Parametres > Entreprises; the Hypersoft bank accounts (521...) are listed as a reminder.

Usage:
    python manage.py configurer_parametres
    python manage.py configurer_parametres --executer [--ifu 3202294147839] [--telephone "..."]
        [--adresse "..."] [--ville Cotonou] [--compte-tva 445200]
"""

from decimal import ROUND_HALF_UP, Decimal

from django.core.management.base import BaseCommand, CommandError
from django.db.models import Max
from django.db import transaction

from invoicing.models import (Article, Company, CompanyBankAccount, CompanyContact, GLAccount, InvoiceLine,
                              PaymentBatch, VATRate)

COMPANY_CODE = "JETCON"
# Read from the Hypersoft company file SO.FIC (company JETC); to be confirmed by Jet Contractors
HYPERSOFT_NAME = "JET CONTRACTORS"
HYPERSOFT_IFU = "3202294147839"
HYPERSOFT_PHONE = "58 58 01 01"
DEMO_CONTACT_EMAILS = ("p.mensah@jetcontractors.bj", "s.adebayo@jetcontractors.bj")
DEMO_BANK_ACCOUNTS = ("BOA-XOF", "ECOBANK-XOF")
CENT = Decimal("0.01")
KEPT_VAT = {
    "VAT-18": dict(name="TVA 18 %", rate=18, is_default=True, is_exempt=False, is_zero_rated=False,
                   description="Taux normal de TVA au Benin. TVA deductible sur achats."),
    "VAT-0": dict(name="Exonere / hors TVA (0 %)", rate=0, is_default=False, is_exempt=True, is_zero_rated=True,
                  description="Achats exoneres ou non soumis a la TVA (fournisseurs etrangers, "
                              "non assujettis, operations exonerees)."),
}


class Command(BaseCommand):
    help = "Replace the demonstration company, bank accounts and VAT rates with the real settings"

    def add_arguments(self, parser):
        parser.add_argument("--executer", action="store_true", help="Apply the changes (default: show only)")
        parser.add_argument("--nom", default=HYPERSOFT_NAME, help="Company name")
        parser.add_argument("--ifu", default=HYPERSOFT_IFU, help="Tax id (IFU)")
        parser.add_argument("--telephone", default=HYPERSOFT_PHONE)
        parser.add_argument("--adresse", default=None, help="Street address (left empty if not given)")
        parser.add_argument("--ville", default="Cotonou")
        parser.add_argument("--compte-tva", dest="vat_account", default="445200",
                            help="GL account of recoverable VAT on purchases (default 445200)")

    def handle(self, *args, **options):
        execute = options["executer"]
        company = Company.objects.filter(code=COMPANY_CODE).first()
        if company is None:
            raise CommandError(f"societe {COMPANY_CODE} introuvable (lancer 3-initialiser-donnees.bat)")
        vat_account = GLAccount.objects.filter(code=options["vat_account"]).first()
        if vat_account is None:
            raise CommandError(f"compte {options['vat_account']} absent du plan comptable (importer Hypersoft)")
        missing = [code for code in KEPT_VAT if not VATRate.objects.filter(code=code).exists()]
        if missing:
            raise CommandError(f"taux de TVA absents : {', '.join(missing)}")

        standard_rate = Decimal("18")
        self.stdout.write(self.style.MIGRATE_HEADING("TVA"))
        vat_plan = []
        for vat in VATRate.objects.order_by("rate"):
            if vat.code in KEPT_VAT:
                vat_plan.append((vat, "garder"))
                self.stdout.write(f"   {vat.code:8s} {vat.rate:>6} %  garde : {KEPT_VAT[vat.code]['name']}"
                                  + (f", compte {vat_account.code}" if vat.rate > 0 else ""))
                continue
            lines = InvoiceLine.objects.filter(vat_rate=vat)
            articles = Article.objects.filter(default_vat=vat).count()
            if lines.exists() and vat.rate > standard_rate:
                action = "desactiver"
                detail = (f"{lines.count()} ligne(s) de facture a {vat.rate} %, taux superieur a 18 % : "
                          "factures a verifier : " + ", ".join(sorted(set(
                              lines.values_list("invoice__invoice_number", flat=True)))[:10]))
            else:
                action = "supprimer"
                detail = vat.name
                if lines.exists():
                    detail += f" ; {lines.count()} ligne(s) de facture scindee(s) en 18 % + 0 %"
            if articles:
                detail += f" ; {articles} article(s) passe(s) a 18 %"
            vat_plan.append((vat, action))
            self.stdout.write(f"   {vat.code:8s} {vat.rate:>6} %  {action} : {detail}")

        self.stdout.write(self.style.MIGRATE_HEADING("Societe"))
        self.stdout.write(f"   {company.code} : '{company.name}' -> '{options['nom']}'")
        self.stdout.write(f"   IFU : '{company.tax_id}' -> '{options['ifu']}'")
        self.stdout.write(f"   Adresse : '{company.address_street}' -> '{options['adresse'] or ''}', {options['ville']}")
        contacts = CompanyContact.objects.filter(company=company, email__in=DEMO_CONTACT_EMAILS)
        for contact in contacts:
            self.stdout.write(f"   contact fictif supprime : {contact.first_name} {contact.last_name}")

        self.stdout.write(self.style.MIGRATE_HEADING("Comptes bancaires de la societe"))
        bank_plan = []
        for bank in CompanyBankAccount.objects.filter(code__in=DEMO_BANK_ACCOUNTS):
            used = PaymentBatch.objects.filter(company_bank_account=bank).exists()
            action = "desactiver (utilise par un lot)" if used else "supprimer"
            bank_plan.append((bank, action))
            self.stdout.write(f"   {bank.code:12s} {bank.account_number:18s} {action} (numero invente)")
        others = CompanyBankAccount.objects.exclude(code__in=DEMO_BANK_ACCOUNTS)
        for bank in others:
            state = "actif" if bank.is_active else "inactif"
            self.stdout.write(f"   {bank.code:12s} {bank.account_number:18s} {bank.bank_name} {bank.currency_id} ({state})")
        banks_gl = GLAccount.objects.filter(code__startswith="52", allow_posting=True).order_by("code")
        if banks_gl:
            self.stdout.write("   Comptes de banque dans Hypersoft (a creer dans Parametres > Entreprises, "
                              "avec le vrai numero de compte) :")
            for gl in banks_gl:
                self.stdout.write(f"      {gl.code}  {gl.name}")

        if not execute:
            self.stdout.write(self.style.WARNING("Rien n'a ete modifie. Relancer avec --executer."))
            return

        standard = VATRate.objects.get(code="VAT-18")
        zero = VATRate.objects.get(code="VAT-0")
        with transaction.atomic():
            for vat, action in vat_plan:
                if action == "garder":
                    values = dict(KEPT_VAT[vat.code], is_active=True, country="Benin",
                                  applicable_for_purchases=True,
                                  gl_account=vat_account if vat.rate > 0 else None)
                    for field, value in values.items():
                        setattr(vat, field, value)
                    vat.save()
                    continue
                Article.objects.filter(default_vat=vat).update(default_vat=standard)
                if action == "supprimer":
                    for line in InvoiceLine.objects.filter(vat_rate=vat).select_related("invoice"):
                        self._split_line(line, standard, zero)
                    vat.delete()
                else:
                    VATRate.objects.filter(pk=vat.pk).update(is_active=False, is_default=False)

            contacts.delete()
            for bank, action in bank_plan:
                if action == "supprimer":
                    bank.delete()
                else:
                    CompanyBankAccount.objects.filter(pk=bank.pk).update(is_active=False, is_default_account=False)

            company.refresh_from_db()
            company.name = options["nom"]
            company.legal_name = options["nom"]
            company.tax_id = options["ifu"]
            company.vat_number = None
            company.address_street = options["adresse"]
            company.address_city = options["ville"]
            company.address_postal_code = None
            company.address_country = "Benin"
            company.website = None
            company.company_size = None
            company.year_founded = None
            if company.default_bank_account_code in DEMO_BANK_ACCOUNTS:
                company.default_bank_account_code = None
            if not CompanyContact.objects.filter(pk=company.default_contact_id or None).exists():
                company.default_contact_id = None
            company.save()
            if options["telephone"]:
                CompanyContact.objects.update_or_create(
                    company=company, first_name="Standard", last_name=options["nom"][:50],
                    defaults=dict(is_primary=True, phone=options["telephone"], is_active=True,
                                  notes="Telephone repris d'Hypersoft"),
                )

        self.stdout.write(self.style.SUCCESS(
            "Parametres mis a jour. A faire dans Parametres > Entreprises : adresse, et un compte bancaire "
            "reel par devise (numero, banque, SWIFT), marque 'par defaut'."))

    @staticmethod
    def _split_line(line, standard, zero):
        """Replace a line at an intermediate rate by an 18 % line and a 0 % line, same VAT amount."""
        rate = line.vat_rate.rate
        total = line.amount_ht
        taxable = (total * rate / standard.rate).quantize(CENT, rounding=ROUND_HALF_UP)
        rest = total - taxable
        line.vat_rate, line.tva = standard, standard.rate
        line.amount_ht = line.unit_price = taxable
        line.qty = Decimal("1")
        line.save()
        if rest > 0:
            last = line.invoice.lines.aggregate(n=Max("line_no"))["n"] or 0
            InvoiceLine.objects.create(
                invoice=line.invoice, line_no=last + 1, article=line.article, code_art=line.code_art,
                gl_account=line.gl_account, qty=Decimal("1"), unit_price=rest, vat_rate=zero,
                tva=zero.rate, amount_ht=rest,
            )
