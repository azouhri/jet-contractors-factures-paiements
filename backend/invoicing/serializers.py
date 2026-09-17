from decimal import Decimal
from rest_framework import serializers
from django.db import transaction
from django.utils.translation import gettext_lazy as _
from .models import (
    Currency, Invoice, InvoiceLine, Advance, PaymentBatch, PaymentLine, PaymentRecord,
    GLAccount, VATRate, Company, CompanyContact, CompanyBankAccount,
    Supplier, SupplierContact, SupplierBankAccount, Article
)
import json
from django.db import models


class CurrencySerializer(serializers.ModelSerializer):
    class Meta:
        model = Currency
        fields = ['code', 'name', 'symbol', 'decimal_places', 'active']
        extra_kwargs = {'code': {'validators': []}}   # duplicates are reported by validate_code

    def validate_code(self, value):
        code = (value or '').strip().upper()
        if len(code) != 3 or not code.isalpha():
            raise serializers.ValidationError("Le code doit comporter 3 lettres (norme ISO, ex. EUR, USD).")
        existing = Currency.objects.filter(code=code).first()
        if existing and (self.instance is None or self.instance.pk != code):
            state = "active" if existing.active else "désactivée"
            raise serializers.ValidationError(
                f"La devise {code} existe déjà ({existing.name}, {state}) : la modifier dans la liste.")
        if self.instance is not None and self.instance.pk != code:
            raise serializers.ValidationError("Le code d'une devise ne peut pas être modifié.")
        return code

    def validate_symbol(self, value):
        symbol = (value or '').strip()
        if not symbol:
            raise serializers.ValidationError("Le symbole est obligatoire.")
        return symbol


class InvoiceLineSerializer(serializers.ModelSerializer):
    class Meta:
        model = InvoiceLine
        fields = ['id', 'line_no', 'code_art', 'gl_account', 'qty', 'unit_price', 'tva', 'amount_ht']


