import random
import uuid
from datetime import datetime, timedelta
from decimal import Decimal
from django.core.management.base import BaseCommand
from django.contrib.auth import get_user_model
from django.db import transaction

from users.accounts import admin_user_or_fail
from django.utils import timezone
from django.contrib.contenttypes.models import ContentType

from invoicing.models import (
    Currency, GLAccount, VATRate, 
    Company, CompanyBankAccount,
    Supplier, SupplierBankAccount,
    Article, Invoice, InvoiceLine,
    Advance, PaymentBatch, PaymentLine,
    StatusHistory
)

User = get_user_model()

class Command(BaseCommand):
    help = 'Seeds the database with invoices, payments, and advances for testing the dashboard'

    def handle(self, *args, **kwargs):
        self.stdout.write('Seeding invoices, payments, and advances...')
        
        # Load users of different roles for created_by fields
        try:
            self.admin_user = admin_user_or_fail()
            self.accountants = list(User.objects.filter(email__startswith='accountant'))
            self.managers = list(User.objects.filter(email__startswith='manager'))
            self.treasury_users = list(User.objects.filter(email__startswith='treasury'))
            
            if not self.accountants or not self.managers:
                self.stdout.write(self.style.WARNING('Accountant or manager users not found. Using admin user for all.'))
                self.accountants = [self.admin_user]
                self.managers = [self.admin_user]
            
            if not self.treasury_users:
                self.stdout.write(self.style.WARNING('Treasury users not found. Using admin user for treasury actions.'))
                self.treasury_users = [self.admin_user]
                
        except User.DoesNotExist:
            self.stdout.write(self.style.ERROR('Admin user not found. Please run seed_users command first.'))
            return
        
        # Load necessary data from database
        self.load_dependencies()
        
        if not self.currencies or not self.suppliers or not self.articles:
            self.stdout.write(self.style.ERROR('Required data (currencies, suppliers, articles) not found. Please run seed_data command first.'))
            return
        
        # Validate that suppliers have bank accounts
        self.ensure_supplier_bank_accounts()
        
        # Select only 5 suppliers for focused data generation
        self.selected_suppliers = self.select_suppliers_with_bank_accounts(5)
        if len(self.selected_suppliers) < 5:
            self.stdout.write(self.style.ERROR(f'Not enough suppliers with bank accounts found. Only {len(self.selected_suppliers)} suppliers will be used.'))
        
        # Seed data with transaction to ensure all or nothing
        with transaction.atomic():
            # Create invoices with different statuses
            self.seed_invoices()
            
            # Create advances
            self.seed_advances()
            
            # Create payment batches
            self.seed_payments()
            
        self.stdout.write(self.style.SUCCESS('Seed data created successfully!'))
        
    def load_dependencies(self):
        """Load existing data needed for relationships"""
        self.stdout.write('Loading dependencies...')
        
        # Load currencies
        self.currencies = list(Currency.objects.filter(active=True))
        self.stdout.write(f'  Loaded {len(self.currencies)} currencies')
        
        # Load suppliers
        self.suppliers = list(Supplier.objects.filter(is_active=True))
        self.stdout.write(f'  Loaded {len(self.suppliers)} suppliers')
        
        # Load GL accounts
        self.gl_accounts = list(GLAccount.objects.filter(is_active=True, allow_posting=True))
        self.stdout.write(f'  Loaded {len(self.gl_accounts)} GL accounts')
        
        # Load VAT rates
        self.vat_rates = list(VATRate.objects.filter(is_active=True))
        self.stdout.write(f'  Loaded {len(self.vat_rates)} VAT rates')
        
        # Load articles
        self.articles = list(Article.objects.filter(is_active=True))
        self.stdout.write(f'  Loaded {len(self.articles)} articles')
        
        # Load company bank accounts for payment batches
        self.company_bank_accounts = list(CompanyBankAccount.objects.filter(is_active=True))
        self.stdout.write(f'  Loaded {len(self.company_bank_accounts)} company bank accounts')
    
    def ensure_supplier_bank_accounts(self):
        """Ensure each supplier has at least one bank account"""
        suppliers_without_bank_accounts = []
        
        for supplier in self.suppliers:
            # Check if supplier has a bank account
            bank_accounts = SupplierBankAccount.objects.filter(supplier=supplier, is_active=True)
            if not bank_accounts.exists():
                suppliers_without_bank_accounts.append(supplier)
        
        # Log the number of suppliers without bank accounts
        if suppliers_without_bank_accounts:
            self.stdout.write(self.style.WARNING(f'{len(suppliers_without_bank_accounts)} suppliers do not have bank accounts.'))
    
    def select_suppliers_with_bank_accounts(self, count=5):
        """Select suppliers that have at least one bank account"""
        # Get suppliers that have at least one bank account
        suppliers_with_accounts = []
        
        for supplier in self.suppliers:
            # Check if supplier has a bank account
            bank_accounts = SupplierBankAccount.objects.filter(supplier=supplier, is_active=True)
            if bank_accounts.exists():
                suppliers_with_accounts.append(supplier)
        
        # If we don't have enough suppliers with bank accounts, add some without accounts
        if len(suppliers_with_accounts) < count:
            remaining_suppliers = [s for s in self.suppliers if s not in suppliers_with_accounts]
            # Create bank accounts for these suppliers if needed
            for supplier in remaining_suppliers[:count - len(suppliers_with_accounts)]:
                # Create a bank account for this supplier
                bank = SupplierBankAccount.objects.create(
                    supplier=supplier,
                    bank_name=f"Bank for {supplier.legal_name}",
                    account_number=f"ACC{random.randint(10000000, 99999999)}",
                    account_name=supplier.legal_name,
                    currency=random.choice(self.currencies),
                    iban=f"IBAN{random.randint(10000000, 99999999)}",
                    swift_code=f"SWIFT{random.randint(1000, 9999)}",
                    is_active=True,
                    is_default=True
                )
                self.stdout.write(f"Created bank account for supplier {supplier.legal_name}")
                suppliers_with_accounts.append(supplier)
        
        # Select up to 'count' suppliers (or all if we have less than count)
        return suppliers_with_accounts[:count]

    def generate_random_date(self, start_date=None, end_date=None):
        """Generate a random date within the specified range"""
        if not start_date:
            start_date = datetime(2023, 1, 1).date()
        if not end_date:
            end_date = datetime.now().date()
            
        days_between = (end_date - start_date).days
        random_days = random.randint(0, days_between)
        return start_date + timedelta(days=random_days)
    
    def seed_invoices(self):
        """Create invoices with different statuses and dates"""
        self.stdout.write('Creating invoices...')
        
        # Define possible statuses and their distribution per supplier
        # For 10 invoices per supplier:
        # - 2 draft
        # - 2 validated
        # - 2 approved
        # - 1 liability_posted
        # - 1 paid_partial (with actual remaining amount > 0)
        # - 2 paid_full
        status_distribution = {
            'draft': 2,
            'validated': 2,
            'approved': 2,
            'liability_posted': 1, 
            'paid_partial': 1,
            'paid_full': 2
        }
        
        # Create a list to store all created invoices
        self.invoices = []
        
        # Create 10 invoices per supplier
        invoice_count = 0
        for supplier in self.selected_suppliers:
            invoice_date_base = timezone.now().date() - timedelta(days=60)  # Base date for invoices
            # For consistency, create a fixed pattern of statuses for each supplier
            for status, count in status_distribution.items():
                for i in range(count):
                    invoice_count += 1
                    
                    # Generate invoice date with some logical progression
                    # Older invoices are more likely to be in later stages of the workflow
                    if status in ('draft', 'validated'):
                        # More recent for early stages
                        days_ago = random.randint(1, 20)
                    elif status in ('approved', 'liability_posted'):
                        # Moderate age for middle stages
                        days_ago = random.randint(21, 40)
                    else:
                        # Older for final stages
                        days_ago = random.randint(41, 60)
                    
                    invoice_date = invoice_date_base - timedelta(days=days_ago)
                    
                    # Random currency with XOF being more common
                    currency = random.choices(
                        self.currencies,
                        weights=[3 if c.code == 'XOF' else 1 for c in self.currencies]
                    )[0]
                    
                    # Random FX rate
                    fx_rate = Decimal('1.0') if currency.code == 'XOF' else Decimal(str(round(random.uniform(500, 650), 6)))
                    
                    # Create 1-5 invoice lines
                    lines_count = random.randint(1, 5)
                    
                    # Prepare invoice object
                    invoice = Invoice(
                        id=uuid.uuid4(),
                        supplier=supplier,
                        code_tiers=supplier.code,
                        currency=currency,
                        fx_rate=fx_rate,
                        invoice_date=invoice_date,
                        invoice_number=f"INV-{invoice_date.year}-{100 + invoice_count}",
                        status='draft',  # Start as draft, will transition
                        created_by=random.choice(self.accountants),
                        document_type='invoice',
                        from_advance=False
                    )
                    
                    # Create invoice lines first to calculate total
                    lines = []
                    line_total_ht = Decimal('0')
                    vat_total = Decimal('0')
                    
                    for j in range(1, lines_count + 1):
                        article = random.choice(self.articles)
                        qty = Decimal(str(round(random.uniform(1, 10), 3)))
                        unit_price = Decimal(str(round(random.uniform(100000, 1000000), 2)))
                        vat_rate = random.choice(self.vat_rates)
                        amount_ht = qty * unit_price
                        
                        line = InvoiceLine(
                            invoice=invoice,
                            line_no=j,
                            article=article,
                            code_art=article.code,
                            gl_account=article.default_gl,
                            qty=qty,
                            unit_price=unit_price,
                            vat_rate=vat_rate,
                            tva=vat_rate.rate,
                            amount_ht=amount_ht
                        )
                        
                        lines.append(line)
                        line_total_ht += amount_ht
                        vat_total += amount_ht * (vat_rate.rate / Decimal('100'))
                    
                    # Update invoice with calculated totals
                    invoice.total_ht = line_total_ht
                    invoice.total_ttc = line_total_ht + vat_total
                    invoice.remaining_amount = invoice.total_ttc
                    
                    # Save invoice
                    invoice.save()
                    self.invoices.append(invoice)
                    
                    # Save invoice lines
                    for line in lines:
                        line.save()
                    
                    # Transition the invoice through statuses
                    self.transition_invoice_status(invoice, status)
                    
                    # Update remaining amount for partially paid invoices
                    if status == 'paid_partial':
                        # Ensure there's a logical remaining amount (30-70% of the total)
                        invoice.remaining_amount = invoice.total_ttc * Decimal(str(round(random.uniform(0.3, 0.7), 2)))
                        invoice.save()
                    elif status == 'paid_full':
                        invoice.remaining_amount = Decimal('0')
                        invoice.save()
                    
                    self.stdout.write(f"  Created invoice {invoice.invoice_number} - {status} - {currency.code} {invoice.total_ttc}")
            
        self.stdout.write(self.style.SUCCESS(f'Created {len(self.invoices)} invoices'))
    
    def transition_invoice_status(self, invoice, target_status):
        """Transition an invoice through the necessary states to reach the target status"""
        status_chain = {
            'draft': [],
            'validated': ['validate'],
            'approved': ['validate', 'approve'],
            'liability_posted': ['validate', 'approve', 'post_liability'],
            'paid_partial': ['validate', 'approve', 'post_liability', 'mark_paid_partial'],
            'paid_full': ['validate', 'approve', 'post_liability', 'mark_paid_full'],
            'payment_posted': ['validate', 'approve', 'post_liability', 'mark_paid_full', 'post_payment']
        }
        
        # Get the list of transitions needed to reach the target status
        transitions = status_chain.get(target_status, [])
        
        # Execute each transition and create status history
        prev_status = 'draft'
        for transition_name in transitions:
            # Determine the appropriate user for this transition
            if transition_name == 'validate':
                user = random.choice(self.accountants)
            elif transition_name == 'approve':
                user = random.choice(self.managers)
            elif transition_name in ('mark_paid_partial', 'mark_paid_full'):
                user = random.choice(self.treasury_users)
            else:
                user = random.choice(self.accountants)
            
            # Call the transition method
            transition_method = getattr(invoice, transition_name)
            transition_method(user)
            
            # Save the invoice after each transition
            invoice.save()
            
            # Create status history record
            content_type = ContentType.objects.get_for_model(invoice)
            StatusHistory.objects.create(
                content_type=content_type,
                object_id=invoice.id,
                from_status=prev_status,
                to_status=invoice.status,
                changed_by=user,
                changed_at=timezone.now() - timedelta(days=random.randint(0, 10))  # More realistic timeline
            )
            
            prev_status = invoice.status
    
    def seed_advances(self):
        """Create advance payments with different statuses and dates"""
        self.stdout.write('Creating advances...')
        
        # Define statuses distribution per supplier (2 advances per supplier)
        # - 1 posted (available to be applied)
        # - 1 applied (partially used)
        status_distribution = {
            'posted': 1,
            'applied': 1
        }
        
        # Create a list to store all created advances
        self.advances = []
        
        # Create advances per supplier
        advance_count = 0
        for supplier in self.selected_suppliers:
            advance_date_base = timezone.now().date() - timedelta(days=90)  # Base date for advances
            
            for status, count in status_distribution.items():
                for i in range(count):
                    advance_count += 1
                    
                    # Generate payment date
                    # Earlier dates for advances that have been applied
                    if status == 'applied':
                        days_ago = random.randint(45, 90)
                    else:
                        days_ago = random.randint(15, 44)
                    
                    payment_date = advance_date_base - timedelta(days=days_ago)
                    
                    # Use supplier's preferred currency if possible
                    supplier_bank_accounts = SupplierBankAccount.objects.filter(
                        supplier=supplier,
                        is_active=True
                    )
                    
                    if supplier_bank_accounts.exists() and supplier_bank_accounts.first().currency:
                        currency = supplier_bank_accounts.first().currency
                    else:
                        # Random currency with XOF being more common
                        currency = random.choices(
                            self.currencies,
                            weights=[3 if c.code == 'XOF' else 1 for c in self.currencies]
                        )[0]
                    
                    # Random FX rate
                    fx_rate = Decimal('1.0') if currency.code == 'XOF' else Decimal(str(round(random.uniform(500, 650), 6)))
                    
                    # Random amount
                    amount = Decimal(str(round(random.uniform(1000000, 3000000), 2)))
                    
                    # Create advance object
                    advance = Advance(
                        id=uuid.uuid4(),
                        supplier=supplier,
                        code_tiers=supplier.code,
                        currency=currency,
                        fx_rate=fx_rate,
                        amount=amount,
                        remaining_amount=amount,  # Start with full amount
                        reference=f"ADV-{payment_date.year}-{100 + advance_count}",
                        payment_date=payment_date,
                        status='draft',  # Start as draft, will transition
                        created_by=random.choice(self.accountants),
                        notes=f"Advance payment for {supplier.legal_name}"
                    )
                    
                    # Save advance
                    advance.save()
                    self.advances.append(advance)
                    
                    # Transition the advance through statuses
                    self.transition_advance_status(advance, status)
                    
                    # Update remaining amount for applied advances
                    if status == 'applied':
                        # Partially applied (30-80% remaining)
                        advance.remaining_amount = advance.amount * Decimal(str(round(random.uniform(0.3, 0.8), 2)))
                        advance.save()
                    
                    self.stdout.write(f"  Created advance {advance.reference} - {status} - {currency.code} {advance.amount}")
            
        self.stdout.write(self.style.SUCCESS(f'Created {len(self.advances)} advances'))
    
    def transition_advance_status(self, advance, target_status):
        """Transition an advance through the necessary states to reach the target status"""
        status_chain = {
            'draft': [],
            'validated': ['validate'],
            'approved': ['validate', 'approve'],
            'posted': ['validate', 'approve', 'post'],
            'applied': ['validate', 'approve', 'post', 'apply'],
            'cleared': ['validate', 'approve', 'post', 'mark_cleared']
        }
        
        # Get the list of transitions needed to reach the target status
        transitions = status_chain.get(target_status, [])
        
        # Execute each transition and create status history
        prev_status = 'draft'
        for transition_name in transitions:
            # Determine the appropriate user for this transition
            if transition_name == 'validate':
                user = random.choice(self.accountants)
            elif transition_name == 'approve':
                user = random.choice(self.managers)
            elif transition_name in ('apply', 'mark_cleared'):
                user = random.choice(self.treasury_users)
            else:
                user = random.choice(self.accountants)
            
            # Call the transition method
            transition_method = getattr(advance, transition_name)
            transition_method(user)
            
            # Save the advance after each transition
            advance.save()
            
            # Create status history record with realistic timeline
            content_type = ContentType.objects.get_for_model(advance)
            StatusHistory.objects.create(
                content_type=content_type,
                object_id=advance.id,
                from_status=prev_status,
                to_status=advance.status,
                changed_by=user,
                changed_at=timezone.now() - timedelta(days=random.randint(0, 10))
            )
            
            prev_status = advance.status
    
    def seed_payments(self):
        """Create payment batches for the invoices"""
        self.stdout.write('Creating payment batches...')
        
        # Define status distribution for payment batches
        # For each supplier, create:
        # - 1 pending batch
        # - 1 validated batch
        # - 1 paid batch
        status_distribution = {
            'pending': 1,
            'validated': 1,
            'paid': 1
        }
        
        # Create a list to store all created payment batches
        self.payment_batches = []
        
        # Get invoices that are past 'liability_posted' status
        payable_invoices = [
            inv for inv in self.invoices 
            if inv.status in ('liability_posted', 'paid_partial', 'paid_full')
            and inv.remaining_amount > 0  # Only include invoices with remaining amount
        ]
        
        # Process payments per supplier
        batch_count = 0
        for supplier in self.selected_suppliers:
            payment_date_base = timezone.now().date() - timedelta(days=30)
            
            # Get supplier's invoices that can be paid
            supplier_invoices = [
                inv for inv in payable_invoices 
                if inv.supplier == supplier
            ]
            
            if not supplier_invoices:
                self.stdout.write(f"No payable invoices found for supplier {supplier.legal_name}")
                continue
            
            # Get supplier bank account
            supplier_bank_accounts = list(SupplierBankAccount.objects.filter(
                supplier=supplier,
                is_active=True
            ))
            
            if not supplier_bank_accounts:
                self.stdout.write(f"No bank accounts found for supplier {supplier.legal_name}")
                continue
                
            supplier_bank_account = supplier_bank_accounts[0]
            
            # Get company bank account
            company_bank_account = random.choice(self.company_bank_accounts) if self.company_bank_accounts else None
            
            # Create payment batches for each status
            for status, count in status_distribution.items():
                # Skip if not enough invoices
                if len(supplier_invoices) < 1:
                    continue
                    
                for i in range(count):
                    batch_count += 1
                    
                    # Generate payment date
                    if status == 'pending':
                        days_ago = random.randint(1, 5)
                    elif status == 'validated':
                        days_ago = random.randint(6, 15)
                    else:
                        days_ago = random.randint(16, 30)
                    
                    payment_date = payment_date_base - timedelta(days=days_ago)
                    
                    # Decide if this is a single payment or batch
                    is_batch = len(supplier_invoices) > 1
                    
                    # Get 1-3 invoices for this batch
                    batch_size = min(len(supplier_invoices), random.randint(1, 3))
                    batch_invoices = random.sample(supplier_invoices, batch_size)
                    
                    # Remove selected invoices from the pool to avoid duplicates
                    for inv in batch_invoices:
                        supplier_invoices.remove(inv)
                    
                    # Use the currency of the first invoice
                    currency = batch_invoices[0].currency
                    fx_rate = batch_invoices[0].fx_rate
                    
                    # Calculate total amount
                    total_amount = sum(inv.remaining_amount for inv in batch_invoices)
                    
                    # Create payment batch
                    payment_batch = PaymentBatch(
                        id=uuid.uuid4(),
                        batch_number=f"PMT-{payment_date.year}-{100 + batch_count}",
                        supplier=supplier,
                        code_tiers=supplier.code,
                        currency=currency,
                        fx_rate=fx_rate,
                        total_amount=total_amount,
                        company_bank_account=company_bank_account,
                        supplier_bank_account=supplier_bank_account,
                        payment_date=payment_date,
                        status='pending',  # Start as pending, will transition
                        type='batch' if is_batch else 'single',
                        invoice_count=len(batch_invoices),
                        created_by=random.choice(self.treasury_users)
                    )
                    
                    # Save payment batch
                    payment_batch.save()
                    self.payment_batches.append(payment_batch)
                    
                    # Create payment lines
                    for invoice in batch_invoices:
                        # Create payment line
                        amount_applied = invoice.remaining_amount
                        
                        payment_line = PaymentLine(
                            batch=payment_batch,
                            invoice=invoice,
                            amount_applied=amount_applied,
                            inv_fx_rate=invoice.fx_rate
                        )
                        
                        # If this is a paid batch, possibly use an advance
                        if status == 'paid' and random.random() < 0.5:  # 50% chance to use advance
                            applicable_advances = [
                                adv for adv in self.advances 
                                if adv.supplier == supplier 
                                and adv.status in ('posted', 'applied')
                                and adv.remaining_amount > 0
                                and adv.currency == currency
                            ]
                            
                            if applicable_advances:
                                advance = random.choice(applicable_advances)
                                # Only use the advance if it has enough remaining amount
                                if advance.remaining_amount >= amount_applied:
                                    payment_line.advance = advance
                                    # Update advance remaining amount
                                    advance.remaining_amount -= amount_applied
                                    advance.save()
                        
                        # Save payment line
                        payment_line.save()
                    
                    # Transition the payment batch through statuses
                    self.transition_payment_status(payment_batch, status)
                    
                    self.stdout.write(f"  Created payment {payment_batch.batch_number} - {status} - {currency.code} {payment_batch.total_amount}")
            
        self.stdout.write(self.style.SUCCESS(f'Created {len(self.payment_batches)} payment batches'))
    
    def transition_payment_status(self, payment_batch, target_status):
        """Transition a payment batch through the necessary states to reach the target status"""
        status_chain = {
            'pending': [],
            'validated': ['validate'],
            'sent': ['validate', 'send'],
            'processing': ['validate', 'send', 'mark_processing'],
            'paid': ['validate', 'send', 'mark_processing', 'mark_paid'],
            'posted': ['validate', 'send', 'mark_processing', 'mark_paid', 'post']
        }
        
        # Get the list of transitions needed to reach the target status
        transitions = status_chain.get(target_status, [])
        
        # Execute each transition and create status history
        prev_status = 'pending'
        for transition_name in transitions:
            # Determine the appropriate user for this transition
            if transition_name in ('validate', 'post'):
                user = random.choice(self.accountants)
            else:
                # Use treasury users for payment status transitions (send, mark_processing, mark_paid)
                user = random.choice(self.treasury_users)
            
            # Call the transition method
            transition_method = getattr(payment_batch, transition_name)
            transition_method(user)
            
            # Save the payment batch after each transition
            payment_batch._user_id = str(user.id)  # Set user ID for notification
            payment_batch.save()
            
            # Create status history record
            content_type = ContentType.objects.get_for_model(payment_batch)
            StatusHistory.objects.create(
                content_type=content_type,
                object_id=payment_batch.id,
                from_status=prev_status,
                to_status=payment_batch.status,
                changed_by=user,
                changed_at=timezone.now() - timedelta(days=random.randint(0, 5))
            )
            
            prev_status = payment_batch.status
