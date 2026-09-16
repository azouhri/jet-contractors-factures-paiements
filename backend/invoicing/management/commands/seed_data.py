from django.core.management.base import BaseCommand
from django.contrib.auth import get_user_model
from django.db import transaction

from users.accounts import admin_user_or_fail
from django.utils.translation import gettext_lazy as _

from invoicing.models import (
    Currency, GLAccount, VATRate, 
    Company, CompanyContact, CompanyBankAccount,
    Supplier, SupplierContact, SupplierBankAccount,
    Article
)

User = get_user_model()

class Command(BaseCommand):
    help = 'Seeds the database with initial data for the invoicing app'

    def handle(self, *args, **kwargs):
        self.stdout.write('Seeding invoicing data...')
        
        # Get admin user for created_by fields
        try:
            admin_user = admin_user_or_fail()
        except User.DoesNotExist:
            self.stdout.write(self.style.ERROR('Admin user not found. Please run seed_users command first.'))
            return
        
        # Seed data in the correct order to maintain relationships
        self.seed_currencies()
        self.seed_gl_accounts()
        self.seed_vat_rates()
        self.seed_company()
        self.seed_suppliers()
        self.seed_articles()
        
        self.stdout.write(self.style.SUCCESS('Invoicing data seeded successfully!'))
        
    def seed_currencies(self):
        """Seed currency data"""
        self.stdout.write('Seeding currencies...')
        
        currencies = [
            {
                'code': 'XOF',
                'name': 'Franc CFA BCEAO',
                'symbol': 'FCFA',
                'decimal_places': 0,
                'active': True,
                'is_base_currency': True,
                'symbol_position': 'after',
                'thousands_separator': ' ',
                'decimal_separator': ',',
                'country': 'Bénin'
            },
            {
                'code': 'USD',
                'name': 'Dollar Américain',
                'symbol': '$',
                'decimal_places': 2,
                'active': True,
                'is_base_currency': False,
                'symbol_position': 'before',
                'thousands_separator': ',',
                'decimal_separator': '.',
                'country': 'États-Unis'
            },
            {
                'code': 'EUR',
                'name': 'Euro',
                'symbol': '€',
                'decimal_places': 2,
                'active': True,
                'is_base_currency': False,
                'symbol_position': 'after',
                'thousands_separator': ' ',
                'decimal_separator': ',',
                'country': 'Union Européenne'
            },
            {
                'code': 'CNY',
                'name': 'Yuan Chinois',
                'symbol': '¥',
                'decimal_places': 2,
                'active': True,
                'is_base_currency': False,
                'symbol_position': 'before',
                'thousands_separator': ',',
                'decimal_separator': '.',
                'country': 'Chine'
            },
            {
                'code': 'TRY',
                'name': 'Livre Turque',
                'symbol': '₺',
                'decimal_places': 2,
                'active': True,
                'is_base_currency': False,
                'symbol_position': 'after',
                'thousands_separator': '.',
                'decimal_separator': ',',
                'country': 'Turquie'
            },
            {
                'code': 'MAD',
                'name': 'Dirham Marocain',
                'symbol': 'DH',
                'decimal_places': 2,
                'active': True,
                'is_base_currency': False,
                'symbol_position': 'after',
                'thousands_separator': ' ',
                'decimal_separator': ',',
                'country': 'Maroc'
            }
        ]
        
        for currency_data in currencies:
            currency, created = Currency.objects.update_or_create(
                code=currency_data['code'],
                defaults=currency_data
            )
            if created:
                self.stdout.write(self.style.SUCCESS(f'Created currency: {currency.code} - {currency.name}'))
            else:
                self.stdout.write(self.style.WARNING(f'Updated currency: {currency.code} - {currency.name}'))
    
    def seed_gl_accounts(self):
        """Seed GL accounts based on OHADA chart of accounts for Benin"""
        self.stdout.write('Seeding GL accounts...')
        
        accounts = [
            # Clients et ventes
            {"code": "4111", "name": "Clients", "description": "Créances clients", "type": "asset", "account_class": "4"},
            {"code": "7011", "name": "Ventes de marchandises", "description": "Revenus des ventes", "type": "revenue", "account_class": "7"},
            {"code": "7061", "name": "Services vendus", "description": "Prestations de services", "type": "revenue", "account_class": "7"},
            
            # Fournisseurs et achats
            {"code": "4011", "name": "Fournisseurs", "description": "Dettes fournisseurs", "type": "liability", "account_class": "4"},
            {"code": "4081", "name": "Factures non parvenues", "description": "Factures fournisseurs attendues", "type": "liability", "account_class": "4"},
            {"code": "4091", "name": "Avances versées aux fournisseurs", "description": "Acomptes fournisseurs", "type": "asset", "account_class": "4"},

            # TVA
            {"code": "4431", "name": "TVA facturée", "description": "TVA sur ventes", "type": "liability", "account_class": "4"},
            {"code": "4452", "name": "TVA récupérable sur achats", "description": "TVA sur achats", "type": "asset", "account_class": "4"},
            {"code": "4441", "name": "TVA due", "description": "Montant net de TVA à payer", "type": "liability", "account_class": "4"},

            # Banque et caisse
            {"code": "5211", "name": "Banque BOA", "description": "Compte bancaire principal", "type": "asset", "account_class": "5"},
            {"code": "5212", "name": "Banque Ecobank", "description": "Compte bancaire secondaire", "type": "asset", "account_class": "5"},
            {"code": "5711", "name": "Caisse siège social", "description": "Encaissement espèces", "type": "asset", "account_class": "5"},

            # Avances et acomptes clients
            {"code": "4191", "name": "Acomptes reçus des clients", "description": "Avances clients", "type": "liability", "account_class": "4"},

            # Change
            {"code": "676", "name": "Pertes de change", "description": "Pertes liées aux variations de taux", "type": "expense", "account_class": "6"},
            {"code": "776", "name": "Gains de change", "description": "Gains liés aux variations de taux", "type": "revenue", "account_class": "7"},
            
            # Articles - achats
            {"code": "601", "name": "Achats de marchandises", "description": "Achats de biens destinés à la revente", "type": "expense", "account_class": "6"},
            {"code": "602", "name": "Achats de matières premières", "description": "Achats pour la production", "type": "expense", "account_class": "6"},
            {"code": "604", "name": "Achats d'études et prestations", "description": "Services achetés pour la production", "type": "expense", "account_class": "6"},
            {"code": "605", "name": "Achats de matériel et équipements", "description": "Petits équipements", "type": "expense", "account_class": "6"},
            {"code": "608", "name": "Achats d'emballages", "description": "Emballages et conditionnements", "type": "expense", "account_class": "6"},
            
            # Charges externes
            {"code": "611", "name": "Sous-traitance générale", "description": "Services sous-traités", "type": "expense", "account_class": "6"},
            {"code": "612", "name": "Redevances crédit-bail", "description": "Leasing et crédit-bail", "type": "expense", "account_class": "6"},
            {"code": "613", "name": "Locations", "description": "Loyers et charges locatives", "type": "expense", "account_class": "6"},
            {"code": "614", "name": "Entretien et réparations", "description": "Maintenance des équipements", "type": "expense", "account_class": "6"},
            {"code": "616", "name": "Primes d'assurances", "description": "Assurances diverses", "type": "expense", "account_class": "6"},
            {"code": "618", "name": "Documentation", "description": "Documentation technique", "type": "expense", "account_class": "6"},
            
            # Autres charges externes
            {"code": "621", "name": "Personnel extérieur", "description": "Personnel intérimaire", "type": "expense", "account_class": "6"},
            {"code": "622", "name": "Honoraires", "description": "Prestataires indépendants", "type": "expense", "account_class": "6"},
            {"code": "623", "name": "Publicité et marketing", "description": "Promotion commerciale", "type": "expense", "account_class": "6"},
            {"code": "624", "name": "Transport", "description": "Transport sur achats et ventes", "type": "expense", "account_class": "6"},
            {"code": "625", "name": "Déplacements et missions", "description": "Frais de déplacements", "type": "expense", "account_class": "6"},
            {"code": "626", "name": "Frais postaux et télécommunications", "description": "Téléphone et internet", "type": "expense", "account_class": "6"},
            {"code": "627", "name": "Frais bancaires", "description": "Commissions bancaires", "type": "expense", "account_class": "6"},
            
            # Salaires et charges
            {"code": "661", "name": "Salaires et appointements", "description": "Rémunérations du personnel", "type": "expense", "account_class": "6"},
            {"code": "662", "name": "Primes et gratifications", "description": "Primes diverses", "type": "expense", "account_class": "6"},
            {"code": "663", "name": "Indemnités et avantages", "description": "Avantages en nature", "type": "expense", "account_class": "6"},
            {"code": "664", "name": "Charges sociales", "description": "Cotisations sociales", "type": "expense", "account_class": "6"},
            
            # Amortissements et provisions
            {"code": "681", "name": "Dotations aux amortissements", "description": "Amortissements des immobilisations", "type": "expense", "account_class": "6"},
            {"code": "691", "name": "Dotations aux provisions", "description": "Provisions pour risques", "type": "expense", "account_class": "6"},
        ]
        
        for account_data in accounts:
            account, created = GLAccount.objects.update_or_create(
                code=account_data["code"],
                defaults={
                    "name": account_data["name"],
                    "description": account_data["description"],
                    "type": account_data["type"],
                    "account_class": account_data["account_class"],
                    "allow_posting": True,
                    "is_active": True,
                    "level": 3
                }
            )
            if created:
                self.stdout.write(self.style.SUCCESS(f"Created GL account: {account.code} - {account.name}"))
            else:
                self.stdout.write(self.style.WARNING(f"Updated GL account: {account.code} - {account.name}"))
    
    def seed_vat_rates(self):
        """Seed VAT rates for Benin and international business"""
        self.stdout.write('Seeding VAT rates...')
        
        # Get GL account for VAT
        try:
            vat_gl_account = GLAccount.objects.get(code='4431')  # TVA facturée
        except GLAccount.DoesNotExist:
            self.stdout.write(self.style.WARNING('GL Account for VAT not found. Using None.'))
            vat_gl_account = None
        
        vat_rates = [
            {
                'code': 'VAT-0',
                'name': 'Exonéré de TVA',
                'description': 'Produits et services exonérés de TVA',
                'rate': 0.00,
                'gl_account': vat_gl_account,
                'is_active': True,
                'country': 'Bénin',
                'applicable_for_sales': True,
                'applicable_for_purchases': True,
                'is_default': False,
                'is_reduced': False,
                'is_exempt': True,
                'is_zero_rated': True,
                'effective_date': '2010-01-01'
            },
            {
                'code': 'VAT-5',
                'name': 'TVA 5%',
                'description': 'Taux réduit pour certains produits et services',
                'rate': 5.00,
                'gl_account': vat_gl_account,
                'is_active': True,
                'country': 'Bénin',
                'applicable_for_sales': True,
                'applicable_for_purchases': True,
                'is_default': False,
                'is_reduced': True,
                'is_exempt': False,
                'is_zero_rated': False,
                'effective_date': '2010-01-01'
            },
            {
                'code': 'VAT-10',
                'name': 'TVA 10%',
                'description': 'Taux intermédiaire de TVA',
                'rate': 10.00,
                'gl_account': vat_gl_account,
                'is_active': True,
                'country': 'Bénin',
                'applicable_for_sales': True,
                'applicable_for_purchases': True,
                'is_default': False,
                'is_reduced': True,
                'is_exempt': False,
                'is_zero_rated': False,
                'effective_date': '2010-01-01'
            },
            {
                'code': 'VAT-15',
                'name': 'TVA 15%',
                'description': 'Taux intermédiaire de TVA',
                'rate': 15.00,
                'gl_account': vat_gl_account,
                'is_active': True,
                'country': 'Bénin',
                'applicable_for_sales': True,
                'applicable_for_purchases': True,
                'is_default': False,
                'is_reduced': False,
                'is_exempt': False,
                'is_zero_rated': False,
                'effective_date': '2010-01-01'
            },
            {
                'code': 'VAT-18',
                'name': 'TVA 18%',
                'description': 'Taux standard de TVA au Bénin',
                'rate': 18.00,
                'gl_account': vat_gl_account,
                'is_active': True,
                'country': 'Bénin',
                'applicable_for_sales': True,
                'applicable_for_purchases': True,
                'is_default': True,
                'is_reduced': False,
                'is_exempt': False,
                'is_zero_rated': False,
                'effective_date': '2010-01-01'
            },
            {
                'code': 'VAT-20',
                'name': 'TVA 20%',
                'description': 'Taux standard de TVA pour importations spécifiques',
                'rate': 20.00,
                'gl_account': vat_gl_account,
                'is_active': True,
                'country': 'International',
                'applicable_for_sales': True,
                'applicable_for_purchases': True,
                'is_default': False,
                'is_reduced': False,
                'is_exempt': False,
                'is_zero_rated': False,
                'effective_date': '2010-01-01'
            },
            {
                'code': 'VAT-25',
                'name': 'TVA 25%',
                'description': 'Taux majoré pour produits de luxe',
                'rate': 25.00,
                'gl_account': vat_gl_account,
                'is_active': True,
                'country': 'International',
                'applicable_for_sales': True,
                'applicable_for_purchases': True,
                'is_default': False,
                'is_reduced': False,
                'is_exempt': False,
                'is_zero_rated': False,
                'effective_date': '2010-01-01'
            }
        ]
        
        for vat_data in vat_rates:
            vat, created = VATRate.objects.update_or_create(
                code=vat_data['code'],
                defaults=vat_data
            )
            if created:
                self.stdout.write(self.style.SUCCESS(f"Created VAT rate: {vat.code} - {vat.name}"))
            else:
                self.stdout.write(self.style.WARNING(f"Updated VAT rate: {vat.code} - {vat.name}"))
    
    def seed_company(self):
        """Seed company information for Jet Contractors in Benin"""
        self.stdout.write('Seeding company information...')
        
        # Get XOF currency
        try:
            xof_currency = Currency.objects.get(code='XOF')
        except Currency.DoesNotExist:
            self.stdout.write(self.style.ERROR('XOF currency not found. Please run seed_currencies first.'))
            return
        
        with transaction.atomic():
            # Create the company
            company_data = {
                'code': 'JETCON',
                'name': 'Jet Contractors',
                'legal_name': 'Jet Contractors Bénin SARL',
                'tax_id': 'BEN123456789',
                'vat_number': 'BEN987654321',
                'address_street': '123 Boulevard Saint-Michel',
                'address_city': 'Cotonou',
                'address_postal_code': '01 BP 1234',
                'address_country': 'Bénin',
                'website': 'https://jetcontractors.bj',
                'industry': 'Construction',
                'company_size': 'Moyen',
                'year_founded': 2010,
                'default_currency': xof_currency
            }
                
            company, created = Company.objects.update_or_create(
                code=company_data.get('code'),
                defaults=company_data
            )
            
            if created:
                self.stdout.write(self.style.SUCCESS(f"Created company: {company.code} - {company.name}"))
            else:
                self.stdout.write(self.style.WARNING(f"Updated company: {company.code} - {company.name}"))
            
            # Add bank accounts for Benin-based banks
            bank_accounts = [
                {
                    'code': 'BOA-XOF',
                    'name': 'Compte Principal BOA',
                    'company': company,
                    'account_number': 'BEN123456789012',
                    'bank_name': 'Bank Of Africa',
                    'branch': 'Cotonou - Ganhi',
                    'currency': xof_currency,
                    'swift_code': 'BOABBJBJ',
                    'bank_address_street': '135 Avenue Steinmetz',
                    'bank_address_city': 'Cotonou',
                    'bank_address_postal_code': '01 BP 2494',
                    'bank_address_country': 'Bénin',
                    'is_default_account': True,
                    'is_active': True,
                    'account_type': 'checking',
                    'contact_person': 'Adrien Kokou',
                    'contact_phone': '+229 21 31 24 24',
                    'online_banking': True,
                    'notes': 'Compte principal pour les opérations courantes',
                    'opening_date': '2010-03-15',
                    'opening_balance': 1000000
                },
                {
                    'code': 'ECOBANK-XOF',
                    'name': 'Compte Secondaire Ecobank',
                    'company': company,
                    'account_number': 'BEN987654321098',
                    'bank_name': 'Ecobank',
                    'branch': 'Cotonou - Haie Vive',
                    'currency': xof_currency,
                    'swift_code': 'ECOCBJBJ',
                    'bank_address_street': '42 Avenue Jean-Paul II',
                    'bank_address_city': 'Cotonou',
                    'bank_address_postal_code': '01 BP 1280',
                    'bank_address_country': 'Bénin',
                    'is_default_account': False,
                    'is_active': True,
                    'account_type': 'checking',
                    'contact_person': 'Marie Dossou',
                    'contact_phone': '+229 21 31 40 23',
                    'online_banking': True,
                    'notes': 'Compte secondaire pour les opérations spécifiques',
                    'opening_date': '2015-06-10',
                    'opening_balance': 500000
                }
            ]
            
            for bank_data in bank_accounts:
                bank, created = CompanyBankAccount.objects.update_or_create(
                    code=bank_data['code'],
                    defaults=bank_data
                )
                if created:
                    self.stdout.write(self.style.SUCCESS(f"Created bank account: {bank.code} - {bank.name}"))
                else:
                    self.stdout.write(self.style.WARNING(f"Updated bank account: {bank.code} - {bank.name}"))
            
            # Add contacts
            contacts = [
                {
                    'company': company,
                    'is_primary': True,
                    'first_name': 'Pascal',
                    'last_name': 'Mensah',
                    'position': 'Directeur Général',
                    'department': 'Direction',
                    'email': 'p.mensah@jetcontractors.bj',
                    'phone': '+229 21 30 45 67',
                    'mobile': '+229 97 12 34 56',
                    'is_active': True,
                    'notes': 'Contact principal'
                },
                {
                    'company': company,
                    'is_primary': False,
                    'first_name': 'Sophie',
                    'last_name': 'Adebayo',
                    'position': 'Directrice Financière',
                    'department': 'Finance',
                    'email': 's.adebayo@jetcontractors.bj',
                    'phone': '+229 21 30 45 68',
                    'mobile': '+229 97 98 76 54',
                    'is_active': True,
                    'notes': 'Contact pour questions financières'
                }
            ]
            
            for contact_data in contacts:
                contact = CompanyContact.objects.create(**contact_data)
                self.stdout.write(self.style.SUCCESS(
                    f"Created company contact: {contact.first_name} {contact.last_name}"))
            
            # Set default bank account and contact if they exist
            default_bank = CompanyBankAccount.objects.filter(company=company, is_default_account=True).first()
            default_contact = CompanyContact.objects.filter(company=company, is_primary=True).first()
            
            if default_bank:
                company.default_bank_account_code = default_bank.code
            if default_contact:
                company.default_contact_id = str(default_contact.id)
                
            if default_bank or default_contact:
                company.save()
    
    def seed_suppliers(self):
        """Seed suppliers for Jet Contractors Benin - limited to 5 suppliers with contacts and bank accounts"""
        self.stdout.write('Seeding suppliers...')
        
        try:
            # Get currencies
            xof_currency = Currency.objects.get(code='XOF')
            eur_currency = Currency.objects.get(code='EUR')
            usd_currency = Currency.objects.get(code='USD')
            cny_currency = Currency.objects.get(code='CNY')
            
            # Get supplier GL account
            supplier_gl_account = GLAccount.objects.get(code='4011')  # Fournisseurs
        except (Currency.DoesNotExist, GLAccount.DoesNotExist) as e:
            self.stdout.write(self.style.ERROR(f'Required data not found: {str(e)}'))
            self.stdout.write(self.style.ERROR('Please run seed_currencies and seed_gl_accounts first.'))
            return
            
        with transaction.atomic():
            # Limited to 5 key suppliers (3 local, 2 international)
            suppliers_data = [
                # Local supplier 1 - Cement
                {
                    'code': 'CIMBENIN',
                    'legal_name': 'Ciment du Bénin SA',
                    'vat_number': 'BEN123456789',
                    'address_street': '01 BP 2520 Cotonou',
                    'address_city': 'Cotonou',
                    'address_postal_code': '01 BP 2520',
                    'address_country': 'Bénin',
                    'currency': xof_currency,
                    'default_gl': supplier_gl_account,
                    'payment_terms': 30,
                    'credit_limit': 10000000,
                    'category': 'Matériaux',
                    'industry': 'Construction',
                    'website': 'https://www.cimbenin.com',
                    'is_active': True,
                    'contacts': [
                        {
                            'is_primary': True,
                            'first_name': 'Kofi',
                            'last_name': 'Adeyemi',
                            'position': 'Directeur Commercial',
                            'department': 'Ventes',
                            'email': 'k.adeyemi@cimbenin.com',
                            'phone': '+229 21 33 44 55',
                            'mobile': '+229 97 87 65 43',
                            'preferred_language': 'fr',
                            'preferred_contact_method': 'email',
                            'is_active': True
                        },
                        {
                            'is_primary': False,
                            'first_name': 'Amina',
                            'last_name': 'Okoye',
                            'position': 'Responsable Comptes Clients',
                            'department': 'Finance',
                            'email': 'a.okoye@cimbenin.com',
                            'phone': '+229 21 33 44 56',
                            'mobile': '+229 97 12 34 56',
                            'preferred_language': 'fr',
                            'preferred_contact_method': 'email',
                            'is_active': True
                        }
                    ],
                    'bank_accounts': [
                        {
                            'is_default': True,
                            'account_name': 'Ciment du Bénin SA',
                            'account_number': 'BJ66123456789012345678901',
                            'bank_name': 'Ecobank Bénin',
                            'branch': 'Cotonou - Ganhi',
                            'currency': xof_currency,
                            'swift_code': 'ECOCBJBJ',
                            'iban': 'BJ66123456789012345678901',
                            'bank_address': 'Rue du Commerce, Cotonou, Bénin',
                            'is_active': True
                        }
                    ]
                },
                # Local supplier 2 - Hardware
                {
                    'code': 'QUINCAIL',
                    'legal_name': 'Quincaillerie Générale',
                    'vat_number': 'BEN456789012',
                    'address_street': 'Avenue Jean-Paul II',
                    'address_city': 'Cotonou',
                    'address_postal_code': '01 BP 4567',
                    'address_country': 'Bénin',
                    'currency': xof_currency,
                    'default_gl': supplier_gl_account,
                    'payment_terms': 15,
                    'credit_limit': 2500000,
                    'category': 'Quincaillerie',
                    'industry': 'Construction',
                    'website': 'https://www.quincail.bj',
                    'is_active': True,
                    'contacts': [
                        {
                            'is_primary': True,
                            'first_name': 'Emmanuel',
                            'last_name': 'Tonou',
                            'position': 'Propriétaire',
                            'department': 'Direction',
                            'email': 'e.tonou@quincail.bj',
                            'phone': '+229 21 32 45 67',
                            'mobile': '+229 97 23 45 67',
                            'preferred_language': 'fr',
                            'preferred_contact_method': 'phone',
                            'is_active': True
                        }
                    ],
                    'bank_accounts': [
                        {
                            'is_default': True,
                            'account_name': 'Quincaillerie Générale',
                            'account_number': 'BJ66234567890123456789012',
                            'bank_name': 'Bank of Africa',
                            'branch': 'Cotonou - Centre',
                            'currency': xof_currency,
                            'swift_code': 'BOABBJBJ',
                            'iban': 'BJ66234567890123456789012',
                            'bank_address': 'Boulevard St Michel, Cotonou, Bénin',
                            'is_active': True
                        }
                    ]
                },
                # Local supplier 3 - Electrical
                {
                    'code': 'ELECTRICBJ',
                    'legal_name': 'Électricité Bénin',
                    'vat_number': 'BEN890123456',
                    'address_street': 'Quartier St Michel',
                    'address_city': 'Cotonou',
                    'address_postal_code': '01 BP 6789',
                    'address_country': 'Bénin',
                    'currency': xof_currency,
                    'default_gl': supplier_gl_account,
                    'payment_terms': 15,
                    'credit_limit': 3500000,
                    'category': 'Électricité',
                    'industry': 'Construction',
                    'website': 'https://www.electricbj.bj',
                    'is_active': True,
                    'contacts': [
                        {
                            'is_primary': True,
                            'first_name': 'Paul',
                            'last_name': 'Koudjo',
                            'position': 'Directeur Technique',
                            'department': 'Technique',
                            'email': 'p.koudjo@electricbj.bj',
                            'phone': '+229 21 30 40 50',
                            'mobile': '+229 97 34 56 78',
                            'preferred_language': 'fr',
                            'preferred_contact_method': 'email',
                            'is_active': True
                        }
                    ],
                    'bank_accounts': [
                        {
                            'is_default': True,
                            'account_name': 'Électricité Bénin',
                            'account_number': 'BJ66345678901234567890123',
                            'bank_name': 'Société Générale Bénin',
                            'branch': 'Cotonou',
                            'currency': xof_currency,
                            'swift_code': 'SGEBBJBJ',
                            'iban': 'BJ66345678901234567890123',
                            'bank_address': 'Avenue Pape Jean-Paul II, Cotonou, Bénin',
                            'is_active': True
                        },
                        {
                            'is_default': False,
                            'account_name': 'Huawei Technologies Co., Ltd.',
                            'account_number': 'US456789012345',
                            'bank_name': 'HSBC',
                            'branch': 'Hong Kong',
                            'currency': usd_currency,
                            'swift_code': 'HSBCHKHH',
                            'routing_number': '456789012',
                            'bank_address': 'HSBC Main Building, 1 Queen\'s Road Central, Hong Kong',
                            'is_active': True
                        }
                    ]
                },
                # International supplier 1 - Europe
                {
                    'code': 'SCHNEIDER',
                    'legal_name': 'Schneider Electric France',
                    'vat_number': 'FR12345678901',
                    'address_street': '35 Rue Joseph Monier',
                    'address_city': 'Rueil-Malmaison',
                    'address_postal_code': '92500',
                    'address_country': 'France',
                    'currency': eur_currency,
                    'default_gl': supplier_gl_account,
                    'payment_terms': 45,
                    'credit_limit': 50000,
                    'category': 'Électricité',
                    'industry': 'Énergie',
                    'website': 'https://www.se.com/fr',
                    'is_active': True,
                    'contacts': [
                        {
                            'is_primary': True,
                            'first_name': 'Michel',
                            'last_name': 'Dupont',
                            'position': 'Responsable Export Afrique',
                            'department': 'Export',
                            'email': 'michel.dupont@schneider-electric.com',
                            'phone': '+33 1 41 29 70 00',
                            'mobile': '+33 6 12 34 56 78',
                            'preferred_language': 'fr',
                            'preferred_contact_method': 'email',
                            'is_active': True
                        }
                    ],
                    'bank_accounts': [
                        {
                            'is_default': True,
                            'account_name': 'Schneider Electric France',
                            'account_number': 'FR7630003019000005678901234',
                            'bank_name': 'Société Générale',
                            'branch': 'Paris - La Défense',
                            'currency': eur_currency,
                            'swift_code': 'SOGEFRPP',
                            'iban': 'FR7630003019000005678901234',
                            'bank_address': '29 Boulevard Haussmann, 75009 Paris, France',
                            'is_active': True
                        }
                    ]
                },
                # International supplier 2 - Asia
                {
                    'code': 'HUAWEI',
                    'legal_name': 'Huawei Technologies Co., Ltd.',
                    'vat_number': 'CN123456789',
                    'address_street': 'Bantian, Longgang District',
                    'address_city': 'Shenzhen',
                    'address_postal_code': '518129',
                    'address_country': 'Chine',
                    'currency': cny_currency,
                    'default_gl': supplier_gl_account,
                    'payment_terms': 30,
                    'credit_limit': 200000,
                    'category': 'Électronique',
                    'industry': 'Télécommunications',
                    'website': 'https://www.huawei.com',
                    'is_active': True,
                    'contacts': [
                        {
                            'is_primary': True,
                            'first_name': 'Li',
                            'last_name': 'Wei',
                            'position': 'West Africa Sales Director',
                            'department': 'International Sales',
                            'email': 'li.wei@huawei.com',
                            'phone': '+86 755 2878 0808',
                            'mobile': '+86 139 1234 5678',
                            'preferred_language': 'en',
                            'preferred_contact_method': 'email',
                            'is_active': True
                        },
                        {
                            'is_primary': False,
                            'first_name': 'Zhang',
                            'last_name': 'Min',
                            'position': 'Account Manager - Africa',
                            'department': 'International Sales',
                            'email': 'zhang.min@huawei.com',
                            'phone': '+86 755 2878 0809',
                            'mobile': '+86 139 9876 5432',
                            'preferred_language': 'en',
                            'preferred_contact_method': 'email',
                            'is_active': True
                        }
                    ],
                    'bank_accounts': [
                        {
                            'is_default': True,
                            'account_name': 'Huawei Technologies Co., Ltd.',
                            'account_number': '621234567890123456',
                            'bank_name': 'Bank of China',
                            'branch': 'Shenzhen',
                            'currency': cny_currency,
                            'swift_code': 'BKCHCNBJ',
                            'routing_number': '123456789',
                            'bank_address': '5047 Shennan East Road, Shenzhen, China',
                            'is_active': True
                        },
                        {
                            'is_default': False,
                            'account_name': 'Huawei Technologies Co., Ltd.',
                            'account_number': 'US456789012345',
                            'bank_name': 'HSBC',
                            'branch': 'Hong Kong',
                            'currency': usd_currency,
                            'swift_code': 'HSBCHKHH',
                            'routing_number': '456789012',
                            'bank_address': 'HSBC Main Building, 1 Queen\'s Road Central, Hong Kong',
                            'is_active': True
                        }
                    ]
                }
            ]
            
            # Process each supplier
            for supplier_data in suppliers_data:
                # Extract contacts and bank accounts before creating supplier
                contacts_data = supplier_data.pop('contacts', [])
                bank_accounts_data = supplier_data.pop('bank_accounts', [])
                
                # Create or update the supplier
                supplier, created = Supplier.objects.update_or_create(
                    code=supplier_data['code'],
                    defaults=supplier_data
                )
                
                if created:
                    self.stdout.write(self.style.SUCCESS(f"Created supplier: {supplier.code} - {supplier.legal_name}"))
                else:
                    self.stdout.write(self.style.WARNING(f"Updated supplier: {supplier.code} - {supplier.legal_name}"))
                
                # Create contacts for this supplier
                for contact_data in contacts_data:
                    contact_data['supplier'] = supplier
                    contact = SupplierContact.objects.create(**contact_data)
                    self.stdout.write(self.style.SUCCESS(
                        f"Created contact for {supplier.code}: {contact.first_name} {contact.last_name}"))
                
                # Create bank accounts for this supplier
                for bank_data in bank_accounts_data:
                    bank_data['supplier'] = supplier
                    bank = SupplierBankAccount.objects.create(**bank_data)
                    self.stdout.write(self.style.SUCCESS(
                        f"Created bank account for {supplier.code}: {bank.account_name}"))
                
                # Set default bank account and contact
                default_bank = SupplierBankAccount.objects.filter(is_default=True, supplier=supplier).first()
                default_contact = SupplierContact.objects.filter(is_primary=True, supplier=supplier).first()
                
                if default_bank:
                    supplier.default_bank_account_id = str(default_bank.id)
                if default_contact:
                    supplier.default_contact_id = str(default_contact.id)
                if default_bank or default_contact:
                    supplier.save()
            
            self.stdout.write(self.style.SUCCESS(f"Created 5 suppliers, each with at least one contact and bank account"))
    
    def seed_articles(self):
        """Seed articles (products and services) for Jet Contractors in French"""
        self.stdout.write('Seeding articles...')
        
        try:
            # Get required currencies and accounts
            xof_currency = Currency.objects.get(code='XOF')
            
            # Get GL accounts
            expense_gl = GLAccount.objects.get(code='601')  # Achats de marchandises
            materials_gl = GLAccount.objects.get(code='602')  # Achats de matières premières
            services_gl = GLAccount.objects.get(code='604')  # Achats d'études et prestations
            equipment_gl = GLAccount.objects.get(code='605')  # Achats de matériel et équipements
            
            # Get VAT rates
            standard_vat = VATRate.objects.get(code='VAT-18')  # Taux standard
            reduced_vat = VATRate.objects.get(code='VAT-5')  # Taux réduit
            zero_vat = VATRate.objects.get(code='VAT-0')  # Exonéré
            
        except (Currency.DoesNotExist, GLAccount.DoesNotExist, VATRate.DoesNotExist) as e:
            self.stdout.write(self.style.ERROR(f'Required data not found: {str(e)}'))
            self.stdout.write(self.style.ERROR('Please run seed_currencies, seed_gl_accounts, and seed_vat_rates first.'))
            return
            
        articles = [
            # Matériaux de construction
            {
                'code': 'CIM-50KG',
                'name': 'Ciment Portland 50kg',
                'description': 'Sac de ciment Portland standard 50kg pour travaux généraux',
                'type': 'product',
                'default_gl': materials_gl,
                'default_vat': standard_vat,
                'purchase_price': 5500,
                'currency': xof_currency,
                'unit_of_measure': 'sac'
            },
            {
                'code': 'FER-8MM',
                'name': 'Fer à béton 8mm',
                'description': 'Barre de fer à béton haute résistance 8mm x 12m',
                'type': 'product',
                'default_gl': materials_gl,
                'default_vat': standard_vat,
                'purchase_price': 3200,
                'currency': xof_currency,
                'unit_of_measure': 'barre'
            },
            {
                'code': 'FER-10MM',
                'name': 'Fer à béton 10mm',
                'description': 'Barre de fer à béton haute résistance 10mm x 12m',
                'type': 'product',
                'default_gl': materials_gl,
                'default_vat': standard_vat,
                'purchase_price': 4500,
                'currency': xof_currency,
                'unit_of_measure': 'barre'
            },
            {
                'code': 'FER-12MM',
                'name': 'Fer à béton 12mm',
                'description': 'Barre de fer à béton haute résistance 12mm x 12m',
                'type': 'product',
                'default_gl': materials_gl,
                'default_vat': standard_vat,
                'purchase_price': 6000,
                'currency': xof_currency,
                'unit_of_measure': 'barre'
            },
            {
                'code': 'GRAV-M3',
                'name': 'Graviers concassés',
                'description': 'Graviers concassés pour béton, calibre 5/15',
                'type': 'product',
                'default_gl': materials_gl,
                'default_vat': standard_vat,
                'purchase_price': 25000,
                'currency': xof_currency,
                'unit_of_measure': 'm³'
            },
            {
                'code': 'SABL-M3',
                'name': 'Sable de rivière',
                'description': 'Sable fin de rivière lavé pour construction',
                'type': 'product',
                'default_gl': materials_gl,
                'default_vat': standard_vat,
                'purchase_price': 18000,
                'currency': xof_currency,
                'unit_of_measure': 'm³'
            },
            {
                'code': 'BOIS-CHARP',
                'name': 'Bois de charpente',
                'description': 'Bois traité pour charpente et travaux de construction',
                'type': 'product',
                'default_gl': materials_gl,
                'default_vat': standard_vat,
                'purchase_price': 120000,
                'currency': xof_currency,
                'unit_of_measure': 'm³'
            },
            {
                'code': 'PAR-BRIK',
                'name': 'Parpaings 15x20x40',
                'description': 'Bloc de parpaing standard 15x20x40cm pour murs porteurs',
                'type': 'product',
                'default_gl': materials_gl,
                'default_vat': standard_vat,
                'purchase_price': 350,
                'currency': xof_currency,
                'unit_of_measure': 'unité'
            },
            
            # Finitions et revêtements
            {
                'code': 'CARR-30X30',
                'name': 'Carrelage grès cérame 30x30',
                'description': 'Carrelage en grès cérame pour sol, format 30x30cm',
                'type': 'product',
                'default_gl': materials_gl,
                'default_vat': standard_vat,
                'purchase_price': 6500,
                'currency': xof_currency,
                'unit_of_measure': 'm²'
            },
            {
                'code': 'PEINT-INT',
                'name': 'Peinture intérieure',
                'description': 'Peinture acrylique blanche pour murs intérieurs, pot de 20L',
                'type': 'product',
                'default_gl': materials_gl,
                'default_vat': standard_vat,
                'purchase_price': 25000,
                'currency': xof_currency,
                'unit_of_measure': 'pot'
            },
            {
                'code': 'PEINT-EXT',
                'name': 'Peinture extérieure',
                'description': 'Peinture acrylique pour façades extérieures, pot de 20L',
                'type': 'product',
                'default_gl': materials_gl,
                'default_vat': standard_vat,
                'purchase_price': 35000,
                'currency': xof_currency,
                'unit_of_measure': 'pot'
            },
            
            # Installations et équipements
            {
                'code': 'CLIM-12000',
                'name': 'Climatiseur 12000 BTU',
                'description': 'Climatiseur split inverter économique 12000 BTU',
                'type': 'product',
                'default_gl': equipment_gl,
                'default_vat': standard_vat,
                'purchase_price': 250000,
                'currency': xof_currency,
                'unit_of_measure': 'unité'
            },
            {
                'code': 'SOLAIRE-KIT',
                'name': 'Kit solaire 2kW',
                'description': 'Kit complet installation solaire 2kW avec panneaux et onduleur',
                'type': 'product',
                'default_gl': equipment_gl,
                'default_vat': reduced_vat,
                'purchase_price': 1500000,
                'currency': xof_currency,
                'unit_of_measure': 'kit'
            },
            
            # Services
            {
                'code': 'SERV-ARCHI',
                'name': 'Services d\'architecte',
                'description': 'Prestation de conception architecturale et plans',
                'type': 'service',
                'default_gl': services_gl,
                'default_vat': standard_vat,
                'purchase_price': 500000,
                'currency': xof_currency,
                'unit_of_measure': 'forfait'
            },
            {
                'code': 'SERV-TOPO',
                'name': 'Relevé topographique',
                'description': 'Service de relevé et bornage de terrain',
                'type': 'service',
                'default_gl': services_gl,
                'default_vat': standard_vat,
                'purchase_price': 150000,
                'currency': xof_currency,
                'unit_of_measure': 'hectare'
            },
            {
                'code': 'SERV-TERR',
                'name': 'Terrassement',
                'description': 'Service de terrassement et préparation du terrain',
                'type': 'service',
                'default_gl': services_gl,
                'default_vat': standard_vat,
                'purchase_price': 5000,
                'currency': xof_currency,
                'unit_of_measure': 'm²'
            },
            {
                'code': 'MAIN-OEUVRE',
                'name': 'Main d\'œuvre non qualifiée',
                'description': 'Personnel journalier pour travaux généraux',
                'type': 'service',
                'default_gl': services_gl,
                'default_vat': zero_vat,
                'purchase_price': 4000,
                'currency': xof_currency,
                'unit_of_measure': 'jour'
            },
            {
                'code': 'MAINT-ELEC',
                'name': 'Maintenance électrique',
                'description': 'Service de maintenance des installations électriques',
                'type': 'service',
                'default_gl': services_gl,
                'default_vat': standard_vat,
                'purchase_price': 75000,
                'currency': xof_currency,
                'unit_of_measure': 'visite'
            },
            {
                'code': 'PLOMB-SERV',
                'name': 'Services plomberie',
                'description': 'Installation et réparation de plomberie',
                'type': 'service',
                'default_gl': services_gl,
                'default_vat': standard_vat,
                'purchase_price': 65000,
                'currency': xof_currency,
                'unit_of_measure': 'jour'
            }
        ]
        
        for article_data in articles:
            article, created = Article.objects.update_or_create(
                code=article_data['code'],
                defaults=article_data
            )
            
            if created:
                self.stdout.write(self.style.SUCCESS(f"Created article: {article.code} - {article.name}"))
            else:
                self.stdout.write(self.style.WARNING(f"Updated article: {article.code} - {article.name}")) 