class InvoiceSerializer(serializers.ModelSerializer):
    lines = InvoiceLineSerializer(many=True)
    currency_details = CurrencySerializer(source='currency', read_only=True)
    status_display = serializers.SerializerMethodField()
    document_type_display = serializers.SerializerMethodField()
    created_by_name = serializers.SerializerMethodField()
    supplier_name = serializers.CharField(source='supplier.legal_name', read_only=True, default='')
    is_takeover = serializers.SerializerMethodField()

    def get_is_takeover(self, obj):
        """Invoice taken over from Hypersoft (it did not go through validation and approval here)."""
        from .utils.factures_ouvertes import IMPORT_ARTICLE_CODE
        return any(line.code_art == IMPORT_ARTICLE_CODE for line in obj.lines.all())
    
    def to_internal_value(self, data):
        # Parse JSON string for 'lines' if provided in multipart form data
        if isinstance(data, dict) and 'lines' in data and isinstance(data['lines'], str):
            try:
                parsed = json.loads(data['lines'])
            except json.JSONDecodeError:
                raise serializers.ValidationError({'lines': ['Invalid JSON format for invoice lines']})
            data = data.copy()
            data['lines'] = parsed
        return super().to_internal_value(data)
    
    def validate(self, data):
        # Validate that invoice number is unique for the given supplier
        invoice_number = data.get('invoice_number')
        code_tiers = data.get('code_tiers')
        
        # Only perform this validation when both fields are present
        if invoice_number and code_tiers:
            # Check if this is an update or create operation
            instance = getattr(self, 'instance', None)
            
            # Build the query to check for duplicates
            query = Invoice.objects.filter(
                invoice_number=invoice_number,
                code_tiers=code_tiers
            )
            
            # If this is an update, exclude the current instance
            if instance:
                query = query.exclude(pk=instance.pk)
            
            # If any matching invoices exist, raise validation error
            if query.exists():
                raise serializers.ValidationError({
                    'invoice_number': _('An invoice with this number already exists for this supplier.')
                })
        
        self._recompute_amounts(data)
        return data

    @staticmethod
    def _recompute_amounts(data):
        """
        The server is authoritative for amounts: each line amount is quantity x unit price
        and the invoice totals are derived from the lines (the browser values are ignored).
        """
        lines = data.get('lines')
        if not lines:
            return
        cents = Decimal('0.01')
        total_ht = Decimal('0.00')
        total_vat = Decimal('0.00')
        for line in lines:
            qty = Decimal(str(line.get('qty') or 0))
            unit_price = Decimal(str(line.get('unit_price') or 0))
            amount_ht = (qty * unit_price).quantize(cents)
            line['amount_ht'] = amount_ht
            tva = Decimal(str(line.get('tva') or 0))
            total_ht += amount_ht
            total_vat += (amount_ht * tva / Decimal('100')).quantize(cents)
        data['total_ht'] = total_ht
        data['total_ttc'] = total_ht + total_vat
    
    class Meta:
        model = Invoice
        fields = [
            'id', 'code_tiers', 'currency', 'currency_details', 'fx_rate', 'total_ht', 'total_ttc',
            'status', 'status_display', 'created_by', 'created_by_name', 'created_at', 'invoice_date', 'invoice_number',
            'remaining_amount', 'lines', 'document_type', 'document_type_display', 'document_url',
            'supplier_name', 'is_takeover',
        ]
        read_only_fields = ['id', 'status', 'created_by', 'created_by_name', 'created_at', 'status_display',
                            'remaining_amount', 'supplier_name', 'is_takeover']
    
    def get_status_display(self, obj):
        status_map = {
            'draft': _('Draft'),
            'validated': _('Validated'),
            'approved': _('Approved'),
            'paid_partial': _('Partially Paid'),
            'paid_full': _('Fully Paid'),
            'posted': _('Posted')
        }
        return status_map.get(obj.status, obj.status)
    
    def get_document_type_display(self, obj):
        if not obj.document_type:
            return None
        return dict(Invoice.DOCUMENT_TYPE_CHOICES).get(obj.document_type, obj.document_type)
    
    def get_created_by_name(self, obj):
        if obj.created_by:
            # Return full name if available, otherwise email or username
            if hasattr(obj.created_by, 'get_full_name') and obj.created_by.get_full_name():
                return obj.created_by.get_full_name()
            # Fall back to email which is usually more recognizable than username
            if hasattr(obj.created_by, 'email'):
                return obj.created_by.email
            # Last resort, use username
            return obj.created_by.get_username()
        return None
    
    @transaction.atomic
    def create(self, validated_data):
        lines_data = validated_data.pop('lines')
        
        # Ensure remaining_amount is initialized to total_ttc for new invoices
        if 'total_ttc' in validated_data and 'remaining_amount' not in validated_data:
            validated_data['remaining_amount'] = validated_data['total_ttc']
        
        # Get the supplier from code_tiers
        code_tiers = validated_data.get('code_tiers')
        if code_tiers:
            try:
                # Look up supplier by code and add it to validated_data
                supplier = Supplier.objects.get(code=code_tiers)
                validated_data['supplier'] = supplier
            except Supplier.DoesNotExist:
                raise serializers.ValidationError(
                    {'code_tiers': f'Supplier with code {code_tiers} does not exist'}
                )
        
        # Create the invoice with all fields including supplier
        invoice = Invoice.objects.create(**validated_data)
        
        # Create invoice lines
        for line_data in lines_data:
            # Look up article by code_art if not already provided
            code_art = line_data.get('code_art')
            if code_art and 'article' not in line_data:
                try:
                    article = Article.objects.get(code=code_art)
                    line_data['article'] = article
                except Article.DoesNotExist:
                    raise serializers.ValidationError(
                        {'lines': f'Article with code {code_art} does not exist'}
                    )
            
            # Look up VAT rate by percentage if not already provided
            tva_percentage = line_data.get('tva')
            if tva_percentage is not None and 'vat_rate' not in line_data:
                try:
                    # Try to find a VAT rate with this percentage
                    vat_rate = VATRate.objects.filter(rate=tva_percentage, is_active=True).first()
                    if not vat_rate:
                        # Fallback to any VAT rate with this percentage
                        vat_rate = VATRate.objects.filter(rate=tva_percentage).first()
                    
                    if not vat_rate:
                        raise VATRate.DoesNotExist()
                        
                    line_data['vat_rate'] = vat_rate
                except VATRate.DoesNotExist:
                    raise serializers.ValidationError(
                        {'lines': f'VAT rate with percentage {tva_percentage}% does not exist'}
                    )
            
            InvoiceLine.objects.create(invoice=invoice, **line_data)
        
        # Add notification for invoice creation - only to roles
        try:
            from core.notifications import send_notification_to_role
            
            # Get creator's username if available
            username = None
            if invoice.created_by:
                username = invoice.created_by.get_username()
            
            # Create basic payload
            payload = {
                "invoice_id": str(invoice.id),
                "invoice_number": invoice.invoice_number,
                "supplier_name": invoice.code_tiers,
                "status": invoice.status,
                "amount": float(invoice.total_ttc),
                "currency": str(invoice.currency.code),
                "invoice_date": invoice.invoice_date.strftime("%Y-%m-%d"),
                "action": "created"
            }
            
            if username:
                payload["created_by"] = username
            
            # Create content with username if available
            content = f"Facture {invoice.invoice_number} créée"
            if username:
                content = f"Facture {invoice.invoice_number} créée par {username}"
            
            # Send notification to roles only
            # User notifications are handled by the signal handler
            roles_to_notify = ['assistant', 'accountant', 'manager', 'treasury']
            for role in roles_to_notify:
                send_notification_to_role(
                    role, 
                    'invoice-created', 
                    content,
                    notification_type='invoice',
                    reference_id=str(invoice.id),
                    payload=payload
                )
        except Exception as e:
            import logging
            logger = logging.getLogger(__name__)
            logger.error(f"Failed to send notification for new invoice {invoice.invoice_number}: {str(e)}")
        
        return invoice
    
    @transaction.atomic
    def update(self, instance, validated_data):
        lines_data = validated_data.pop('lines', None)
        
        # Check if we need to update supplier
        code_tiers = validated_data.get('code_tiers')
        if code_tiers and code_tiers != instance.code_tiers:
            try:
                # Look up supplier by code and update it
                supplier = Supplier.objects.get(code=code_tiers)
                validated_data['supplier'] = supplier
            except Supplier.DoesNotExist:
                raise serializers.ValidationError(
                    {'code_tiers': f'Supplier with code {code_tiers} does not exist'}
                )
        
        # Update invoice fields
        for attr, value in validated_data.items():
            setattr(instance, attr, value)
        instance.save()
        
        # Update lines if provided
        if lines_data is not None:
            # Delete existing lines
            instance.lines.all().delete()
            
            # Create new lines
            for line_data in lines_data:
                # Look up article by code_art if not already provided
                code_art = line_data.get('code_art')
                if code_art and 'article' not in line_data:
                    try:
                        article = Article.objects.get(code=code_art)
                        line_data['article'] = article
                    except Article.DoesNotExist:
                        raise serializers.ValidationError(
                            {'lines': f'Article with code {code_art} does not exist'}
                        )
                
                # Look up VAT rate by percentage if not already provided
                tva_percentage = line_data.get('tva')
                if tva_percentage is not None and 'vat_rate' not in line_data:
                    try:
                        # Try to find a VAT rate with this percentage
                        vat_rate = VATRate.objects.filter(rate=tva_percentage, is_active=True).first()
                        if not vat_rate:
                            # Fallback to any VAT rate with this percentage
                            vat_rate = VATRate.objects.filter(rate=tva_percentage).first()
                        
                        if not vat_rate:
                            raise VATRate.DoesNotExist()
                            
                        line_data['vat_rate'] = vat_rate
                    except VATRate.DoesNotExist:
                        raise serializers.ValidationError(
                            {'lines': f'VAT rate with percentage {tva_percentage}% does not exist'}
                        )
                
                InvoiceLine.objects.create(invoice=instance, **line_data)
        
        return instance


