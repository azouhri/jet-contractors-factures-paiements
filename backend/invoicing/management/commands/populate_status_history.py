import random
from datetime import timedelta
from django.core.management.base import BaseCommand
from django.contrib.auth import get_user_model
from django.db import transaction

from users.accounts import admin_user_or_fail
from django.utils import timezone
from django.contrib.contenttypes.models import ContentType

from invoicing.models import (
    Invoice, Advance, PaymentBatch, StatusHistory
)

User = get_user_model()

class Command(BaseCommand):
    help = 'Populates the StatusHistory model for existing invoices, payments, and advances'

    def add_arguments(self, parser):
        parser.add_argument(
            '--force',
            action='store_true',
            help='Replace existing status history records',
        )
        parser.add_argument(
            '--model',
            type=str,
            choices=['invoice', 'advance', 'payment', 'all'],
            default='all',
            help='Specify which model to populate history for: invoice, advance, payment, or all',
        )

    def handle(self, *args, **kwargs):
        self.stdout.write(self.style.NOTICE('=== POPULATING STATUS HISTORY ==='))
        
        force = kwargs.get('force', False)
        model_type = kwargs.get('model', 'all')
        
        # Load users of different roles for history records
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
        
        with transaction.atomic():
            if model_type in ['invoice', 'all']:
                self.populate_invoice_history(force)
            
            if model_type in ['advance', 'all']:
                self.populate_advance_history(force)
            
            if model_type in ['payment', 'all']:
                self.populate_payment_history(force)
        
        self.stdout.write(self.style.SUCCESS('=== STATUS HISTORY POPULATION COMPLETE ==='))

    def populate_invoice_history(self, force=False):
        """Populate status history for existing invoices"""
        self.stdout.write('Populating invoice status history...')
        
        # Status chain for Invoices
        status_chain = {
            'draft': [],
            'validated': ['validate'],
            'approved': ['validate', 'approve'],
            'liability_posted': ['validate', 'approve', 'post_liability'],
            'paid_partial': ['validate', 'approve', 'post_liability', 'mark_paid_partial'],
            'paid_full': ['validate', 'approve', 'post_liability', 'mark_paid_full'],
            'payment_posted': ['validate', 'approve', 'post_liability', 'mark_paid_full', 'post_payment']
        }
        
        # Get content type for Invoice model
        content_type = ContentType.objects.get_for_model(Invoice)
        
        # Process each invoice
        for invoice in Invoice.objects.all():
            # Check if this invoice already has status history records
            existing_records = StatusHistory.objects.filter(
                content_type=content_type,
                object_id=invoice.id
            ).exists()
            
            if existing_records and not force:
                self.stdout.write(f"  Skipping invoice {invoice.invoice_number} - already has history records")
                continue
            
            # If force is True, delete existing records first
            if force and existing_records:
                StatusHistory.objects.filter(
                    content_type=content_type,
                    object_id=invoice.id
                ).delete()
                self.stdout.write(f"  Deleted existing history for invoice {invoice.invoice_number}")
            
            # Get the list of statuses this invoice has gone through based on current status
            target_status = invoice.status
            transitions = status_chain.get(target_status, [])
            
            # Generate timestamp for the invoice creation (base time)
            base_time = invoice.created_at
            
            # Generate history records for each transition
            prev_status = 'draft'
            for i, transition_name in enumerate(transitions):
                # Determine the appropriate user for this transition
                if transition_name == 'validate':
                    user = invoice.validated_by if invoice.validated_by else random.choice(self.accountants)
                elif transition_name == 'approve':
                    user = invoice.approved_by if invoice.approved_by else random.choice(self.managers)
                elif transition_name == 'post_liability':
                    user = invoice.liability_posted_by if invoice.liability_posted_by else random.choice(self.accountants)
                elif transition_name == 'mark_paid_partial':
                    user = invoice.paid_partial_by if invoice.paid_partial_by else random.choice(self.treasury_users)
                elif transition_name == 'mark_paid_full':
                    user = invoice.paid_full_by if invoice.paid_full_by else random.choice(self.treasury_users)
                elif transition_name == 'post_payment':
                    user = invoice.payment_posted_by if invoice.payment_posted_by else random.choice(self.accountants)
                else:
                    user = random.choice(self.accountants)

                # Get the corresponding timestamp from the invoice if available
                if transition_name == 'validate' and invoice.validated_at:
                    timestamp = invoice.validated_at
                elif transition_name == 'approve' and invoice.approved_at:
                    timestamp = invoice.approved_at
                elif transition_name == 'post_liability' and invoice.liability_posted_at:
                    timestamp = invoice.liability_posted_at
                elif transition_name == 'mark_paid_partial' and invoice.paid_partial_at:
                    timestamp = invoice.paid_partial_at
                elif transition_name == 'mark_paid_full' and invoice.paid_full_at:
                    timestamp = invoice.paid_full_at
                elif transition_name == 'post_payment' and invoice.payment_posted_at:
                    timestamp = invoice.payment_posted_at
                else:
                    # Generate a timestamp after the base time with increasing intervals
                    timestamp = base_time + timedelta(days=i+1, hours=random.randint(0, 8))
                
                # Determine to_status based on the transition
                if transition_name == 'validate':
                    to_status = 'validated'
                elif transition_name == 'approve':
                    to_status = 'approved'
                elif transition_name == 'post_liability':
                    to_status = 'liability_posted'
                elif transition_name == 'mark_paid_partial':
                    to_status = 'paid_partial'
                elif transition_name == 'mark_paid_full':
                    to_status = 'paid_full'
                elif transition_name == 'post_payment':
                    to_status = 'payment_posted'
                else:
                    to_status = 'unknown'
                
                # Create the history record
                StatusHistory.objects.create(
                    content_type=content_type,
                    object_id=invoice.id,
                    from_status=prev_status,
                    to_status=to_status,
                    changed_by=user,
                    changed_at=timestamp
                )
                
                prev_status = to_status
            
            self.stdout.write(f"  Created history for invoice {invoice.invoice_number} - current status: {invoice.status}")
        
        invoice_count = Invoice.objects.count()
        self.stdout.write(self.style.SUCCESS(f'Populated status history for {invoice_count} invoices'))

    def populate_advance_history(self, force=False):
        """Populate status history for existing advances"""
        self.stdout.write('Populating advance status history...')
        
        # Status chain for Advances
        status_chain = {
            'draft': [],
            'validated': ['validate'],
            'approved': ['validate', 'approve'],
            'posted': ['validate', 'approve', 'post'],
            'applied': ['validate', 'approve', 'post', 'apply'],
            'cleared': ['validate', 'approve', 'post', 'mark_cleared']
        }
        
        # Get content type for Advance model
        content_type = ContentType.objects.get_for_model(Advance)
        
        # Process each advance
        for advance in Advance.objects.all():
            # Check if this advance already has status history records
            existing_records = StatusHistory.objects.filter(
                content_type=content_type,
                object_id=advance.id
            ).exists()
            
            if existing_records and not force:
                self.stdout.write(f"  Skipping advance {advance.reference} - already has history records")
                continue
            
            # If force is True, delete existing records first
            if force and existing_records:
                StatusHistory.objects.filter(
                    content_type=content_type,
                    object_id=advance.id
                ).delete()
                self.stdout.write(f"  Deleted existing history for advance {advance.reference}")
            
            # Get the list of statuses this advance has gone through based on current status
            target_status = advance.status
            transitions = status_chain.get(target_status, [])
            
            # Generate timestamp for the advance creation (base time)
            base_time = advance.created_at
            
            # Generate history records for each transition
            prev_status = 'draft'
            for i, transition_name in enumerate(transitions):
                # Determine the appropriate user for this transition
                if transition_name == 'validate':
                    user = advance.validated_by if advance.validated_by else random.choice(self.accountants)
                elif transition_name == 'approve':
                    user = advance.approved_by if advance.approved_by else random.choice(self.managers)
                elif transition_name == 'post':
                    user = advance.posted_by if advance.posted_by else random.choice(self.accountants)
                elif transition_name in ('apply', 'mark_cleared'):
                    user = (advance.applied_by if transition_name == 'apply' else advance.cleared_by) or random.choice(self.treasury_users)
                else:
                    user = random.choice(self.accountants)
                
                # Get the corresponding timestamp from the advance if available
                if transition_name == 'validate' and advance.validated_at:
                    timestamp = advance.validated_at
                elif transition_name == 'approve' and advance.approved_at:
                    timestamp = advance.approved_at
                elif transition_name == 'post' and advance.posted_at:
                    timestamp = advance.posted_at
                elif transition_name == 'apply' and advance.applied_at:
                    timestamp = advance.applied_at
                elif transition_name == 'mark_cleared' and advance.cleared_at:
                    timestamp = advance.cleared_at
                else:
                    # Generate a timestamp after the base time with increasing intervals
                    timestamp = base_time + timedelta(days=i+1, hours=random.randint(0, 8))
                
                # Determine to_status based on the transition
                if transition_name == 'validate':
                    to_status = 'validated'
                elif transition_name == 'approve':
                    to_status = 'approved'
                elif transition_name == 'post':
                    to_status = 'posted'
                elif transition_name == 'apply':
                    to_status = 'applied'
                elif transition_name == 'mark_cleared':
                    to_status = 'cleared'
                else:
                    to_status = 'unknown'
                
                # Create the history record
                StatusHistory.objects.create(
                    content_type=content_type,
                    object_id=advance.id,
                    from_status=prev_status,
                    to_status=to_status,
                    changed_by=user,
                    changed_at=timestamp
                )
                
                prev_status = to_status
            
            self.stdout.write(f"  Created history for advance {advance.reference} - current status: {advance.status}")
        
        advance_count = Advance.objects.count()
        self.stdout.write(self.style.SUCCESS(f'Populated status history for {advance_count} advances'))

    def populate_payment_history(self, force=False):
        """Populate status history for existing payment batches"""
        self.stdout.write('Populating payment batch status history...')
        
        # Status chain for Payment Batches
        status_chain = {
            'pending': [],
            'validated': ['validate'],
            'sent': ['validate', 'send'],
            'processing': ['validate', 'send', 'mark_processing'],
            'paid': ['validate', 'send', 'mark_processing', 'mark_paid'],
            'posted': ['validate', 'send', 'mark_processing', 'mark_paid', 'post']
        }
        
        # Get content type for PaymentBatch model
        content_type = ContentType.objects.get_for_model(PaymentBatch)
        
        # Process each payment batch
        for payment in PaymentBatch.objects.all():
            # Check if this payment already has status history records
            existing_records = StatusHistory.objects.filter(
                content_type=content_type,
                object_id=payment.id
            ).exists()
            
            if existing_records and not force:
                self.stdout.write(f"  Skipping payment {payment.id} - already has history records")
                continue
            
            # If force is True, delete existing records first
            if force and existing_records:
                StatusHistory.objects.filter(
                    content_type=content_type,
                    object_id=payment.id
                ).delete()
                self.stdout.write(f"  Deleted existing history for payment {payment.id}")
            
            # Get the list of statuses this payment has gone through based on current status
            target_status = payment.status
            transitions = status_chain.get(target_status, [])
            
            # Generate timestamp for the payment creation (base time)
            base_time = payment.created_at
            
            # Generate history records for each transition
            prev_status = 'pending'
            for i, transition_name in enumerate(transitions):
                # Determine the appropriate user for this transition
                if transition_name in ('validate', 'post'):
                    user = (payment.validated_by if transition_name == 'validate' else payment.posted_by) or random.choice(self.accountants)
                else:
                    # Use treasury users for payment status transitions (send, mark_processing, mark_paid)
                    if transition_name == 'send':
                        user = payment.sent_by if payment.sent_by else random.choice(self.treasury_users)
                    elif transition_name == 'mark_processing':
                        user = payment.processing_by if payment.processing_by else random.choice(self.treasury_users)
                    elif transition_name == 'mark_paid':
                        user = payment.paid_by if payment.paid_by else random.choice(self.treasury_users)
                    else:
                        user = random.choice(self.treasury_users)
                
                # Get the corresponding timestamp from the payment if available
                if transition_name == 'validate' and payment.validated_at:
                    timestamp = payment.validated_at
                elif transition_name == 'send' and payment.sent_at:
                    timestamp = payment.sent_at
                elif transition_name == 'mark_processing' and payment.processing_at:
                    timestamp = payment.processing_at
                elif transition_name == 'mark_paid' and payment.paid_at:
                    timestamp = payment.paid_at
                elif transition_name == 'post' and payment.posted_at:
                    timestamp = payment.posted_at
                else:
                    # Generate a timestamp after the base time with increasing intervals
                    timestamp = base_time + timedelta(days=i+1, hours=random.randint(0, 8))
                
                # Determine to_status based on the transition
                if transition_name == 'validate':
                    to_status = 'validated'
                elif transition_name == 'send':
                    to_status = 'sent'
                elif transition_name == 'mark_processing':
                    to_status = 'processing'
                elif transition_name == 'mark_paid':
                    to_status = 'paid'
                elif transition_name == 'post':
                    to_status = 'posted'
                else:
                    to_status = 'unknown'
                
                # Create the history record
                StatusHistory.objects.create(
                    content_type=content_type,
                    object_id=payment.id,
                    from_status=prev_status,
                    to_status=to_status,
                    changed_by=user,
                    changed_at=timestamp
                )
                
                prev_status = to_status
            
            self.stdout.write(f"  Created history for payment {payment.id} - current status: {payment.status}")
        
        payment_count = PaymentBatch.objects.count()
        self.stdout.write(self.style.SUCCESS(f'Populated status history for {payment_count} payment batches')) 