"""
Import the chart of accounts and the suppliers of a Hypersoft company folder into the application.

Reads the Hyper File 5.5 files directly (read-only, see utils/hypersoft_hf55.py):

* CG.FIC  -> GLAccount  (every account; hierarchy rebuilt from the code prefixes,
                         type derived from the SYSCOHADA class digit, leaf accounts
                         allowed for posting)
* CG.FIC 4011xxxxxx + TI.FIC -> Supplier (one supplier per 10-digit supplier sub-account,
                         code = the 6-digit suffix = Hypersoft third-party code,
                         default GL account = that sub-account)

Usage:
    python manage.py hypersoft_import_referentiels --source /hypersoft/CRJETC-25 --dry-run
    python manage.py hypersoft_import_referentiels --source /hypersoft/CRJETC-25
    python manage.py hypersoft_import_referentiels --source ... --skip-suppliers --report /app/hypersoft_extract/import.csv

Existing accounts / suppliers with the same code are updated (Hypersoft is the reference);
nothing is deleted. Safe to run again after the accountant adds accounts in Hypersoft.
"""

import csv
import os
from datetime import date

from django.core.management.base import BaseCommand, CommandError
from django.db import transaction

from invoicing.models import Currency, GLAccount, Supplier
from invoicing.utils.hypersoft_hf55 import HF55Error, read_accounts, read_third_parties

SUPPLIER_PREFIX = '4011'
SUPPLIER_CODE_LENGTH = 10


def account_type_for(code):
    """SYSCOHADA class digit -> the application account type."""
    digit = code[0]
    if digit == '1':
        return 'equity'
    if digit in ('2', '3', '5'):
        return 'asset'
    if digit == '4':
        # 41 clients, 409 avances fournisseurs: assets; other class-4 accounts: liabilities
        return 'asset' if code.startswith('41') or code.startswith('409') else 'liability'
    if digit == '6':
        return 'expense'
    if digit == '7':
        return 'revenue'
    if digit == '8':
        # HAO: 81/83/85/87/89 charges, 82/84/86/88 produits
        return 'expense' if len(code) < 2 or int(code[1]) % 2 == 1 else 'revenue'
    return 'expense'