class AdvanceSerializer(serializers.ModelSerializer):
    currency_details = CurrencySerializer(source='currency', read_only=True)
    status_display = serializers.SerializerMethodField()
    supplier_details = serializers.SerializerMethodField()
    created_by_name = serializers.SerializerMethodField()
    validated_by_name = serializers.SerializerMethodField()
    approved_by_name = serializers.SerializerMethodField()
    posted_by_name = serializers.SerializerMethodField()
    
    class Meta:
        model = Advance
        fields = [
            'id', 'code_tiers', 'supplier', 'supplier_details', 'currency', 'currency_details', 
            'fx_rate', 'amount', 'remaining_amount', 'status', 'status_display', 
            'created_by', 'created_by_name', 'created_at',
            'validated_by', 'validated_by_name', 'validated_at',
            'approved_by', 'approved_by_name', 'approved_at',
            'posted_by', 'posted_by_name', 'posted_at',
            'reference', 'payment_date', 'notes'
        ]
        read_only_fields = [
            'id', 'created_by', 'created_by_name', 'created_at', 
            'validated_by', 'validated_by_name', 'validated_at',
            'approved_by', 'approved_by_name', 'approved_at',
            'posted_by', 'posted_by_name', 'posted_at',
            'remaining_amount', 'status_display'
        ]
    
    def get_status_display(self, obj):
        status_map = {
            'draft': _('Draft'),
            'validated': _('Validated'),
            'approved': _('Approved'),
            'posted': _('Posted'),
            'applied': _('Applied'),
            'cleared': _('Cleared')
        }
        return status_map.get(obj.status, obj.status)
    
    def get_supplier_details(self, obj):
        return {
            'code': obj.supplier.code,
            'legal_name': obj.supplier.legal_name
        }
    
    def get_created_by_name(self, obj):
        if obj.created_by:
            return obj.created_by.email
        return None
    
    def get_validated_by_name(self, obj):
        if obj.validated_by:
            return obj.validated_by.email
        return None
    
    def get_approved_by_name(self, obj):
        if obj.approved_by:
            return obj.approved_by.email
        return None
    
    def get_posted_by_name(self, obj):
        if obj.posted_by:
            return obj.posted_by.email
        return None
    
    @transaction.atomic
    def create(self, validated_data):
        # Look up supplier by code_tiers
        code_tiers = validated_data.get('code_tiers')
        if code_tiers:
            try:
                supplier = Supplier.objects.get(code=code_tiers)
                validated_data['supplier'] = supplier
            except Supplier.DoesNotExist:
                raise serializers.ValidationError(
                    {'code_tiers': f'Supplier with code {code_tiers} does not exist'}
                )
        
        # Check notes field is provided
        if not validated_data.get('notes'):
            raise serializers.ValidationError({'notes': 'Notes field is required'})
            
        # Explicitly set remaining_amount equal to amount
        if 'amount' in validated_data and 'remaining_amount' not in validated_data:
            validated_data['remaining_amount'] = validated_data['amount']
        
        # Continue with regular creation
        return super().create(validated_data)

    @transaction.atomic
    def update(self, instance, validated_data):
        # Check if code_tiers has changed
        code_tiers = validated_data.get('code_tiers')
        if code_tiers and code_tiers != instance.code_tiers:
            try:
                supplier = Supplier.objects.get(code=code_tiers)
                validated_data['supplier'] = supplier
            except Supplier.DoesNotExist:
                raise serializers.ValidationError(
                    {'code_tiers': f'Supplier with code {code_tiers} does not exist'}
                )
        
        # Continue with regular update
        return super().update(instance, validated_data)


