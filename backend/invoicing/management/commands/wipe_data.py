from django.core.management.base import BaseCommand
from django.db import transaction
from django.contrib.auth import get_user_model
from django.contrib.contenttypes.models import ContentType

from invoicing.models import (
    Invoice, InvoiceLine, 
    Advance,
    PaymentBatch, PaymentLine,
    StatusHistory,
    Article,
    Supplier, SupplierContact, SupplierBankAccount,
    Company, CompanyContact, CompanyBankAccount,
    Currency, GLAccount, VATRate
)

User = get_user_model()

class Command(BaseCommand):
    help = 'Wipes all data from the database to start fresh'

    def add_arguments(self, parser):
        parser.add_argument(
            '--all',
            action='store_true',
            help='Wipe all data including reference data like currencies, GL accounts, etc.',
        )
        parser.add_argument(
            '--keep-users',
            action='store_true',
            help='Keep user accounts while wiping other data',
        )
        parser.add_argument(
            '--skip-confirm',
            action='store_true',
            help='Skip confirmation prompt (use with caution!)',
        )

    def handle(self, *args, **kwargs):
        wipe_all = kwargs.get('all', False)
        keep_users = kwargs.get('keep_users', False)
        skip_confirm = kwargs.get('skip_confirm', False)

        self.stdout.write(self.style.WARNING('WIPING DATABASE DATA...'))
        self.stdout.write(self.style.WARNING('This will delete all transactional data.'))
        
        if wipe_all:
            self.stdout.write(self.style.WARNING('ALL data will be wiped, including reference data!'))
        
        if not keep_users:
            self.stdout.write(self.style.WARNING('User accounts will also be deleted!'))
        
        # Confirm with user unless skip-confirm is set
        if not skip_confirm:
            confirm = input('Are you sure you want to continue? (yes/no): ')
            if confirm.lower() not in ('yes', 'y'):
                self.stdout.write(self.style.SUCCESS('Operation cancelled.'))
                return
        else:
            self.stdout.write(self.style.WARNING('Skipping confirmation due to --skip-confirm flag.'))

        try:
            with transaction.atomic():
                # Always delete transactional data
                self.wipe_transactional_data()
                
                # Conditionally delete reference data
                if wipe_all:
                    self.wipe_reference_data()
                
                # Conditionally delete users
                if not keep_users:
                    self.wipe_users()
                
            self.stdout.write(self.style.SUCCESS('Database wiped successfully.'))
            
        except Exception as e:
            self.stdout.write(self.style.ERROR(f'Error wiping database: {str(e)}'))
    
    def wipe_transactional_data(self):
        """Delete all transactional data (invoices, payments, advances, etc.)"""
        self.stdout.write('Wiping transactional data...')
        
        # Delete in proper order to avoid foreign key constraints
        count = StatusHistory.objects.all().delete()[0]
        self.stdout.write(f'  Deleted {count} status history records')
        
        count = PaymentLine.objects.all().delete()[0]
        self.stdout.write(f'  Deleted {count} payment lines')
        
        count = PaymentBatch.objects.all().delete()[0]
        self.stdout.write(f'  Deleted {count} payment batches')
        
        count = InvoiceLine.objects.all().delete()[0]
        self.stdout.write(f'  Deleted {count} invoice lines')
        
        count = Invoice.objects.all().delete()[0]
        self.stdout.write(f'  Deleted {count} invoices')
        
        count = Advance.objects.all().delete()[0]
        self.stdout.write(f'  Deleted {count} advances')
    
    def wipe_reference_data(self):
        """Delete all reference data (currencies, GL accounts, suppliers, etc.)"""
        self.stdout.write('Wiping reference data...')
        
        # Delete company and supplier related data
        count = CompanyContact.objects.all().delete()[0]
        self.stdout.write(f'  Deleted {count} company contacts')
        
        count = CompanyBankAccount.objects.all().delete()[0]
        self.stdout.write(f'  Deleted {count} company bank accounts')
        
        count = SupplierContact.objects.all().delete()[0]
        self.stdout.write(f'  Deleted {count} supplier contacts')
        
        count = SupplierBankAccount.objects.all().delete()[0]
        self.stdout.write(f'  Deleted {count} supplier bank accounts')
        
        count = Supplier.objects.all().delete()[0]
        self.stdout.write(f'  Deleted {count} suppliers')
        
        count = Company.objects.all().delete()[0]
        self.stdout.write(f'  Deleted {count} companies')
        
        # Delete articles and reference data
        count = Article.objects.all().delete()[0]
        self.stdout.write(f'  Deleted {count} articles')
        
        count = VATRate.objects.all().delete()[0]
        self.stdout.write(f'  Deleted {count} VAT rates')
        
        count = GLAccount.objects.all().delete()[0]
        self.stdout.write(f'  Deleted {count} GL accounts')
        
        count = Currency.objects.all().delete()[0]
        self.stdout.write(f'  Deleted {count} currencies')
        
        # Delete any orphaned content types
        ContentType.objects.all().filter(app_label='invoicing').delete()
    
    def wipe_users(self):
        """Delete all user accounts"""
        self.stdout.write('Wiping user accounts...')
        
        # Keep the superuser if one exists
        superuser = User.objects.filter(is_superuser=True).first()
        
        # Delete all other users
        count = User.objects.exclude(pk=superuser.pk if superuser else 0).delete()[0]
        self.stdout.write(f'  Deleted {count} user accounts')
        
        # Reset superuser password if needed
        if superuser:
            self.stdout.write(f'  Kept superuser: {superuser.email}') 