class Command(BaseCommand):
    help = "Import the Hypersoft chart of accounts and suppliers into the application (read-only on Hypersoft)"

    def add_arguments(self, parser):
        parser.add_argument('--source', required=True, help='Hypersoft company folder (contains CG.FIC, TI.FIC, ...)')
        parser.add_argument('--dry-run', action='store_true', help='Show what would be done, write nothing')
        parser.add_argument('--skip-accounts', action='store_true', help='Do not import the chart of accounts')
        parser.add_argument('--skip-suppliers', action='store_true', help='Do not import the suppliers')
        parser.add_argument('--currency', default='XOF', help='Currency code given to imported suppliers (default XOF)')
        parser.add_argument('--payment-terms', type=int, default=30, help='Payment terms (days) for imported suppliers')
        parser.add_argument('--report', help='Write a CSV report (code;kind;action;name) to this path')

    def handle(self, *args, **options):
        folder = options['source']
        dry_run = options['dry_run']
        report_rows = []
        stamp = date.today().strftime('%d/%m/%Y')
        origin = f"Importé d'Hypersoft ({os.path.basename(os.path.normpath(folder))}) le {stamp}"

        try:
            accounts = [a for a in read_accounts(folder) if a.code]
            third_parties = read_third_parties(folder) if not options['skip_suppliers'] else []
        except (HF55Error, OSError) as exc:
            raise CommandError(str(exc)) from exc

        self.stdout.write(f"Hypersoft: {len(accounts)} comptes, {len(third_parties)} tiers lus dans {folder}")
        if dry_run:
            self.stdout.write(self.style.WARNING('--dry-run : aucune écriture en base'))

        try:
            with transaction.atomic():
                if not options['skip_accounts']:
                    self._import_accounts(accounts, origin, report_rows)
                if not options['skip_suppliers']:
                    self._import_suppliers(accounts, third_parties, options, origin, report_rows)
                if dry_run:
                    raise _Rollback()
        except _Rollback:
            pass

        if options['report']:
            with open(options['report'], 'w', encoding='utf-8-sig', newline='') as handle:
                writer = csv.writer(handle, delimiter=';')
                writer.writerow(['code', 'type', 'action', 'nom'])
                writer.writerows(report_rows)
            self.stdout.write(f"Rapport écrit : {options['report']}")

    # ------------------------------------------------------------------ accounts

    def _import_accounts(self, accounts, origin, report_rows):
        valid = {a.code: a for a in accounts if a.code.isdigit() and not a.code.startswith('9')}
        skipped = [a for a in accounts if a.code not in valid]
        codes = set(valid)
        children = {code: False for code in codes}

        def parent_of(code):
            for length in range(len(code) - 1, 0, -1):
                if code[:length] in codes:
                    return code[:length]
            return None

        parents = {code: parent_of(code) for code in codes}
        for code, parent in parents.items():
            if parent:
                children[parent] = True

        created = updated = 0
        # parents first (shorter codes)
        for code in sorted(codes, key=lambda c: (len(c), c)):
            account = valid[code]
            depth = 1
            cursor = parents[code]
            while cursor:
                depth += 1
                cursor = parents[cursor]
            defaults = {
                'name': account.name[:100] or code,
                'type': account_type_for(code),
                'account_class': code[0],
                'subclass': code[:2] if len(code) >= 2 else None,
                'level': depth,
                'parent_account': GLAccount.objects.filter(code=parents[code]).first() if parents[code] else None,
                'allow_posting': not children[code],
                'is_active': True,
            }
            obj, was_created = GLAccount.objects.update_or_create(code=code, defaults=defaults)
            if was_created:
                obj.description = origin
                obj.save(update_fields=['description'])
                created += 1
            else:
                updated += 1
            report_rows.append([code, 'compte', 'créé' if was_created else 'mis à jour', defaults['name']])

        for account in skipped:
            report_rows.append([account.code, 'compte', 'ignoré (code non numérique ou classe 9)', account.name])
        self.stdout.write(self.style.SUCCESS(
            f"Plan comptable : {created} comptes créés, {updated} mis à jour, {len(skipped)} ignorés"))

    # ------------------------------------------------------------------ suppliers

    def _import_suppliers(self, accounts, third_parties, options, origin, report_rows):
        try:
            currency = Currency.objects.get(code=options['currency'])
        except Currency.DoesNotExist:
            raise CommandError(f"Devise {options['currency']} inconnue : lancer seed_data ou créer la devise d'abord")

        by_code = {}
        for tp in third_parties:
            if tp.kind.strip().upper().startswith('F') and tp.code:
                by_code[tp.code.zfill(6)] = tp
        sub_accounts = [a for a in accounts
                        if a.code.startswith(SUPPLIER_PREFIX) and len(a.code) == SUPPLIER_CODE_LENGTH]

        created = updated = 0
        unmatched = []
        for account in sorted(sub_accounts, key=lambda a: a.code):
            suffix = account.code[len(SUPPLIER_PREFIX):]
            third_party = by_code.get(suffix)
            if third_party is None:
                unmatched.append(account.code)
            name = (account.name or (third_party.name if third_party else '') or account.code)[:100]
            gl_account = GLAccount.objects.filter(code=account.code).first()
            if gl_account is None:
                # accounts were skipped or the code is new: create the sub-account so the
                # supplier can be linked to it
                parent = GLAccount.objects.filter(code=SUPPLIER_PREFIX).first()
                gl_account = GLAccount.objects.create(
                    code=account.code, name=name, type='liability', account_class='4', subclass='40',
                    level=(parent.level + 1) if parent else 3, parent_account=parent,
                    allow_posting=True, is_active=True, description=origin)
            defaults = {
                'legal_name': name,
                'currency': currency,
                'default_gl': gl_account,
                'payment_terms': options['payment_terms'],
                'is_active': True,
                'category': 'Hypersoft',
            }
            obj, was_created = Supplier.objects.update_or_create(code=suffix, defaults=defaults)
            if was_created:
                created += 1
            else:
                updated += 1
            report_rows.append([suffix, 'fournisseur', 'créé' if was_created else 'mis à jour',
                                f"{name} (compte {account.code}"
                                + (f", tél. {third_party.phone}" if third_party and third_party.phone else '') + ')'])

        self.stdout.write(self.style.SUCCESS(
            f"Fournisseurs : {created} créés, {updated} mis à jour (sous-comptes {SUPPLIER_PREFIX}xxxxxx)"))
        if unmatched:
            self.stdout.write(self.style.WARNING(
                f"{len(unmatched)} sous-comptes fournisseurs sans fiche tiers correspondante (créés d'après le compte) : "
                + ', '.join(unmatched[:10]) + (' …' if len(unmatched) > 10 else '')))


class _Rollback(Exception):
    """Raised inside the atomic block to roll back a dry run."""