class AdvanceDetailSerializer(AdvanceSerializer):
    """
    Detailed serializer for advances that includes application history.
    This is used for the detail view.
    """
    payment_applications = serializers.SerializerMethodField()
    
    class Meta(AdvanceSerializer.Meta):
        fields = AdvanceSerializer.Meta.fields + [
            'payment_applications'
        ]
    
    def get_payment_applications(self, obj):
        from .models import PaymentLine
        applications = PaymentLine.objects.filter(advance=obj)
        return [{
            'id': line.id,
            'invoice_number': line.invoice.invoice_number,
            'payment_date': line.batch.payment_date if line.batch_id else obj.payment_date,
            'amount_applied': line.amount_applied,
            'batch_id': str(line.batch_id) if line.batch_id else None
        } for line in applications]


class ApplyAdvanceSerializer(serializers.Serializer):
    """Serializer for applying an advance to an invoice payment"""
    invoice_id = serializers.UUIDField()
    amount_applied = serializers.DecimalField(max_digits=18, decimal_places=2)
    
    def validate(self, data):
        advance = self.context.get('advance')
        if not advance:
            raise serializers.ValidationError(_("Advance not found"))
        
        amount_applied = data.get('amount_applied')
        if amount_applied > advance.remaining_amount:
            raise serializers.ValidationError(
                _("Applied amount cannot exceed remaining amount of advance")
            )
        
        try:
            invoice = Invoice.objects.get(id=data.get('invoice_id'))
            
            # Check if invoice is in appropriate status
            if invoice.status not in ['approved', 'liability_posted', 'paid_partial']:
                raise serializers.ValidationError(
                    _("Can only apply advance to approved or partially paid invoices")
                )
                
            # Check if amount exceeds invoice remaining amount
            if amount_applied > invoice.remaining_amount:
                raise serializers.ValidationError(
                    _("Applied amount cannot exceed remaining amount of invoice")
                )
                
            # Store invoice in context for later use
            self.context['invoice'] = invoice
                
        except Invoice.DoesNotExist:
            raise serializers.ValidationError(_("Invoice not found"))
            
        return data
        
    @transaction.atomic
    def create(self, validated_data):
        advance = self.context.get('advance')
        invoice = self.context.get('invoice')
        amount_applied = validated_data.get('amount_applied')
        
        # Create a payment line to connect advance to invoice
        payment_line = PaymentLine.objects.create(
            batch=None,  # This is an advance application without a batch
            invoice=invoice,
            amount_applied=amount_applied,
            advance=advance,
            inv_fx_rate=invoice.fx_rate
        )
        
        user = self.context.get('request').user if self.context.get('request') else None

        # Update advance remaining amount and status through the FSM
        advance.remaining_amount -= amount_applied
        if advance.remaining_amount <= 0:
            advance.remaining_amount = 0
            advance.mark_cleared(user)
        elif advance.status == 'posted':
            advance.apply(user)
        advance.save()

        # PaymentLine.save() already recomputed invoice.remaining_amount; apply the status
        # refresh_from_db would try to re-assign the FSM-protected status field
        invoice.remaining_amount = Invoice.objects.filter(pk=invoice.pk).values_list('remaining_amount', flat=True).get()
        invoice.apply_payment_status(user)
        invoice.save()

        return payment_line


class PaymentLineSerializer(serializers.ModelSerializer):
    invoice_details = serializers.SerializerMethodField()
    batch_number = serializers.CharField(source='batch.batch_number', read_only=True, default=None)
    batch_status = serializers.CharField(source='batch.status', read_only=True, default=None)
    payment_date = serializers.DateField(source='batch.payment_date', read_only=True, default=None)
    advance_number = serializers.SerializerMethodField()

    class Meta:
        model = PaymentLine
        fields = [
            'id', 'invoice', 'invoice_details', 'amount_applied', 'inv_fx_rate', 'advance',
            'batch', 'batch_number', 'batch_status', 'payment_date', 'advance_number'
        ]

    def get_advance_number(self, obj):
        advance = obj.advance
        if advance is None:
            return None
        return advance.reference or str(advance.pk)
    
    def get_invoice_details(self, obj):
        return {
            'invoice_number': obj.invoice.invoice_number,
            'total_ttc': obj.invoice.total_ttc,
            'remaining_amount': obj.invoice.remaining_amount,
            'currency': obj.invoice.currency.code
        }


class PaymentBatchSerializer(serializers.ModelSerializer):
    lines = PaymentLineSerializer(many=True, read_only=True)
    # Recomputed from the lines by add_invoice; a batch is created empty
    total_amount = serializers.DecimalField(max_digits=18, decimal_places=2, required=False, default=Decimal('0.00'))
    currency_details = CurrencySerializer(source='currency', read_only=True)
    status_display = serializers.SerializerMethodField()
    created_by_name = serializers.SerializerMethodField()
    
    class Meta:
        model = PaymentBatch
        fields = [
            'id', 'batch_number', 'code_tiers', 'currency', 'currency_details', 'fx_rate', 'total_amount',
            'bank_account', 'company_bank_account', 'supplier_bank_account', 'payment_date', 'status', 
            'status_display', 'type', 'invoice_count', 'created_by', 'created_by_name', 'created_at', 'lines'
        ]
        read_only_fields = ['id', 'status', 'created_by', 'created_by_name', 'created_at', 'status_display']
    
    def get_status_display(self, obj):
        status_map = {
            'pending': _('Pending'),
            'sent': _('Sent'),
            'posted': _('Posted')
        }
        return status_map.get(obj.status, obj.status)
        
    def get_created_by_name(self, obj):
        if obj.created_by:
            # Use email as it's more recognizable than username
            return obj.created_by.email
        return None
        
    @transaction.atomic
    def create(self, validated_data):
        # Look up supplier by code_tiers
        code_tiers = validated_data.get('code_tiers')
        if code_tiers:
            try:
                supplier = Supplier.objects.get(code=code_tiers)
                validated_data['supplier'] = supplier
            except Supplier.DoesNotExist:
                raise serializers.ValidationError(
                    {'code_tiers': f'Supplier with code {code_tiers} does not exist'}
                )

        # Pay from the company account held in the currency of the batch
        if not validated_data.get('company_bank_account') and validated_data.get('currency'):
            validated_data['company_bank_account'] = CompanyBankAccount.default_for_currency(validated_data['currency'])

        # Continue with regular creation
        return super().create(validated_data)

    @transaction.atomic
    def update(self, instance, validated_data):
        # Check if code_tiers has changed
        code_tiers = validated_data.get('code_tiers')
        if code_tiers and code_tiers != instance.code_tiers:
            try:
                supplier = Supplier.objects.get(code=code_tiers)
                validated_data['supplier'] = supplier
            except Supplier.DoesNotExist:
                raise serializers.ValidationError(
                    {'code_tiers': f'Supplier with code {code_tiers} does not exist'}
                )
        
        # Continue with regular update
        return super().update(instance, validated_data)


class PaymentBatchDetailSerializer(PaymentBatchSerializer):
    """
    Detailed serializer for payment batches that includes related bank account details.
    This is used for the detail view where we need complete bank information.
    """
    company_bank_account_details = serializers.SerializerMethodField()
    supplier_bank_account_details = serializers.SerializerMethodField()
    
    class Meta(PaymentBatchSerializer.Meta):
        fields = PaymentBatchSerializer.Meta.fields + [
            'company_bank_account_details', 'supplier_bank_account_details'
        ]
    
    def get_company_bank_account_details(self, obj):
        if obj.company_bank_account:
            return CompanyBankAccountSerializer(obj.company_bank_account).data
        return None
    
    def get_supplier_bank_account_details(self, obj):
        if obj.supplier_bank_account:
            return SupplierBankAccountSerializer(obj.supplier_bank_account).data
        return None


class AddInvoiceToPaymentSerializer(serializers.Serializer):
    invoice_id = serializers.UUIDField()
    amount_applied = serializers.DecimalField(max_digits=18, decimal_places=2)
    
    @transaction.atomic
    def create(self, validated_data):
        payment_batch = self.context.get('payment_batch')
        invoice_id = validated_data.get('invoice_id')
        amount_applied = validated_data.get('amount_applied')
        
        try:
            invoice = Invoice.objects.get(id=invoice_id)
        except Invoice.DoesNotExist:
            raise serializers.ValidationError(_("Invoice not found"))
        
        if invoice.status not in Invoice.PAYABLE_STATUSES:
            raise serializers.ValidationError(_("Only approved, posted or partially paid invoices can be added to payments"))
        
        if amount_applied > invoice.remaining_amount:
            raise serializers.ValidationError(_("Applied amount cannot exceed remaining amount"))

        # One batch = one bank transfer: same supplier, same currency
        if invoice.currency_id != payment_batch.currency_id:
            raise serializers.ValidationError(
                _("La facture %(number)s est en %(invoice_currency)s, le lot en %(batch_currency)s") % {
                    'number': invoice.invoice_number, 'invoice_currency': invoice.currency_id,
                    'batch_currency': payment_batch.currency_id})
        if invoice.code_tiers != payment_batch.code_tiers:
            raise serializers.ValidationError(
                _("La facture %(number)s appartient au fournisseur %(supplier)s, le lot à %(batch_supplier)s") % {
                    'number': invoice.invoice_number, 'supplier': invoice.code_tiers,
                    'batch_supplier': payment_batch.code_tiers})
        if payment_batch.lines.filter(invoice=invoice).exists():
            raise serializers.ValidationError(_("La facture %(number)s est déjà dans ce lot") % {'number': invoice.invoice_number})

        payment_line = PaymentLine.objects.create(
            batch=payment_batch,
            invoice=invoice,
            amount_applied=amount_applied,
            inv_fx_rate=invoice.fx_rate
        )
        
        return payment_line


class TransitionSerializer(serializers.Serializer):
    """Base serializer for state transitions"""
    pass


class ValidateInvoiceSerializer(TransitionSerializer):
    pass


class ApproveInvoiceSerializer(TransitionSerializer):
    pass


class SendPaymentSerializer(TransitionSerializer):
    pass


class PostInvoiceSerializer(TransitionSerializer):
    pass


class PostPaymentSerializer(TransitionSerializer):
    pass


class PaymentRecordSerializer(serializers.ModelSerializer):
    created_by_name = serializers.CharField(source='created_by.get_full_name', read_only=True)
    payment_method_display = serializers.CharField(source='get_payment_method_display', read_only=True)
    
    class Meta:
        model = PaymentRecord
        fields = [
            'id', 'invoice', 'payment_date', 'payment_method', 'payment_method_display',
            'reference_number', 'amount', 'notes', 'created_by', 'created_by_name', 'created_at'
        ]
        read_only_fields = ['id', 'created_by', 'created_at']
        
    @transaction.atomic
    def create(self, validated_data):
        # Get the user from the context
        user = self.context.get('request').user if self.context.get('request') else None
        
        # Create the payment record
        payment = PaymentRecord.objects.create(
            created_by=user,
            **validated_data
        )
        
        # Update remaining amount (every kind of payment) and status through the FSM
        invoice = payment.invoice
        invoice.recompute_remaining()
        invoice.apply_payment_status(user)
        invoice.save()

        # Send notification to roles
        try:
            from invoicing.utils.notifications import send_payment_role_notification
            send_payment_role_notification(payment=payment, created_by=user)
        except Exception as e:
            import logging
            logging.getLogger(__name__).error(f"Failed to process payment notification: {str(e)}")

        return payment


class GLAccountSerializer(serializers.ModelSerializer):
    parent_name = serializers.SerializerMethodField(read_only=True)
    type_display = serializers.CharField(source='get_type_display', read_only=True)
    parent_account_details = serializers.SerializerMethodField(read_only=True)
    
    class Meta:
        model = GLAccount
        fields = [
            'code', 'name', 'description', 'type', 'type_display', 'account_class', 
            'subclass', 'is_active', 'allow_posting', 'parent_account', 'parent_name', 
            'parent_account_details', 'level'
        ]
    
    def get_parent_name(self, obj):
        if obj.parent_account:
            return f"{obj.parent_account.code} - {obj.parent_account.name}"
        return None
    
    def get_parent_account_details(self, obj):
        if obj.parent_account:
            return {
                'code': obj.parent_account.code,
                'name': obj.parent_account.name,
                'type': obj.parent_account.type,
                'account_class': obj.parent_account.account_class
            }
        return None


class VATRateSerializer(serializers.ModelSerializer):
    gl_account_name = serializers.SerializerMethodField(read_only=True)
    
    class Meta:
        model = VATRate
        fields = [
            'code', 'name', 'description', 'rate', 'gl_account', 'gl_account_name',
            'is_active', 'country', 'applicable_for_sales', 'applicable_for_purchases',
            'is_default', 'is_reduced', 'is_exempt', 'is_zero_rated',
            'effective_date', 'expiry_date'
        ]
    
    def get_gl_account_name(self, obj):
        if obj.gl_account:
            return f"{obj.gl_account.code} - {obj.gl_account.name}"
        return None


class CompanyContactSerializer(serializers.ModelSerializer):
    class Meta:
        model = CompanyContact
        fields = [
            'id', 'company', 'is_primary', 'first_name', 'last_name',
            'position', 'department', 'email', 'phone', 'mobile',
            'notes', 'created_at', 'updated_at'
        ]
        read_only_fields = ['id', 'created_at', 'updated_at']


class CompanyBankAccountSerializer(serializers.ModelSerializer):
    currency_details = CurrencySerializer(source='currency', read_only=True)
    gl_account_name = serializers.CharField(source='gl_account.name', read_only=True, default=None)

    class Meta:
        model = CompanyBankAccount
        fields = [
            'code', 'name', 'company', 'account_number', 'bank_name', 'branch', 'gl_account', 'gl_account_name',
            'currency', 'currency_details', 'swift_code', 'bank_address_street',
            'bank_address_city', 'bank_address_postal_code', 'bank_address_country',
            'is_default_account', 'is_active', 'account_type', 'contact_person',
            'contact_phone', 'online_banking', 'notes', 'opening_date',
            'opening_balance', 'last_reconciled'
        ]

    def validate_gl_account(self, value):
        if value is not None and not value.code.startswith(('52', '57')):
            raise serializers.ValidationError("Choisir un compte de banque (52...) ou de caisse (57...).")
        return value


class CompanySerializer(serializers.ModelSerializer):
    contacts = CompanyContactSerializer(many=True, read_only=True)
    bank_accounts = CompanyBankAccountSerializer(many=True, read_only=True)
    default_currency_details = CurrencySerializer(source='default_currency', read_only=True)
    default_bank_account = serializers.SerializerMethodField()
    default_contact = serializers.SerializerMethodField()
    
    class Meta:
        model = Company
        fields = [
            'code', 'name', 'legal_name', 'tax_id', 'vat_number',
            'address_street', 'address_city', 'address_postal_code', 'address_country',
            'website', 'industry', 'company_size', 'year_founded',
            'default_currency', 'default_currency_details', 
            'default_bank_account_code', 'default_bank_account',
            'default_contact_id', 'default_contact',
            'is_active', 'contacts', 'bank_accounts'
        ]
    
    def get_default_bank_account(self, obj):
        bank_account = obj.default_bank_account
        if bank_account:
            return CompanyBankAccountSerializer(bank_account).data
        return None
    
    def get_default_contact(self, obj):
        contact = obj.default_contact
        if contact:
            return CompanyContactSerializer(contact).data
        return None


class SupplierContactSerializer(serializers.ModelSerializer):
    class Meta:
        model = SupplierContact
        fields = [
            'id', 'supplier', 'is_primary', 'first_name', 'last_name',
            'position', 'department', 'email', 'phone', 'mobile',
            'preferred_language', 'preferred_contact_method',
            'is_active', 'notes', 'created_at', 'updated_at'
        ]
        read_only_fields = ['id', 'created_at', 'updated_at']


class SupplierBankAccountSerializer(serializers.ModelSerializer):
    currency_details = CurrencySerializer(source='currency', read_only=True)
    
    class Meta:
        model = SupplierBankAccount
        fields = [
            'id', 'supplier', 'is_default', 'account_name', 'account_number',
            'bank_name', 'branch', 'currency', 'currency_details', 'swift_code',
            'iban', 'routing_number', 'bank_address', 'is_active', 'notes',
            'created_at', 'updated_at'
        ]
        read_only_fields = ['id', 'created_at', 'updated_at']


class SupplierSerializer(serializers.ModelSerializer):
    contacts = SupplierContactSerializer(many=True, read_only=True)
    bank_accounts = SupplierBankAccountSerializer(many=True, read_only=True)
    currency_details = CurrencySerializer(source='currency', read_only=True)
    default_gl_details = GLAccountSerializer(source='default_gl', read_only=True)
    default_bank_account = serializers.SerializerMethodField()
    default_contact = serializers.SerializerMethodField()
    
    class Meta:
        model = Supplier
        fields = [
            'code', 'legal_name', 'vat_number',
            'address_street', 'address_city', 'address_postal_code', 'address_country',
            'currency', 'currency_details', 'default_gl', 'default_gl_details',
            'payment_terms', 'credit_limit',
            'default_bank_account_id', 'default_bank_account',
            'default_contact_id', 'default_contact',
            'category', 'industry', 'website', 'is_active',
            'created_at', 'updated_at', 'contacts', 'bank_accounts'
        ]
        read_only_fields = ['created_at', 'updated_at']
    
    def get_default_bank_account(self, obj):
        bank_account = obj.default_bank_account
        if bank_account:
            return SupplierBankAccountSerializer(bank_account).data
        return None
    
    def get_default_contact(self, obj):
        contact = obj.default_contact
        if contact:
            return SupplierContactSerializer(contact).data
        return None


class ArticleSerializer(serializers.ModelSerializer):
    default_gl_details = GLAccountSerializer(source='default_gl', read_only=True)
    default_vat_details = VATRateSerializer(source='default_vat', read_only=True)
    currency_details = CurrencySerializer(source='currency', read_only=True)
    type_display = serializers.CharField(source='get_type_display', read_only=True)
    
    class Meta:
        model = Article
        fields = [
            'code', 'name', 'description', 'type', 'type_display',
            'default_gl', 'default_gl_details', 'default_vat', 'default_vat_details',
            'purchase_price', 'currency', 'currency_details', 'unit_of_measure',
            'is_active', 'created_at', 'updated_at'
        ]
        read_only_fields = ['created_at', 'updated_at']
