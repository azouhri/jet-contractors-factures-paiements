from rest_framework import viewsets, status, filters
from rest_framework.decorators import action, api_view, permission_classes, parser_classes
from rest_framework.response import Response
from rest_framework.permissions import IsAuthenticated
from rest_framework.parsers import MultiPartParser, FormParser, JSONParser
from django.db import transaction
from django.utils.translation import gettext_lazy as _
from django.shortcuts import get_object_or_404
from django.conf import settings
from django_filters.rest_framework import DjangoFilterBackend
from guardian.shortcuts import get_objects_for_user
from django.db import models
from django.db.models import Q, Count, Sum
from rest_framework.views import APIView
from django.http import HttpResponse
import mimetypes
from django.utils import timezone
import os
import json
from datetime import datetime, timedelta
from decimal import Decimal
import io
import pandas as pd
import xlsxwriter
import logging
from django.core.serializers.json import DjangoJSONEncoder
import csv
import uuid
from django.contrib.contenttypes.models import ContentType
from .models import (
    Currency, Invoice, InvoiceLine, Advance, PaymentBatch, PaymentLine, PaymentRecord,
    GLAccount, VATRate, Company, CompanyContact, CompanyBankAccount,
    Supplier, SupplierContact, SupplierBankAccount, Article, StatusHistory
)
from .serializers import (
    CurrencySerializer, InvoiceSerializer, InvoiceLineSerializer,
    AdvanceSerializer, PaymentBatchSerializer, PaymentLineSerializer, PaymentRecordSerializer,
    AddInvoiceToPaymentSerializer, ValidateInvoiceSerializer, ApproveInvoiceSerializer, 
    SendPaymentSerializer, PostInvoiceSerializer, PostPaymentSerializer,
    GLAccountSerializer, VATRateSerializer, CompanySerializer, CompanyContactSerializer,
    CompanyBankAccountSerializer, SupplierSerializer, SupplierContactSerializer,
    SupplierBankAccountSerializer, ArticleSerializer, PaymentBatchDetailSerializer,
    AdvanceDetailSerializer, ApplyAdvanceSerializer
)
from .permissions import (
    IsAssistant, IsAccountant, IsManager, IsTreasury, 
    InvoicePermission, PaymentBatchPermission, AdvancePermission,
    IsAdminRole,
    IsFinanceViewer,
    IsLedgerViewer,
)
from .utils.hypersoft_export import (
    export_invoice_liability, export_invoice_payment, export_payment_batch, export_advance,
)
from .utils.payment_order import generate_payment_order_pdf, generate_payment_order_docx
from .utils.notifications import send_invoice_status_notification
from core.notifications import send_notification_to_role
from notifications.services import NotificationService as DBNotificationService
from .utils.batch_import import import_gl_accounts, import_suppliers, import_articles
from rest_framework.exceptions import NotFound
import zipfile
from .utils.accounting import generate_all_double_entry_transactions, serialize_transaction
import openpyxl
from openpyxl.styles import Font, Alignment, PatternFill, Border, Side
from openpyxl.utils import get_column_letter
from django.http import HttpResponse
from django.utils import timezone
from datetime import datetime
import json
from django.core.files.base import ContentFile
from documents.models import Document

# Configure logger
logger = logging.getLogger(__name__)


class CurrencyViewSet(viewsets.ModelViewSet):
    """
    API endpoint for currencies.
    Admin can manage currencies, other users can view active currencies.
    """
    queryset = Currency.objects.all()
    serializer_class = CurrencySerializer
    filterset_fields = ['active']
    search_fields = ['code', 'name']
    
    def get_permissions(self):
        if self.action in ['create', 'update', 'partial_update', 'destroy']:
            return [IsAuthenticated(), IsAccountant()]
        return [IsAuthenticated()]


class GLAccountViewSet(viewsets.ModelViewSet):
    """
    API endpoint for GL Accounts.
    Admin and accountants can manage GL accounts, other users can view them.
    """
    queryset = GLAccount.objects.all()
    serializer_class = GLAccountSerializer
    filter_backends = [DjangoFilterBackend, filters.SearchFilter]
    filterset_fields = ['is_active', 'type', 'account_class', 'level', 'allow_posting']
    search_fields = ['code', 'name', 'description']
    
    def get_permissions(self):
        if self.action in ['create', 'update', 'partial_update', 'destroy']:
            return [IsAuthenticated(), IsAccountant()]
        return [IsAuthenticated()]
    
    @action(detail=False, methods=['get'])
    def by_class(self, request):
        """Get accounts grouped by class"""
        accounts = self.get_queryset()
        by_class = {}
        for account in accounts:
            class_key = account.account_class
            if class_key not in by_class:
                by_class[class_key] = []
            by_class[class_key].append(self.get_serializer(account).data)
        
        return Response(by_class)
    
    @action(detail=False, methods=['get'], url_path='expense-accounts')
    def expense_accounts(self, request):
        """Get expense accounts (class 6) that allow posting"""
        accounts = self.get_queryset().filter(account_class='6', allow_posting=True)
        logger.info("Expense accounts endpoint called - returning %d accounts", accounts.count())
        logger.info("Current URL path: %s", request.path)
        serializer = self.get_serializer(accounts, many=True)
        # Always return a 200 response with the serialized data (empty list if no accounts found)
        return Response(serializer.data, status=status.HTTP_200_OK)
    
    @action(detail=False, methods=['get'])
    def hierarchy(self, request):
        """Get accounts in a hierarchical structure"""
        # Get root-level accounts (no parent)
        root_accounts = GLAccount.objects.filter(parent_account__isnull=True)
        
        def build_hierarchy(account):
            children = GLAccount.objects.filter(parent_account=account)
            serialized = self.get_serializer(account).data
            if children:
                serialized['children'] = [build_hierarchy(child) for child in children]
            return serialized
        
        result = [build_hierarchy(account) for account in root_accounts]
        return Response(result)


class VATRateViewSet(viewsets.ModelViewSet):
    """
    API endpoint for VAT rates.
    Admin and accountants can manage VAT rates, other users can view them.
    """
    queryset = VATRate.objects.all()
    serializer_class = VATRateSerializer
    filter_backends = [DjangoFilterBackend, filters.SearchFilter]
    filterset_fields = ['is_active', 'country', 'is_default', 'is_reduced', 'is_exempt']
    search_fields = ['code', 'name', 'description']
    
    def get_permissions(self):
        if self.action in ['create', 'update', 'partial_update', 'destroy']:
            return [IsAuthenticated(), IsAccountant()]
        return [IsAuthenticated()]
    
    @action(detail=False, methods=['get'])
    def default(self, request):
        """Get the default VAT rate"""
        try:
            default_vat = VATRate.objects.get(is_default=True)
            return Response(self.get_serializer(default_vat).data)
        except VATRate.DoesNotExist:
            return Response({"error": "No default VAT rate found"}, status=status.HTTP_404_NOT_FOUND)


class CompanyViewSet(viewsets.ModelViewSet):
    """
    API endpoint for company information.
    Admin and managers can update company info, all authenticated users can view it.
    """
    queryset = Company.objects.all()
    serializer_class = CompanySerializer
    filter_backends = [DjangoFilterBackend, filters.SearchFilter]
    filterset_fields = ['is_active']
    search_fields = ['code', 'name', 'legal_name', 'tax_id', 'vat_number']
    
    def get_permissions(self):
        if self.action in ['create', 'update', 'partial_update', 'destroy']:
            return [IsAuthenticated(), IsManager()]
        return [IsAuthenticated()]
    
    @action(detail=False, methods=['get'])
    def default(self, request):
        """Get the first active company as the default"""
        try:
            default_company = Company.objects.filter(is_active=True).first()
            if default_company:
                return Response(self.get_serializer(default_company).data)
            return Response({"error": "No active company found"}, status=status.HTTP_404_NOT_FOUND)
        except Exception as e:
            return Response({"error": str(e)}, status=status.HTTP_500_INTERNAL_SERVER_ERROR)


class CompanyContactViewSet(viewsets.ModelViewSet):
    """
    API endpoint for company contacts.
    """
    serializer_class = CompanyContactSerializer
    filter_backends = [DjangoFilterBackend, filters.SearchFilter]
    filterset_fields = ['company', 'is_primary']
    search_fields = ['first_name', 'last_name', 'email', 'phone']
    
    def get_queryset(self):
        queryset = CompanyContact.objects.all()
        
        # Check if we have a company_code in the URL path
        company_code = self.kwargs.get('company_code')
        if company_code:
            queryset = queryset.filter(company__code=company_code)
            
        return queryset
    
    def get_permissions(self):
        if self.action in ['create', 'update', 'partial_update', 'destroy']:
            return [IsAuthenticated(), IsManager()]
        return [IsAuthenticated()]
    
    def perform_create(self, serializer):
        company_code = self.kwargs.get('company_code')
        if company_code:
            try:
                company = Company.objects.get(code=company_code)
                serializer.save(company=company)
            except Company.DoesNotExist:
                raise NotFound(f"Company with code {company_code} not found")
        else:
            serializer.save()
            
    @action(detail=False, methods=['get'])
    def by_company(self, request):
        """Get contacts grouped by company"""
        company_code = request.query_params.get('company_code')
        if company_code:
            contacts = CompanyContact.objects.filter(company__code=company_code)
            return Response(self.get_serializer(contacts, many=True).data)
        return Response({"error": "Company code is required"}, status=status.HTTP_400_BAD_REQUEST)
    
    @action(detail=True, methods=['post'])
    def set_primary(self, request, pk=None):
        """Set this contact as the primary contact for the company"""
        contact = self.get_object()
        company = contact.company
        
        if company:
            contact.is_primary = True
            contact.save()
            # Update company reference
            company.default_contact_id = str(contact.id)
            company.save()
            
            # Set all other contacts to not primary
            company.contacts.exclude(id=contact.id).update(is_primary=False)
            
            return Response({"status": "primary contact set successfully"})
        
        return Response({"error": "Contact is not associated with a company"}, 
                        status=status.HTTP_400_BAD_REQUEST)


class CompanyBankAccountViewSet(viewsets.ModelViewSet):
    """
    API endpoint for company bank accounts.
    """
    serializer_class = CompanyBankAccountSerializer
    filter_backends = [DjangoFilterBackend, filters.SearchFilter]
    filterset_fields = ['company', 'is_default_account', 'is_active', 'currency']
    search_fields = ['code', 'name', 'account_number', 'bank_name']
    lookup_field = 'code'
    
    def get_queryset(self):
        queryset = CompanyBankAccount.objects.all()
        
        # Check if we have a company_code in the URL path
        company_code = self.kwargs.get('company_code')
        if company_code:
            queryset = queryset.filter(company__code=company_code)
            
        return queryset
    
    def get_permissions(self):
        if self.action in ['create', 'update', 'partial_update', 'destroy']:
            return [IsAuthenticated(), IsManager()]
        return [IsAuthenticated()]
        
    def perform_create(self, serializer):
        company_code = self.kwargs.get('company_code')
        if company_code:
            try:
                company = Company.objects.get(code=company_code)
                serializer.save(company=company)
            except Company.DoesNotExist:
                raise NotFound(f"Company with code {company_code} not found")
        else:
            serializer.save()
    
    @action(detail=False, methods=['get'])
    def by_company(self, request):
        """Get bank accounts for a specific company"""
        company_code = request.query_params.get('company_code')
        if company_code:
            accounts = CompanyBankAccount.objects.filter(company__code=company_code)
            return Response(self.get_serializer(accounts, many=True).data)
        return Response({"error": "Company code is required"}, status=status.HTTP_400_BAD_REQUEST)
    
    @action(detail=True, methods=['post'])
    def set_default(self, request, pk=None):
        """Set this bank account as the default for the company"""
        bank_account = self.get_object()
        company = bank_account.company
        
        if company:
            # Default per currency (see CompanyBankAccount.save)
            bank_account.is_default_account = True
            bank_account.save()
            company.bank_accounts.filter(currency=bank_account.currency).exclude(
                code=bank_account.code).update(is_default_account=False)

            return Response({"status": "default bank account set successfully"})
        
        return Response({"error": "Bank account is not associated with a company"}, 
                        status=status.HTTP_400_BAD_REQUEST)


class SupplierViewSet(viewsets.ModelViewSet):
    """
    API endpoint for suppliers.
    """
    serializer_class = SupplierSerializer
    filter_backends = [DjangoFilterBackend, filters.SearchFilter]
    filterset_fields = ['is_active', 'currency', 'category', 'industry']
    search_fields = ['code', 'legal_name', 'vat_number']
    
    def get_queryset(self):
        return Supplier.objects.all()
    
    def get_permissions(self):
        if self.action in ['create', 'update', 'partial_update', 'destroy']:
            return [IsAuthenticated(), IsAssistant()]
        return [IsAuthenticated()]


class SupplierContactViewSet(viewsets.ModelViewSet):
    """
    API endpoint for supplier contacts.
    """
    serializer_class = SupplierContactSerializer
    filter_backends = [DjangoFilterBackend, filters.SearchFilter]
    filterset_fields = ['supplier', 'is_primary', 'is_active']
    search_fields = ['first_name', 'last_name', 'email', 'phone']
    
    def get_queryset(self):
        queryset = SupplierContact.objects.all()
        
        # Check if we have a supplier_code in the URL path
        supplier_code = self.kwargs.get('supplier_code')
        if supplier_code:
            queryset = queryset.filter(supplier__code=supplier_code)
            
        return queryset
    
    def get_permissions(self):
        if self.action in ['create', 'update', 'partial_update', 'destroy']:
            return [IsAuthenticated(), IsAssistant()]
        return [IsAuthenticated()]
    
    def perform_create(self, serializer):
        supplier_code = self.kwargs.get('supplier_code')
        if supplier_code:
            try:
                supplier = Supplier.objects.get(code=supplier_code)
                serializer.save(supplier=supplier)
            except Supplier.DoesNotExist:
                raise NotFound(f"Supplier with code {supplier_code} not found")
        else:
            serializer.save()
    
    @action(detail=False, methods=['get'])
    def by_supplier(self, request):
        """Get contacts for a specific supplier"""
        supplier_code = request.query_params.get('supplier_code')
        if supplier_code:
            contacts = SupplierContact.objects.filter(supplier__code=supplier_code)
            return Response(self.get_serializer(contacts, many=True).data)
        return Response({"error": "Supplier code is required"}, status=status.HTTP_400_BAD_REQUEST)
    
    @action(detail=True, methods=['post'])
    def set_primary(self, request, pk=None):
        """Set this contact as the primary contact for the supplier"""
        contact = self.get_object()
        supplier = contact.supplier
        
        if supplier:
            contact.is_primary = True
            contact.save()
            # Update supplier reference
            supplier.default_contact_id = str(contact.id)
            supplier.save()
            
            # Set all other contacts to not primary
            supplier.contacts.exclude(id=contact.id).update(is_primary=False)
            
            return Response({"status": "primary contact set successfully"})
        
        return Response({"error": "Contact is not associated with a supplier"}, 
                        status=status.HTTP_400_BAD_REQUEST)


class SupplierBankAccountViewSet(viewsets.ModelViewSet):
    """
    API endpoint for supplier bank accounts.
    """
    serializer_class = SupplierBankAccountSerializer
    filter_backends = [DjangoFilterBackend, filters.SearchFilter]
    filterset_fields = ['supplier', 'is_default', 'is_active', 'currency']
    search_fields = ['account_name', 'account_number', 'bank_name', 'swift_code', 'iban']
    
    def get_queryset(self):
        queryset = SupplierBankAccount.objects.all()
        
        # Check if we have a supplier_code in the URL path
        supplier_code = self.kwargs.get('supplier_code')
        if supplier_code:
            queryset = queryset.filter(supplier__code=supplier_code)
            
        return queryset
    
    def get_permissions(self):
        if self.action in ['create', 'update', 'partial_update', 'destroy']:
            return [IsAuthenticated(), IsAssistant()]
        return [IsAuthenticated()]
    
    def perform_create(self, serializer):
        supplier_code = self.kwargs.get('supplier_code')
        if supplier_code:
            try:
                supplier = Supplier.objects.get(code=supplier_code)
                serializer.save(supplier=supplier)
            except Supplier.DoesNotExist:
                raise NotFound(f"Supplier with code {supplier_code} not found")
        else:
            serializer.save()
    
    @action(detail=False, methods=['get'])
    def by_supplier(self, request):
        """Get bank accounts for a specific supplier"""
        supplier_code = request.query_params.get('supplier_code')
        if supplier_code:
            accounts = SupplierBankAccount.objects.filter(supplier__code=supplier_code)
            return Response(self.get_serializer(accounts, many=True).data)
        return Response({"error": "Supplier code is required"}, status=status.HTTP_400_BAD_REQUEST)
    
    @action(detail=True, methods=['post'])
    def set_default(self, request, pk=None):
        """Set this bank account as the default for the supplier"""
        bank_account = self.get_object()
        supplier = bank_account.supplier
        
        if supplier:
            bank_account.is_default = True
            bank_account.save()
            # Update supplier reference
            supplier.default_bank_account_id = str(bank_account.id)
            supplier.save()
            
            # Set all other bank accounts to not default
            supplier.bank_accounts.exclude(id=bank_account.id).update(is_default=False)
            
            return Response({"status": "default bank account set successfully"})
        
        return Response({"error": "Bank account is not associated with a supplier"}, 
                        status=status.HTTP_400_BAD_REQUEST)


class ArticleViewSet(viewsets.ModelViewSet):
    """
    API endpoint for articles (products and services).
    """
    serializer_class = ArticleSerializer
    filter_backends = [DjangoFilterBackend, filters.SearchFilter]
    filterset_fields = ['is_active', 'type', 'currency', 'default_vat']
    search_fields = ['code', 'name', 'description']
    
    def get_queryset(self):
        return Article.objects.all()
    
    def get_permissions(self):
        if self.action in ['create', 'update', 'partial_update', 'destroy']:
            return [IsAuthenticated(), IsAssistant()]
        return [IsAuthenticated()]
    
    @action(detail=False, methods=['get'])
    def by_type(self, request):
        """Get articles grouped by type"""
        article_type = request.query_params.get('type')
        if article_type:
            articles = Article.objects.filter(type=article_type, is_active=True)
            return Response(self.get_serializer(articles, many=True).data)
        
        # If no type provided, return all grouped by type
        by_type = {}
        for article_type, _ in Article.TYPE_CHOICES:
            by_type[article_type] = self.get_serializer(
                Article.objects.filter(type=article_type, is_active=True), 
                many=True
            ).data
        
        return Response(by_type)


class InvoiceViewSet(viewsets.ModelViewSet):
    """
    API endpoint for invoices with FSM transitions.
    """
    serializer_class = InvoiceSerializer
    permission_classes = [IsAuthenticated, InvoicePermission]
    filter_backends = [DjangoFilterBackend, filters.SearchFilter]
    filterset_fields = ['status', 'currency', 'code_tiers']
    search_fields = ['invoice_number', 'code_tiers']
    parser_classes = [MultiPartParser, FormParser, JSONParser]
    
    def get_queryset(self):
        user = self.request.user
        
        # Admin gets all invoices
        if user.is_superuser:
            return Invoice.objects.all()
            
        # Role-based filtering
        if user.groups.filter(name='assistant').exists():
            # Assistants only see their own draft invoices
            return Invoice.objects.filter(created_by=user)
        elif user.groups.filter(name__in=['accountant', 'manager', 'treasury']).exists():
            # Other roles see all invoices with appropriate status
            return Invoice.objects.all()
        
        # Default to empty queryset
        return Invoice.objects.none()
    
    def create(self, request, *args, **kwargs):
        # Build payload dict from form data and files
        payload = {}
        for key in request.data:
            payload[key] = request.data.get(key)
        for file_key in request.FILES:
            payload[file_key] = request.FILES.get(file_key)
        # Parse 'lines' field if it's a JSON string
        if 'lines' in payload and isinstance(payload['lines'], str):
            try:
                payload['lines'] = json.loads(payload['lines'])
            except json.JSONDecodeError:
                return Response(
                    {'lines': ['Invalid JSON format for invoice lines']},
                    status=status.HTTP_400_BAD_REQUEST
                )
        serializer = self.get_serializer(data=payload)
        serializer.is_valid(raise_exception=True)
        self.perform_create(serializer)
        headers = self.get_success_headers(serializer.data)
        return Response(serializer.data, status=status.HTTP_201_CREATED, headers=headers)
    
    def perform_create(self, serializer):
        instance = serializer.save(created_by=self.request.user)
        
        # NOTE: We're removing this notification call because it creates a duplicate.
        # The notification is already being created by both:
        # 1. Invoice post_save signal in notifications/signals.py 
        # 2. InvoiceSerializer.create method
        # 
        # Leaving this commented out for reference:
        # DBNotificationService.create_notification(
        #    user_id=self.request.user.id,
        #    content=f"Invoice {instance.invoice_number} created by {self.request.user.get_username()}",
        #    notification_type='invoice',
        #    reference_id=str(instance.id),
        #    payload={"invoice_id": str(instance.id), "action": "created"}
        # )
    
    @action(detail=True, methods=['patch'])
    def validate(self, request, pk=None):
        """
        Validate an invoice - transition from draft to validated.
        Only accountants can perform this action.
        """
        invoice = self.get_object()
        serializer = ValidateInvoiceSerializer(data=request.data)
        
        if serializer.is_valid():
            try:
                invoice.validate(request.user)
                invoice.save()
                return Response({'status': 'invoice validated'}, status=status.HTTP_200_OK)
            except Exception as e:
                return Response({'error': str(e)}, status=status.HTTP_400_BAD_REQUEST)
        return Response(serializer.errors, status=status.HTTP_400_BAD_REQUEST)
    
    @action(detail=True, methods=['patch'])
    def approve(self, request, pk=None):
        """
        Approve an invoice - transition from validated to approved.
        Only managers can perform this action.
        """
        invoice = self.get_object()
        serializer = ApproveInvoiceSerializer(data=request.data)
        
        if serializer.is_valid():
            try:
                invoice.approve(request.user)
                invoice.save()
                return Response({'status': 'invoice approved'}, status=status.HTTP_200_OK)
            except Exception as e:
                return Response({'error': str(e)}, status=status.HTTP_400_BAD_REQUEST)
        return Response(serializer.errors, status=status.HTTP_400_BAD_REQUEST)
    
    @action(detail=True, methods=['patch'])
    def send_back(self, request, pk=None):
        """
        Send back an invoice to draft - transition from validated to draft.
        Only accountants can perform this action.
        """
        invoice = self.get_object()
        try:
            invoice.send_back(request.user)
            invoice.save()
            return Response({'status': 'invoice sent back to draft'}, status=status.HTTP_200_OK)
        except Exception as e:
            return Response({'error': str(e)}, status=status.HTTP_400_BAD_REQUEST)
    
    @action(detail=True, methods=['patch'])
    def mark_paid_partial(self, request, pk=None):
        """
        Mark an invoice as partially paid.
        Only treasury can perform this action.
        
        Requires payment information in the request body:
        {
            "payment_date": "YYYY-MM-DD",
            "payment_method": "bank_transfer|credit_card|check|cash|other",
            "reference_number": "Optional reference number",
            "amount": 100.00,
            "notes": "Optional notes"
        }
        """
        invoice = self.get_object()
        
        # Validate payment information
        required_fields = ['payment_date', 'payment_method', 'amount']
        for field in required_fields:
            if field not in request.data:
                return Response(
                    {'error': f'Missing required field: {field}'},
                    status=status.HTTP_400_BAD_REQUEST
                )
        
        try:
            with transaction.atomic():
                # Get payment amount
                payment_amount = float(request.data['amount'])
                
                # Create payment record
                payment_record = PaymentRecord.objects.create(
                    invoice=invoice,
                    payment_date=request.data['payment_date'],
                    payment_method=request.data['payment_method'],
                    reference_number=request.data.get('reference_number', ''),
                    amount=payment_amount,
                    notes=request.data.get('notes', ''),
                    created_by=request.user
                )
                
                # Update invoice status
                invoice.mark_paid_partial(request.user)
                
                # Update remaining amount (deduct payment amount)
                if invoice.remaining_amount > payment_amount:
                    invoice.remaining_amount -= payment_amount
                else:
                    invoice.remaining_amount = 0
                    # If nothing remains, mark as fully paid
                    if invoice.status == 'paid_partial':
                        invoice.mark_paid_full(request.user)
                        
                invoice.save()
                
                return Response({
                    'status': 'invoice marked as partially paid',
                    'payment_id': str(payment_record.id),
                    'remaining_amount': invoice.remaining_amount
                }, status=status.HTTP_200_OK)
        except Exception as e:
            return Response({'error': str(e)}, status=status.HTTP_400_BAD_REQUEST)
    
    @action(detail=True, methods=['patch'])
    def mark_paid_full(self, request, pk=None):
        """
        Mark an invoice as fully paid.
        Only treasury can perform this action.
        
        Requires payment information in the request body:
        {
            "payment_date": "YYYY-MM-DD",
            "payment_method": "bank_transfer|credit_card|check|cash|other", 
            "reference_number": "Optional reference number",
            "amount": 100.00,
            "notes": "Optional notes"
        }
        """
        invoice = self.get_object()
        
        # Validate payment information
        required_fields = ['payment_date', 'payment_method', 'amount']
        for field in required_fields:
            if field not in request.data:
                return Response(
                    {'error': f'Missing required field: {field}'},
                    status=status.HTTP_400_BAD_REQUEST
                )
        
        try:
            # Create payment record
            payment_record = PaymentRecord.objects.create(
                invoice=invoice,
                payment_date=request.data['payment_date'],
                payment_method=request.data['payment_method'],
                reference_number=request.data.get('reference_number', ''),
                amount=request.data['amount'],
                notes=request.data.get('notes', ''),
                created_by=request.user
            )
            
            # Update invoice status
            invoice.mark_paid_full(request.user)
            
            # Set remaining amount to zero since it's fully paid
            invoice.remaining_amount = 0
            invoice.save()
            
            return Response({
                'status': 'invoice marked as fully paid',
                'payment_id': str(payment_record.id)
            }, status=status.HTTP_200_OK)
        except Exception as e:
            return Response({'error': str(e)}, status=status.HTTP_400_BAD_REQUEST)
    
    @action(detail=True, methods=['patch'])
    def post(self, request, pk=None):
        """
        Post an invoice or its payment to the accounting system.
        
        This endpoint generates the appropriate accounting export files based on
        the invoice's current status:
        
        1. For approved invoices: Generates invoice recognition files (liability)
           and changes the status to 'liability_posted'.
        
        2. For fully paid invoices: Generates payment record files and changes
           the status to 'payment_posted'.
        
        Only accountants can perform this action.
        """
        invoice = self.get_object()
        serializer = PostInvoiceSerializer(data=request.data)

        if serializer.is_valid():
            try:
                # Different handling based on invoice status
                if invoice.status == 'approved':
                    # First posting: the liability is recognised in Hypersoft.
                    # Transition first (the entry generator only works on posted
                    # invoices), write the Hypersoft file, roll everything back on failure.
                    with transaction.atomic():
                        invoice.post_liability(request.user)
                        invoice.save()
                        success, file_paths, documents = export_invoice_liability(invoice, request.user)
                        if not success:
                            raise RuntimeError('Failed to generate the Hypersoft entries file for the invoice')

                    return Response({
                        'status': 'success',
                        'message': f'Invoice {invoice.invoice_number} liability exported to accounting system',
                        'details': {
                            'invoice_number': invoice.invoice_number,
                            'supplier_code': invoice.code_tiers,
                            'amount': invoice.total_ttc,
                            'currency': invoice.currency.code,
                            'files_created': [os.path.basename(path) for path in file_paths],
                            'documents_created': [str(doc.id) for doc in documents] if documents else [],
                            'posting_type': 'First posting (liability recognition)',
                            'new_status': 'liability_posted'
                        }
                    }, status=status.HTTP_200_OK)
                    
                elif invoice.status == 'paid_full':
                    # Second posting: the payment(s) recorded manually on the invoice are
                    # exported to Hypersoft and the invoice becomes payment_posted.
                    with transaction.atomic():
                        invoice.post_payment(request.user)
                        invoice.save()
                        success, file_paths, documents = export_invoice_payment(invoice, request.user)
                        if not success:
                            raise RuntimeError('Failed to generate the Hypersoft entries file for the payment')
                    
                    # Count how many payment records were exported
                    automatic_payments_count = invoice.payments.count()
                    manual_payments_count = invoice.manual_payments.count()
                    total_payments_count = automatic_payments_count + manual_payments_count
                    
                    return Response({
                        'status': 'success',
                        'message': f'Payment data for invoice {invoice.invoice_number} exported to accounting system',
                        'details': {
                            'invoice_number': invoice.invoice_number,
                            'supplier_code': invoice.code_tiers, 
                            'total_amount': invoice.total_ttc,
                            'currency': invoice.currency.code,
                            'payments_exported': total_payments_count,
                            'automatic_payments': automatic_payments_count,
                            'manual_payments': manual_payments_count,
                            'files_created': [os.path.basename(path) for path in file_paths],
                            'documents_created': [str(doc.id) for doc in documents] if documents else [],
                            'invoice_status': 'payment_posted',
                            'posting_type': 'Second posting (payment recording)'
                        }
                    }, status=status.HTTP_200_OK)
                    
                else:
                    return Response({
                        'status': 'error',
                        'message': 'Invoice must be approved or fully paid to export to accounting',
                        'details': {
                            'invoice_number': invoice.invoice_number,
                            'current_status': invoice.status,
                            'allowed_statuses': ['approved', 'paid_full']
                        }
                    }, status=status.HTTP_400_BAD_REQUEST)
                    
            except Exception as e:
                return Response({
                    'status': 'error',
                    'message': str(e),
                    'details': {
                        'invoice_number': invoice.invoice_number,
                        'current_status': invoice.status
                    }
                }, status=status.HTTP_400_BAD_REQUEST)
            
        return Response({
            'status': 'error',
            'message': 'Invalid request data',
            'details': serializer.errors
        }, status=status.HTTP_400_BAD_REQUEST)

    @action(detail=True, methods=['get'])
    def download(self, request, pk=None):
        """
        Download the invoice document
        """
        invoice = self.get_object()
        
        if not invoice.document_url:
            return Response(
                {"error": "No document attached to this invoice"},
                status=status.HTTP_404_NOT_FOUND
            )
        
        # Get file path
        file_path = invoice.document_url.path
        
        # Determine content type
        content_type, _ = mimetypes.guess_type(file_path)
        if not content_type:
            content_type = 'application/octet-stream'
        
        # Get the filename
        file_name = os.path.basename(file_path)
        
        # Create response with file content
        with open(file_path, 'rb') as file:
            response = HttpResponse(file.read(), content_type=content_type)
            response['Content-Disposition'] = f'attachment; filename="{file_name}"'
            return response

    @action(detail=True, methods=['get'])
    def payment_history(self, request, pk=None):
        """
        Get payment history for an invoice.
        Returns both automatic payments from payment batches and manual payment records.
        """
        invoice = self.get_object()
        
        # Get automatic payments from payment batches
        payment_lines = PaymentLine.objects.filter(invoice=invoice)
        payment_line_data = PaymentLineSerializer(payment_lines, many=True).data
        
        # Get manual payment records
        payment_records = PaymentRecord.objects.filter(invoice=invoice)
        payment_record_data = PaymentRecordSerializer(payment_records, many=True).data
        
        # Calculate totals correctly
        total_automatic = sum(pl.amount_applied for pl in payment_lines)
        total_manual = sum(pr.amount for pr in payment_records)
        total_paid = total_automatic + total_manual
        
        return Response({
            'automatic_payments': payment_line_data,
            'manual_payments': payment_record_data,
            'total_paid': total_paid,
            'remaining_amount': invoice.remaining_amount,
            'currency_code': invoice.currency.code
        })

    def perform_update(self, serializer):
        instance = self.get_object()
        old_status = instance.status
        updated_instance = serializer.save()
        
        # If status changed, use the status change notification
        if old_status != updated_instance.status:
            send_invoice_status_notification(updated_instance, old_status, str(self.request.user.id))
        else:
            # If no status change, send general update notification
            payload = {
                "invoice_id": str(updated_instance.id),
                "invoice_number": updated_instance.invoice_number,
                "supplier_name": updated_instance.code_tiers,
                "status": updated_instance.status,
                "amount": float(updated_instance.total_ttc),
                "currency": str(updated_instance.currency.code),
                "invoice_date": updated_instance.invoice_date.strftime("%Y-%m-%d"),
                "action": "updated",
                "updated_by": self.request.user.get_username()
            }
            
            # Notify all relevant roles about invoice update
            roles_to_notify = ['assistant', 'accountant', 'manager', 'treasury']
            for role in roles_to_notify:
                send_notification_to_role(role, 'invoice-updated', f"Facture {updated_instance.invoice_number} modifiée par {self.request.user.get_username()}", notification_type='invoice', reference_id=str(updated_instance.id), payload=payload)
            # Persist a notification for the user who performed the update
            DBNotificationService.create_notification(
                user_id=self.request.user.id,
                content=f"Facture {updated_instance.invoice_number} modifiée par {self.request.user.get_username()}",
                notification_type='invoice',
                reference_id=str(updated_instance.id),
                payload={"invoice_id": str(updated_instance.id), "action": "updated", "updated_by": self.request.user.get_username()}
            )

    def perform_destroy(self, instance):
        # Prepare notification before deleting the instance
        payload = {
            "invoice_id": str(instance.id),
            "invoice_number": instance.invoice_number,
            "supplier_name": instance.code_tiers,
            "status": instance.status,
            "amount": float(instance.total_ttc),
            "currency": str(instance.currency.code),
            "invoice_date": instance.invoice_date.strftime("%Y-%m-%d"),
            "action": "deleted",
            "deleted_by": self.request.user.get_username()
        }
        
        # Store the ID for notification
        invoice_id = str(instance.id)
        
        # Delete the instance
        instance.delete()
        
        # Notify all relevant roles about invoice deletion
        roles_to_notify = ['assistant', 'accountant', 'manager', 'treasury']
        for role in roles_to_notify:
            send_notification_to_role(role, 'invoice-deleted', f"Facture {payload.get('invoice_number', '')} supprimée par {self.request.user.get_username()}", notification_type='invoice', payload=payload)


class AdvanceViewSet(viewsets.ModelViewSet):
    """
    API endpoint for advances with FSM transitions.
    """
    serializer_class = AdvanceSerializer
    permission_classes = [IsAuthenticated, AdvancePermission]
    filter_backends = [DjangoFilterBackend, filters.SearchFilter]
    filterset_fields = ['status', 'currency', 'code_tiers']
    search_fields = ['reference', 'code_tiers']
    
    def get_queryset(self):
        user = self.request.user
        
        # Prepare base queryset with optimized joins
        queryset = Advance.objects.select_related(
            'currency', 'supplier'
        )
        
        # Admin gets all advances
        if user.is_superuser:
            return queryset
            
        # Role-based filtering
        if user.groups.filter(name__in=['treasury', 'accountant', 'manager']).exists():
            # Treasury, accountants and managers see all advances
            return queryset
        if user.groups.filter(name='assistant').exists():
            # Assistants only see the advances they created
            return queryset.filter(created_by=user)

        # Default to empty queryset
        return Advance.objects.none()
    
    def get_serializer_class(self):
        if self.action == 'retrieve':
            return AdvanceDetailSerializer
        elif self.action == 'apply_to_invoice':
            return ApplyAdvanceSerializer
        return self.serializer_class
    
    def perform_create(self, serializer):
        serializer.save(created_by=self.request.user)
    
    @action(detail=True, methods=['post'])
    def validate(self, request, pk=None):
        """
        Validate an advance (accountant).
        Transitions from draft to validated.
        """
        advance = self.get_object()
        
        try:
            advance.validate(request.user)
            advance.save()
            
            return Response({
                'status': 'advance validated',
                'validated_at': advance.validated_at,
                'validated_by': advance.validated_by.email if advance.validated_by else None
            }, status=status.HTTP_200_OK)
        except Exception as e:
            return Response({'error': str(e)}, status=status.HTTP_400_BAD_REQUEST)
    
    @action(detail=True, methods=['post'])
    def approve(self, request, pk=None):
        """
        Approve an advance (manager).
        Transitions from validated to approved.
        """
        advance = self.get_object()
        
        try:
            advance.approve(request.user)
            advance.save()
            
            return Response({
                'status': 'advance approved',
                'approved_at': advance.approved_at,
                'approved_by': advance.approved_by.email if advance.approved_by else None
            }, status=status.HTTP_200_OK)
        except Exception as e:
            return Response({'error': str(e)}, status=status.HTTP_400_BAD_REQUEST)
    
    @action(detail=True, methods=['post'])
    def post(self, request, pk=None):
        """
        Post an advance to accounting (accountant).
        Transitions from approved to posted.
        
        This endpoint:
        1. Changes the status to 'posted'
        2. Generates accounting export files (FACTURE_HDR.csv and FACTURE_LIG.csv)
           with the supplier advance using account 4091
        """
        advance = self.get_object()

        try:
            with transaction.atomic():
                advance.post(request.user)
                advance.save()
                logger.info(f"Advance {advance.reference} status changed to posted")
                success, file_paths, documents = export_advance(advance, request.user)
                if not success:
                    raise RuntimeError('Failed to generate the Hypersoft entries file for the advance')
            
            # Return success response with details about the generated files
            return Response({
                'status': 'advance posted',
                'posted_at': advance.posted_at,
                'posted_by': advance.posted_by.email if advance.posted_by else None,
                'details': {
                    'files_created': [os.path.basename(path) for path in file_paths],
                    'documents_created': [str(doc.id) for doc in documents] if documents else []
                }
            }, status=status.HTTP_200_OK)
        except Exception as e:
            logger.error(f"Error posting advance: {str(e)}", exc_info=True)
            return Response({'error': str(e)}, status=status.HTTP_400_BAD_REQUEST)
    
    @action(detail=True, methods=['post'])
    def send_back(self, request, pk=None):
        """
        Send an advance back to draft (accountant).
        Transitions from validated to draft.
        """
        advance = self.get_object()
        
        try:
            advance.send_back(request.user)
            advance.save()
            
            return Response({'status': 'advance sent back to draft'}, status=status.HTTP_200_OK)
        except Exception as e:
            return Response({'error': str(e)}, status=status.HTTP_400_BAD_REQUEST)
    
    @action(detail=True, methods=['post'])
    def apply_to_invoice(self, request, pk=None):
        """
        Apply an advance to an invoice.
        Only treasury can perform this action.
        """
        advance = self.get_object()
        
        # Check if advance is in posted or applied status
        if advance.status not in ['posted', 'applied']:
            return Response(
                {'error': _('Can only apply posted or applied advances to invoices')},
                status=status.HTTP_400_BAD_REQUEST
            )
        
        serializer = self.get_serializer(
            data=request.data,
            context={'advance': advance}
        )
        
        if serializer.is_valid():
            payment_line = serializer.save()
            
            # Return success response
            return Response(
                {
                    'message': _('Advance applied successfully'),
                    'advance_remaining': advance.remaining_amount,
                    'payment_line_id': str(payment_line.id)
                },
                status=status.HTTP_200_OK
            )
        
        return Response(serializer.errors, status=status.HTTP_400_BAD_REQUEST)
    
    @action(detail=True, methods=['post'])
    def mark_cleared(self, request, pk=None):
        """
        Mark advance as cleared - transition from posted/applied to cleared.
        Only treasury can perform this action.
        """
        advance = self.get_object()
        
        try:
            advance.mark_cleared(request.user)
            advance.save()
            
            return Response({'status': 'advance marked as cleared'}, status=status.HTTP_200_OK)
        except Exception as e:
            return Response({'error': str(e)}, status=status.HTTP_400_BAD_REQUEST)
    
    @action(detail=True, methods=['get'])
    def eligible_invoices(self, request, pk=None):
        """
        Get list of invoices eligible for advance application.
        """
        advance = self.get_object()
        
        # Get supplier's invoices in appropriate status
        eligible_invoices = Invoice.objects.filter(
            supplier=advance.supplier,
            status__in=['approved', 'liability_posted', 'paid_partial'],
            currency=advance.currency  # Only invoices in same currency
        ).exclude(
            remaining_amount=0
        ).select_related('currency').order_by('-invoice_date')
        
        # Format response
        invoice_data = [{
            'id': str(invoice.id),
            'invoice_number': invoice.invoice_number,
            'invoice_date': invoice.invoice_date,
            'total_amount': invoice.total_ttc,
            'remaining_amount': invoice.remaining_amount,
            'currency': invoice.currency.code,
            'status': invoice.status
        } for invoice in eligible_invoices]
        
        return Response(invoice_data, status=status.HTTP_200_OK)
        
    @action(detail=False, methods=['get'])
    def by_supplier(self, request):
        """Get advances filtered by supplier"""
        supplier_code = request.query_params.get('supplier_code')
        if not supplier_code:
            return Response(
                {'error': _('Supplier code is required')},
                status=status.HTTP_400_BAD_REQUEST
            )
            
        advances = Advance.objects.filter(
            code_tiers=supplier_code,
            status__in=['draft', 'validated', 'approved', 'posted', 'applied']  # All non-cleared advances
        ).select_related('currency')
        
        serializer = self.get_serializer(advances, many=True)
        return Response(serializer.data)
    
    @action(detail=False, methods=['get'])
    def stats(self, request):
        """Get advance statistics"""
        # Get counts by status
        status_counts = dict(
            Advance.objects.values('status')
            .annotate(count=Count('id'))
            .values_list('status', 'count')
        )
        
        # Get total amount by currency
        currency_totals = (
            Advance.objects.values('currency__code')
            .annotate(
                total_amount=Sum('amount'),
                total_remaining=Sum('remaining_amount')
            )
            .order_by('currency__code')
        )
        
        # Format the response
        stats = {
            'status_counts': {
                'draft': status_counts.get('draft', 0),
                'validated': status_counts.get('validated', 0),
                'approved': status_counts.get('approved', 0),
                'posted': status_counts.get('posted', 0),
                'applied': status_counts.get('applied', 0),
                'cleared': status_counts.get('cleared', 0),
                'total': sum(status_counts.values())
            },
            'currency_totals': [
                {
                    'currency': item['currency__code'],
                    'total_amount': item['total_amount'],
                    'total_remaining': item['total_remaining']
                }
                for item in currency_totals
            ]
        }
        
        return Response(stats)


class PaymentBatchViewSet(viewsets.ModelViewSet):
    """
    API endpoint for payment batches with FSM transitions.
    """
    serializer_class = PaymentBatchSerializer
    permission_classes = [IsAuthenticated, PaymentBatchPermission]
    filter_backends = [DjangoFilterBackend, filters.SearchFilter]
    filterset_fields = ['status', 'currency', 'code_tiers', 'type']
    search_fields = ['id', 'code_tiers']
    
    def get_queryset(self):
        user = self.request.user
        
        # Prepare base queryset with optimized joins for related bank accounts
        queryset = PaymentBatch.objects.select_related(
            'currency', 'company_bank_account', 'supplier_bank_account'
        )
        
        # Admin gets all payment batches
        if user.is_superuser:
            return queryset
            
        # Role-based filtering: treasury works on batches, accountants post them,
        # managers follow them (read-only through the permission class)
        if user.groups.filter(name__in=['treasury', 'accountant', 'manager']).exists():
            return queryset

        # Default to empty queryset
        return PaymentBatch.objects.none()
    
    def get_serializer_class(self):
        if self.action == 'retrieve':
            return PaymentBatchDetailSerializer
        return self.serializer_class
    
    def perform_create(self, serializer):
        serializer.save(created_by=self.request.user)
    
    @action(detail=True, methods=['post'])
    def add_invoice(self, request, pk=None):
        """
        Add an invoice to a payment batch.
        Only treasury can perform this action.
        """
        payment_batch = self.get_object()
        
        # Check if payment batch is in pending status
        if payment_batch.status != 'pending':
            return Response(
                {'error': _('Can only add invoices to pending payment batches')},
                status=status.HTTP_400_BAD_REQUEST
            )
        
        serializer = AddInvoiceToPaymentSerializer(
            data=request.data,
            context={'payment_batch': payment_batch}
        )
        
        if serializer.is_valid():
            payment_line = serializer.save()
            
            # Update total amount, invoice count and type of the payment batch
            total_amount = payment_batch.lines.aggregate(sum=models.Sum('amount_applied'))['sum'] or 0
            payment_batch.total_amount = total_amount
            payment_batch.invoice_count = payment_batch.lines.count()
            payment_batch.type = 'batch' if payment_batch.invoice_count > 1 else 'single'
            payment_batch.save()
            
            return Response(
                PaymentLineSerializer(payment_line).data,
                status=status.HTTP_201_CREATED
            )
        
        return Response(serializer.errors, status=status.HTTP_400_BAD_REQUEST)
    
    @action(detail=True, methods=['patch'])
    def validate(self, request, pk=None):
        """
        Validate payment batch - transition from pending to validated.
        Only treasury can perform this action.
        """
        payment_batch = self.get_object()
        
        try:
            payment_batch.validate(request.user)
            payment_batch.save()
            
            # Notify users with role-based access
            try:
                from core.notifications import send_notification_to_role
                # Notify treasury and accountants
                payload = {
                    "payment_id": str(payment_batch.id),
                    "supplier_code": payment_batch.code_tiers,
                    "currency": payment_batch.currency.code,
                    "amount": float(payment_batch.total_amount),
                    "action": "validated",
                    "validated_by": request.user.get_username()
                }
                send_notification_to_role('treasury', 'payment-validated', f"Lot de paiement {payment_batch.batch_number or payment_batch.id} validé par {request.user.get_username()}", notification_type='payment', reference_id=str(payment_batch.id), payload=payload)
                send_notification_to_role('accountant', 'payment-validated', f"Lot de paiement {payment_batch.batch_number or payment_batch.id} validé par {request.user.get_username()}", notification_type='payment', reference_id=str(payment_batch.id), payload=payload)
            except Exception as e:
                logger.error(f"Failed to send validation notification: {str(e)}")
            
            return Response({'status': 'payment batch validated'}, status=status.HTTP_200_OK)
        except Exception as e:
            return Response({'error': str(e)}, status=status.HTTP_400_BAD_REQUEST)
    
    @action(detail=True, methods=['patch'])
    def send(self, request, pk=None):
        """
        Send payment batch - transition from validated to sent.
        Only treasury can perform this action.
        """
        payment_batch = self.get_object()
        serializer = SendPaymentSerializer(data=request.data)
        
        if serializer.is_valid():
            try:
                # Update bank account references if provided in the request
                company_bank_id = request.data.get('company_bank_account')
                supplier_bank_id = request.data.get('supplier_bank_account')
                
                # If company bank account ID is provided, set it on the payment batch
                if company_bank_id:
                    try:
                        company_bank = CompanyBankAccount.objects.get(code=company_bank_id)
                        payment_batch.company_bank_account = company_bank
                    except CompanyBankAccount.DoesNotExist:
                        pass
                if payment_batch.company_bank_account is None:
                    payment_batch.company_bank_account = CompanyBankAccount.default_for_currency(payment_batch.currency)
                if payment_batch.company_bank_account is None:
                    return Response(
                        {'error': _("Aucun compte bancaire de l'entreprise en %(currency)s : ajoutez-en un dans Paramètres > Entreprises") % {'currency': payment_batch.currency_id}},
                        status=status.HTTP_400_BAD_REQUEST
                    )
                # A transfer is issued from the account held in the currency of the batch
                if payment_batch.company_bank_account.currency_id != payment_batch.currency_id:
                    return Response(
                        {'error': _("Le compte %(code)s est en %(account_currency)s alors que le lot est en %(currency)s : choisissez un compte dans la devise du lot") % {
                            'code': payment_batch.company_bank_account.code,
                            'account_currency': payment_batch.company_bank_account.currency_id,
                            'currency': payment_batch.currency_id}},
                        status=status.HTTP_400_BAD_REQUEST
                    )

                # If supplier bank account ID is provided, set it on the payment batch
                if supplier_bank_id:
                    try:
                        from .models import SupplierBankAccount
                        supplier_bank = SupplierBankAccount.objects.get(id=supplier_bank_id)
                        payment_batch.supplier_bank_account = supplier_bank
                    except SupplierBankAccount.DoesNotExist:
                        pass
                
                # Process status transition
                payment_batch.send(request.user)
                payment_batch.save()
                
                # Generate PDF payment order with updated bank account info
                generate_payment_order_pdf(payment_batch)
                
                # Notify users with role-based access
                try:
                    from core.notifications import send_notification_to_role
                    # Notify treasury and accountants
                    payload = {
                        "payment_id": str(payment_batch.id),
                        "supplier_code": payment_batch.code_tiers,
                        "currency": payment_batch.currency.code,
                        "amount": float(payment_batch.total_amount),
                        "action": "sent to bank",
                        "sent_by": request.user.get_username()
                    }
                    send_notification_to_role('treasury', 'payment-sent', f"Lot de paiement {payment_batch.batch_number or payment_batch.id} envoyé à la banque par {request.user.get_username()}", notification_type='payment', reference_id=str(payment_batch.id), payload=payload)
                    send_notification_to_role('accountant', 'payment-sent', f"Lot de paiement {payment_batch.batch_number or payment_batch.id} envoyé à la banque par {request.user.get_username()}", notification_type='payment', reference_id=str(payment_batch.id), payload=payload)
                except Exception as e:
                    logger.error(f"Failed to send 'payment sent' notification: {str(e)}")
                
                return Response({'status': 'payment batch sent to bank'}, status=status.HTTP_200_OK)
            except Exception as e:
                return Response({'error': str(e)}, status=status.HTTP_400_BAD_REQUEST)
        
        return Response(serializer.errors, status=status.HTTP_400_BAD_REQUEST)
        
    @action(detail=True, methods=['get'])
    def pdf(self, request, pk=None):
        """
        Generate and return PDF payment order.
        This endpoint accepts company_bank_account and supplier_bank_account query parameters.
        """
        payment_batch = self.get_object()
        
        # Check for bank account parameters in query
        company_bank_id = request.query_params.get('company_bank_account')
        supplier_bank_id = request.query_params.get('supplier_bank_account')
        
        # If company bank account ID is provided, set it on the payment batch
        if company_bank_id:
            try:
                from .models import CompanyBankAccount
                company_bank = CompanyBankAccount.objects.get(code=company_bank_id)
                payment_batch.company_bank_account = company_bank
            except CompanyBankAccount.DoesNotExist:
                pass
        
        # If supplier bank account ID is provided, set it on the payment batch
        if supplier_bank_id:
            try:
                from .models import SupplierBankAccount
                supplier_bank = SupplierBankAccount.objects.get(id=supplier_bank_id)
                payment_batch.supplier_bank_account = supplier_bank
            except SupplierBankAccount.DoesNotExist:
                pass
        
        # Generate the PDF with the current bank account info (including any overrides)
        pdf_buffer = generate_payment_order_pdf(payment_batch)
        
        # Create response with PDF content
        response = HttpResponse(pdf_buffer.getvalue(), content_type='application/pdf')
        response['Content-Disposition'] = f'attachment; filename="payment_order_{payment_batch.id}.pdf"'
        
        return response
    
    @action(detail=True, methods=['get'], url_path='docx')
    def docx(self, request, pk=None):
        """
        Generate and return DOCX payment order.
        This endpoint accepts company_bank_account and supplier_bank_account query parameters.
        """
        payment_batch = self.get_object()
        
        # Check for bank account parameters in query
        company_bank_id = request.query_params.get('company_bank_account')
        supplier_bank_id = request.query_params.get('supplier_bank_account')
        
        # If company bank account ID is provided, set it on the payment batch
        if company_bank_id:
            try:
                from .models import CompanyBankAccount
                company_bank = CompanyBankAccount.objects.get(code=company_bank_id)
                payment_batch.company_bank_account = company_bank
            except CompanyBankAccount.DoesNotExist:
                pass
        
        # If supplier bank account ID is provided, set it on the payment batch
        if supplier_bank_id:
            try:
                from .models import SupplierBankAccount
                supplier_bank = SupplierBankAccount.objects.get(id=supplier_bank_id)
                payment_batch.supplier_bank_account = supplier_bank
            except SupplierBankAccount.DoesNotExist:
                pass
        
        # Import the docx generation function
        try:
            from .utils.payment_order import generate_payment_order_docx
            # Generate the DOCX with the current bank account info (including any overrides)
            docx_buffer = generate_payment_order_docx(payment_batch)
            
            # Create response with DOCX content
            response = HttpResponse(
                docx_buffer.getvalue(),
                content_type='application/vnd.openxmlformats-officedocument.wordprocessingml.document'
            )
            response['Content-Disposition'] = f'attachment; filename="payment_order_{payment_batch.id}.docx"'
            
            return response
        except ImportError:
            return Response(
                {"error": "DOCX generation not available"},
                status=status.HTTP_501_NOT_IMPLEMENTED
            )
        except Exception as e:
            logger.error(f"Failed to generate DOCX for payment batch {payment_batch.id}: {str(e)}")
            return Response(
                {"error": f"Payment order DOCX could not be generated: {str(e)}"},
                status=status.HTTP_500_INTERNAL_SERVER_ERROR
            )

    @action(detail=True, methods=['get'], url_path='existing-pdf')
    def existing_pdf(self, request, pk=None):
        """
        Retrieve an existing PDF payment order without regenerating it.
        Uses the exact same path logic as in the payment_order.py file.
        """
        payment_batch = self.get_object()
        
        # Import the function that generates the PDF path
        try:
            from .utils.payment_order import get_payment_order_path
            # Get the exact same path used when generating the PDF
            pdf_path = get_payment_order_path(payment_batch)
            
            if os.path.exists(pdf_path):
                # Found the file using the original path function
                logger.info(f"Found payment order PDF at path: {pdf_path}")
                with open(pdf_path, 'rb') as f:
                    pdf_content = f.read()
                    
                response = HttpResponse(pdf_content, content_type='application/pdf')
                response['Content-Disposition'] = f'attachment; filename="payment_order_{payment_batch.id}.pdf"'
                return response
        except ImportError:
            logger.warning("Could not import get_payment_order_path, falling back to manual path construction")
        except Exception as e:
            logger.warning(f"Error using get_payment_order_path: {str(e)}")
        
        # Fallback to Document table lookup
        try:
            from documents.models import Document
            batch_ref = payment_batch.batch_number or payment_batch.id
            document = Document.objects.filter(
                document_type='payment_order',
                title__contains=str(batch_ref)
            ).order_by('-created_at').first()
            
            if document and document.file:
                # Return the file from the document record
                logger.info(f"Found payment order PDF in Document table: {document.id}")
                response = HttpResponse(document.file.read(), content_type='application/pdf')
                response['Content-Disposition'] = f'attachment; filename="payment_order_{payment_batch.id}.pdf"'
                return response
        except ImportError:
            logger.info("Document model not available")
        except Exception as e:
            logger.warning(f"Error looking up document in Document table: {str(e)}")
        
        # If not found, generate a new one
        try:
            from .utils.payment_order import generate_payment_order_pdf
            logger.info(f"Generating new payment order PDF for {payment_batch.id}")
            pdf_buffer = generate_payment_order_pdf(payment_batch)
            
            # After generating, try to get from file again (as generate_payment_order_pdf saves to disk)
            from .utils.payment_order import get_payment_order_path
            pdf_path = get_payment_order_path(payment_batch)
            
            if os.path.exists(pdf_path):
                with open(pdf_path, 'rb') as f:
                    pdf_content = f.read()
                
                response = HttpResponse(pdf_content, content_type='application/pdf')
                response['Content-Disposition'] = f'attachment; filename="payment_order_{payment_batch.id}.pdf"'
                return response
            else:
                # Return the buffer content directly if file wasn't saved to disk
                response = HttpResponse(pdf_buffer.getvalue(), content_type='application/pdf')
                response['Content-Disposition'] = f'attachment; filename="payment_order_{payment_batch.id}.pdf"'
                return response
        except Exception as e:
            logger.error(f"Failed to generate PDF for payment batch {payment_batch.id}: {str(e)}")
            return Response(
                {"error": f"Payment order PDF not found and could not be generated: {str(e)}"},
                status=status.HTTP_404_NOT_FOUND
            )
    
    @action(detail=True, methods=['patch'])
    def mark_processing(self, request, pk=None):
        """
        Mark payment batch as processing - transition from sent to processing.
        Only treasury can perform this action.
        """
        payment_batch = self.get_object()
        
        try:
            payment_batch.mark_processing(request.user)
            payment_batch.save()
            
            # Notify users with role-based access
            try:
                from core.notifications import send_notification_to_role
                # Notify treasury and accountants
                payload = {
                    "payment_id": str(payment_batch.id),
                    "supplier_code": payment_batch.code_tiers,
                    "currency": payment_batch.currency.code,
                    "amount": float(payment_batch.total_amount),
                    "action": "marked as processing",
                    "updated_by": request.user.get_username()
                }
                send_notification_to_role('treasury', 'payment-processing', f"Lot de paiement {payment_batch.batch_number or payment_batch.id} en traitement par {request.user.get_username()}", notification_type='payment', reference_id=str(payment_batch.id), payload=payload)
                send_notification_to_role('accountant', 'payment-processing', f"Lot de paiement {payment_batch.batch_number or payment_batch.id} en traitement par {request.user.get_username()}", notification_type='payment', reference_id=str(payment_batch.id), payload=payload)
            except Exception as e:
                logger.error(f"Failed to send 'payment processing' notification: {str(e)}")
            
            return Response({'status': 'payment batch marked as processing'}, status=status.HTTP_200_OK)
        except Exception as e:
            return Response({'error': str(e)}, status=status.HTTP_400_BAD_REQUEST)
    
    @action(detail=True, methods=['patch'])
    def mark_paid(self, request, pk=None):
        """
        Mark payment batch as paid - transition from processing to paid.
        Only treasury can perform this action.
        
        When a payment is marked as paid, the associated invoices should be updated:
        - For full payments: update to paid_full
        - For partial payments: update to paid_partial
        
        If the payment batch is for advances, the associated advances will be updated:
        - If remaining amount is 0: mark as cleared
        """
        payment_batch = self.get_object()

        try:
            with transaction.atomic():
                # Foreign-currency batches: treasury enters the rate actually applied by
                # the bank; it drives the exchange-difference entries when posting
                fx_rate = request.data.get('fx_rate')
                if fx_rate not in (None, ''):
                    try:
                        fx_rate = Decimal(str(fx_rate))
                    except Exception:
                        return Response({'error': _('Taux de change invalide')}, status=status.HTTP_400_BAD_REQUEST)
                    if fx_rate <= 0:
                        return Response({'error': _('Taux de change invalide')}, status=status.HTTP_400_BAD_REQUEST)
                    payment_batch.fx_rate = fx_rate
                # Mark the payment batch as paid
                payment_batch.mark_paid(request.user)
                payment_batch.save()
                
                # Update the status of each associated invoice
                for payment_line in payment_batch.lines.all():
                    invoice = payment_line.invoice
                    
                    # Calculate the total paid amount for this invoice
                    total_paid = invoice.payments.aggregate(total=models.Sum('amount_applied'))['total'] or 0
                    
                    # Update remaining amount and move the invoice to paid_partial / paid_full
                    # (raises TransitionNotAllowed if the invoice was never approved)
                    invoice.remaining_amount = max(0, invoice.total_ttc - total_paid)
                    invoice.apply_payment_status(request.user)
                    invoice.save()
                    
                    # Check if this payment line is associated with an advance
                    advance = payment_line.advance
                    if advance and advance.status in ['posted', 'applied']:
                        # If the advance is fully paid (remaining amount is 0), mark it as cleared
                        if advance.remaining_amount <= 0:
                            try:
                                advance.mark_cleared(request.user)
                                advance.save()
                                logger.info(f"Marked advance {advance.reference} as cleared")
                            except Exception as e:
                                logger.error(f"Error marking advance as cleared: {str(e)}")
                
                # Notify users with role-based access
                try:
                    from core.notifications import send_notification_to_role
                    # Notify treasury and accountants
                    payload = {
                        "payment_id": str(payment_batch.id),
                        "supplier_code": payment_batch.code_tiers,
                        "currency": payment_batch.currency.code,
                        "amount": float(payment_batch.total_amount),
                        "action": "marked as paid",
                        "paid_by": request.user.get_username(),
                        "invoices_count": payment_batch.lines.count()
                    }
                    send_notification_to_role('treasury', 'payment-paid', f"Lot de paiement {payment_batch.batch_number or payment_batch.id} payé par {request.user.get_username()}", notification_type='payment', reference_id=str(payment_batch.id), payload=payload)
                    send_notification_to_role('accountant', 'payment-paid', f"Lot de paiement {payment_batch.batch_number or payment_batch.id} payé par {request.user.get_username()}", notification_type='payment', reference_id=str(payment_batch.id), payload=payload)
                except Exception as e:
                    logger.error(f"Failed to send 'payment paid' notification: {str(e)}")
            
            return Response({'status': 'payment batch marked as paid'}, status=status.HTTP_200_OK)
        except Exception as e:
            return Response({'error': str(e)}, status=status.HTTP_400_BAD_REQUEST)
    
    @action(detail=True, methods=['patch'])
    def post(self, request, pk=None):
        """
        Post payment batch - transition from paid to posted.
        Only accountants can perform this action.
        
        This generates CSV files for the accounting system and updates invoice statuses
        to payment_posted for fully paid invoices.
        """
        payment_batch = self.get_object()
        serializer = PostPaymentSerializer(data=request.data)
        
        if serializer.is_valid():
            try:
                with transaction.atomic():
                    # Mark the payment batch as posted
                    payment_batch.post(request.user)
                    payment_batch.save()

                    # Generate the Hypersoft entries file (rolls back the posting on failure)
                    success, file_paths, documents = export_payment_batch(payment_batch, request.user)
                    if not success:
                        raise RuntimeError('Failed to generate the Hypersoft entries file for the payment batch')

                    # Update fully paid invoices to payment_posted status
                    for payment_line in payment_batch.lines.all():
                        invoice = payment_line.invoice
                        
                        # Only update invoices that are fully paid
                        if invoice.status == 'paid_full' and invoice.remaining_amount <= 0:
                            # Update to payment_posted status
                            invoice.post_payment(request.user)
                            invoice.save()
                    
                    # Notify users with role-based access
                    try:
                        from core.notifications import send_notification_to_role
                        # Notify treasury and accountants
                        payload = {
                            "payment_id": str(payment_batch.id),
                            "supplier_code": payment_batch.code_tiers,
                            "currency": payment_batch.currency.code,
                            "amount": float(payment_batch.total_amount),
                            "action": "posted to accounting",
                            "posted_by": request.user.get_username()
                        }
                        send_notification_to_role('treasury', 'payment-posted', f"Lot de paiement {payment_batch.batch_number or payment_batch.id} comptabilisé par {request.user.get_username()}", notification_type='payment', reference_id=str(payment_batch.id), payload=payload)
                        send_notification_to_role('accountant', 'payment-posted', f"Lot de paiement {payment_batch.batch_number or payment_batch.id} comptabilisé par {request.user.get_username()}", notification_type='payment', reference_id=str(payment_batch.id), payload=payload)
                    except Exception as e:
                        logger.error(f"Failed to send 'payment posted' notification: {str(e)}")

                return Response({
                    'status': 'payment batch posted',
                    'details': {
                        'files_created': [os.path.basename(path) for path in file_paths],
                        'documents_created': [str(doc.id) for doc in documents],
                    }
                }, status=status.HTTP_200_OK)
            except Exception as e:
                return Response({'error': str(e)}, status=status.HTTP_400_BAD_REQUEST)
        
        return Response(serializer.errors, status=status.HTTP_400_BAD_REQUEST)

    @action(detail=True, methods=['get'], url_path='download-csv')
    def download_entries_file(self, request, pk=None):
        """
        Download the latest Hypersoft entries file generated when this batch was posted.
        (URL kept as `download-csv` for the existing frontend button.)
        """
        payment_batch = self.get_object()
        reference = payment_batch.batch_number or f"REG-{str(payment_batch.id).split('-')[0].upper()}"
        document = Document.objects.filter(
            title=f"Hypersoft écritures règlement {reference}"
        ).order_by('-created_at').first()
        if document is None or not document.file:
            raise NotFound('No Hypersoft entries file has been generated for this payment batch yet')
        with document.file.open('rb') as handle:
            response = HttpResponse(handle.read(), content_type='text/plain; charset=windows-1252')
        response['Content-Disposition'] = f'attachment; filename="{os.path.basename(document.file.name)}"'
        return response

    @action(detail=True, methods=['get'], url_path='existing-docx')
    def existing_docx(self, request, pk=None):
        """
        Retrieve an existing DOCX payment order without regenerating it.
        Uses the exact same path logic as in the payment_order.py file.
        """
        payment_batch = self.get_object()
        
        # Import the function that generates the DOCX path
        try:
            from .utils.payment_order import get_payment_order_docx_path
            # Get the exact same path used when generating the DOCX
            docx_path = get_payment_order_docx_path(payment_batch)
            
            if os.path.exists(docx_path):
                # Found the file using the original path function
                logger.info(f"Found payment order DOCX at path: {docx_path}")
                with open(docx_path, 'rb') as f:
                    docx_content = f.read()
                    
                response = HttpResponse(
                    docx_content,
                    content_type='application/vnd.openxmlformats-officedocument.wordprocessingml.document'
                )
                response['Content-Disposition'] = f'attachment; filename="payment_order_{payment_batch.id}.docx"'
                return response
        except ImportError:
            logger.warning("Could not import get_payment_order_docx_path, falling back to manual path construction")
        except Exception as e:
            logger.warning(f"Error using get_payment_order_docx_path: {str(e)}")
        
        # Fallback to Document table lookup
        try:
            from documents.models import Document
            batch_ref = payment_batch.batch_number or payment_batch.id
            document = Document.objects.filter(
                document_type='payment_order_docx',
                title__contains=str(batch_ref)
            ).order_by('-created_at').first()
            
            if document and document.file:
                # Return the file from the document record
                logger.info(f"Found payment order DOCX in Document table: {document.id}")
                response = HttpResponse(
                    document.file.read(),
                    content_type='application/vnd.openxmlformats-officedocument.wordprocessingml.document'
                )
                response['Content-Disposition'] = f'attachment; filename="payment_order_{payment_batch.id}.docx"'
                return response
        except ImportError:
            logger.info("Document model not available")
        except Exception as e:
            logger.warning(f"Error looking up document in Document table: {str(e)}")
        
        # If not found, generate a new one
        try:
            from .utils.payment_order import generate_payment_order_docx
            logger.info(f"Generating new payment order DOCX for {payment_batch.id}")
            docx_buffer = generate_payment_order_docx(payment_batch)
            
            # After generating, try to get from file again (as generate_payment_order_docx saves to disk)
            from .utils.payment_order import get_payment_order_docx_path
            docx_path = get_payment_order_docx_path(payment_batch)
            
            if os.path.exists(docx_path):
                with open(docx_path, 'rb') as f:
                    docx_content = f.read()
                
                response = HttpResponse(
                    docx_content,
                    content_type='application/vnd.openxmlformats-officedocument.wordprocessingml.document'
                )
                response['Content-Disposition'] = f'attachment; filename="payment_order_{payment_batch.id}.docx"'
                return response
            else:
                # Return the buffer content directly if file wasn't saved to disk
                response = HttpResponse(
                    docx_buffer.getvalue(),
                    content_type='application/vnd.openxmlformats-officedocument.wordprocessingml.document'
                )
                response['Content-Disposition'] = f'attachment; filename="payment_order_{payment_batch.id}.docx"'
                return response
        except Exception as e:
            logger.error(f"Failed to generate DOCX for payment batch {payment_batch.id}: {str(e)}")
            return Response(
                {"error": f"Payment order DOCX not found and could not be generated: {str(e)}"},
                status=status.HTTP_404_NOT_FOUND
            )


class PaymentLineViewSet(viewsets.ModelViewSet):
    """
    API endpoint for payment lines.
    """
    serializer_class = PaymentLineSerializer
    permission_classes = [IsAuthenticated]
    filter_backends = [DjangoFilterBackend]
    filterset_fields = ['batch', 'invoice']
    
    def get_queryset(self):
        return PaymentLine.objects.all()
    
    def get_permissions(self):
        if self.action in ['create', 'update', 'partial_update', 'destroy']:
            return [IsAuthenticated(), IsAccountant()]
        return [IsAuthenticated()]


class PaymentRecordViewSet(viewsets.ModelViewSet):
    """
    API endpoint for payment records.
    """
    serializer_class = PaymentRecordSerializer
    permission_classes = [IsAuthenticated]
    filter_backends = [DjangoFilterBackend, filters.SearchFilter]
    filterset_fields = ['invoice']
    search_fields = ['reference_number']
    
    def get_queryset(self):
        return PaymentRecord.objects.all()
    
    def get_permissions(self):
        if self.action in ['create', 'update', 'partial_update', 'destroy']:
            return [IsAuthenticated(), IsTreasury()]
        return [IsAuthenticated()]
    
    def perform_create(self, serializer):
        serializer.save(created_by=self.request.user)


class InvoiceDocumentsView(APIView):
    """
    API endpoint to get all invoice documents.
    Returns documents from all invoices in a format compatible with the document model.
    """
    permission_classes = [IsAuthenticated]
    
    def get(self, request, *args, **kwargs):
        """
        Get all invoice documents
        """
        # Get all invoices with documents
        invoices = Invoice.objects.filter(document_url__isnull=False).exclude(document_url='')
        
        # Format response in a way compatible with the documents app
        documents = []
        
        for invoice in invoices:
            # Make sure document exists
            if not invoice.document_url:
                continue
                
            # Get file size
            try:
                file_size = round(invoice.document_url.size / 1024, 2)  # Size in KB
            except:
                file_size = 0
                
            # Get file URL
            file_url = request.build_absolute_uri(invoice.document_url.url) if invoice.document_url else None
            
            # Create document object
            document = {
                'id': str(invoice.id),
                'title': f'Invoice {invoice.invoice_number}',
                'description': f'Document for invoice {invoice.invoice_number} ({invoice.code_tiers})',
                'document_type': invoice.document_type or 'invoice',
                'file': str(invoice.document_url),
                'file_url': file_url,
                'file_size': file_size,
                'uploaded_by': str(invoice.created_by.id),
                'uploaded_by_name': invoice.created_by.name,
                'created_at': invoice.created_at.isoformat(),
                'updated_at': invoice.created_at.isoformat(),
            }
            
            documents.append(document)
            
        return Response(documents)


class AdvanceDocumentsView(APIView):
    """
    API endpoint to get all advance accounting documents.
    Returns generated accounting export files for advances.
    """
    permission_classes = [IsAuthenticated]
    
    def get(self, request, *args, **kwargs):
        """
        Get all advance accounting documents
        """
        # Get documents related to advances
        advance_docs = []
        
        try:
            # Use Document model to get all advance documents
            if Document is not None:
                # Query documents that have 'Advance' in the title
                docs = Document.objects.filter(
                    title__contains='Advance',
                    document_type='report'
                ).select_related('uploaded_by')
                
                for doc in docs:
                    try:
                        file_size = round(doc.file.size / 1024, 2)  # Size in KB
                    except:
                        file_size = 0
                        
                    # Get file URL
                    file_url = request.build_absolute_uri(doc.file.url) if doc.file else None
                    
                    # Create document object
                    document = {
                        'id': str(doc.id),
                        'title': doc.title,
                        'description': doc.description,
                        'document_type': 'advance_accounting',
                        'file': str(doc.file),
                        'file_url': file_url,
                        'file_size': file_size,
                        'uploaded_by': str(doc.uploaded_by.id),
                        'uploaded_by_name': doc.uploaded_by.name if hasattr(doc.uploaded_by, 'name') else doc.uploaded_by.get_username(),
                        'created_at': doc.created_at.isoformat(),
                        'updated_at': doc.updated_at.isoformat(),
                    }
                    
                    advance_docs.append(document)
        except Exception as e:
            logger.error(f"Error fetching advance documents: {str(e)}")
            
        return Response(advance_docs)


class UnpaidInvoicesView(APIView):
    """
    API endpoint to get reports of unpaid invoices.
    """
    permission_classes = [IsAuthenticated, IsFinanceViewer]
    format = None  # Add this to make format a class attribute that can be set in as_view()
    
    def get(self, request, *args, **kwargs):
        """
        Get unpaid invoices report
        """
        # Get unpaid invoices: any invoice with a remaining amount
        unpaid_invoices = Invoice.objects.filter(
            remaining_amount__gt=0
        ).order_by('-invoice_date')
        
        # Apply filters if needed
        code_tiers = request.query_params.get('code_tiers')
        if code_tiers:
            unpaid_invoices = unpaid_invoices.filter(code_tiers=code_tiers)
            
        currency = request.query_params.get('currency')
        if currency:
            unpaid_invoices = unpaid_invoices.filter(currency=currency)
            
        date_from = request.query_params.get('date_from')
        if date_from:
            unpaid_invoices = unpaid_invoices.filter(invoice_date__gte=date_from)
            
        date_to = request.query_params.get('date_to')
        if date_to:
            unpaid_invoices = unpaid_invoices.filter(invoice_date__lte=date_to)
            
        # Check export format
        format_type = getattr(self, 'format', None)
        if format_type == 'excel':
            # Export as Excel
            output = io.BytesIO()
            workbook = xlsxwriter.Workbook(output)
            worksheet = workbook.add_worksheet('Unpaid Invoices')
            
            # Define header format
            header_format = workbook.add_format({
                'bold': True,
                'bg_color': '#F7F7F7',
                'border': 1
            })
            
            # Define data format
            data_format = workbook.add_format({
                'border': 1
            })
            
            # Define money format
            money_format = workbook.add_format({
                'border': 1,
                'num_format': '# ##0.00'
            })
            
            # Write headers
            headers = [
                'Invoice Number', 'Supplier', 'Date', 
                'Currency', 'Total Amount', 'Remaining Amount'
            ]
            for col, header in enumerate(headers):
                worksheet.write(0, col, header, header_format)
            
            # Write data
            for row, invoice in enumerate(unpaid_invoices, start=1):
                worksheet.write(row, 0, invoice.invoice_number, data_format)
                worksheet.write(row, 1, invoice.code_tiers, data_format)
                worksheet.write(row, 2, invoice.invoice_date.strftime('%Y-%m-%d'), data_format)
                worksheet.write(row, 3, invoice.currency.code, data_format)
                worksheet.write(row, 4, float(invoice.total_ttc), money_format)
                worksheet.write(row, 5, float(invoice.remaining_amount), money_format)
            
            # Adjust column widths
            worksheet.set_column(0, 0, 20)  # Invoice Number
            worksheet.set_column(1, 1, 15)  # Supplier
            worksheet.set_column(2, 2, 12)  # Date
            worksheet.set_column(3, 3, 10)  # Currency
            worksheet.set_column(4, 4, 15)  # Total Amount
            worksheet.set_column(5, 5, 18)  # Remaining Amount
            
            # Close workbook
            workbook.close()
            
            # Rewind the buffer
            output.seek(0)
            
            # Create response
            response = HttpResponse(
                output.read(),
                content_type='application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
            )
            response['Content-Disposition'] = 'attachment; filename=unpaid_invoices.xlsx'
            
            return response
        else:
            # Return as JSON
            serializer = InvoiceSerializer(unpaid_invoices, many=True)
            return Response(serializer.data)


def _next_batch_number():
    """
    Unique batch number PB-YYYYMMDD-HHMMSS; several batches created in the same
    second (one selection spanning several suppliers or currencies) get a -2, -3 suffix.
    """
    base = f"PB-{timezone.now().strftime('%Y%m%d-%H%M%S')}"
    number, index = base, 1
    while PaymentBatch.objects.filter(batch_number=number).exists():
        index += 1
        number = f"{base}-{index}"
    return number


@api_view(['POST'])
@permission_classes([IsAuthenticated, IsTreasury])
def create_payment_batch_from_selected_invoices(request):
    """
    API endpoint to create payment batches from selected invoices.
    Groups invoices by supplier code and currency.
    
    Expected payload:
    {
        "invoice_ids": ["uuid1", "uuid2", ...],
        "payment_data": [
            {
                "invoice_id": "uuid1",
                "amount_applied": 100.00,
                "apply_advance": false,
                "advance_amount": 0
            },
            ...
        ],
        "payment_date": "2023-05-01"  // Optional, defaults to today
    }
    
    If payment_data is not provided, full payment of remaining amount is assumed.
    """
    if request.method == 'POST':
        try:
            # Extract selected invoice IDs from request
            selected_invoice_ids = request.data.get('invoice_ids', [])
            payment_data = request.data.get('payment_data', [])
            payment_date = request.data.get('payment_date', timezone.now().date().isoformat())
            
            # Convert payment_date to date object if it's a string
            if isinstance(payment_date, str):
                try:
                    payment_date = datetime.strptime(payment_date, '%Y-%m-%d').date()
                except ValueError:
                    payment_date = timezone.now().date()
            
            if not selected_invoice_ids:
                return Response({
                    'status': 'error',
                    'message': 'No invoices selected'
                }, status=status.HTTP_400_BAD_REQUEST)
                
            # Fetch selected invoices
            invoices = Invoice.objects.filter(id__in=selected_invoice_ids)
            
            # Check if invoices exist
            if not invoices.exists():
                return Response({
                    'status': 'error',
                    'message': 'Selected invoices not found'
                }, status=status.HTTP_404_NOT_FOUND)
                
            # Create a dictionary of payment data by invoice ID for easier lookup
            payment_data_dict = {}
            if payment_data:
                for item in payment_data:
                    invoice_id = item.get('invoice_id')
                    if invoice_id:
                        payment_data_dict[invoice_id] = item
            
            # Group invoices by supplier code and currency
            invoice_groups = {}
            for invoice in invoices:
                key = f"{invoice.code_tiers}_{invoice.currency_id}"
                if key not in invoice_groups:
                    invoice_groups[key] = []
                invoice_groups[key].append(invoice)
                
            # Create payment batches for each group
            payment_batches = []
            for group_key, group_invoices in invoice_groups.items():
                code_tiers, currency_id = group_key.split('_')
                currency = Currency.objects.get(code=currency_id)
                
                # Use the first invoice as a template for common values
                first_invoice = group_invoices[0]
                
                # Calculate total amount first, considering payment_data if provided
                total_amount = 0
                invoices_with_payments = []
                
                for invoice in group_invoices:
                    # Get payment data for this invoice, or use defaults
                    invoice_payment = payment_data_dict.get(str(invoice.id), {})
                    amount_applied = invoice_payment.get('amount_applied')
                    apply_advance = invoice_payment.get('apply_advance', False)
                    advance_amount = invoice_payment.get('advance_amount', 0)
                    
                    # If no amount_applied provided or invalid, use remaining amount (full payment)
                    if amount_applied is None or not isinstance(amount_applied, (int, float, Decimal)):
                        amount_applied = invoice.remaining_amount
                    else:
                        # Convert to Decimal for consistency
                        amount_applied = Decimal(str(amount_applied))
                    
                    # Skip invoices with zero payment amount
                    if amount_applied <= 0:
                        logger.info(f"Skipping invoice {invoice.invoice_number} with zero payment amount")
                        continue
                    
                    # Cap amount_applied to the remaining amount
                    if amount_applied > invoice.remaining_amount:
                        amount_applied = invoice.remaining_amount
                        logger.info(f"Capped payment for invoice {invoice.invoice_number} to remaining amount {invoice.remaining_amount}")
                    
                    # Calculate net amount after advance deduction
                    net_amount = amount_applied
                    if apply_advance and advance_amount:
                        net_amount = max(0, amount_applied - Decimal(str(advance_amount)))
                        
                    # Add to total
                    total_amount += net_amount
                    
                    # Track invoices that will actually be added to the batch
                    invoices_with_payments.append({
                        'invoice': invoice,
                        'amount_applied': amount_applied,
                        'apply_advance': apply_advance,
                        'advance_amount': Decimal(str(advance_amount)) if advance_amount else Decimal('0')
                    })
                
                # Skip creating batch if no valid payments
                if not invoices_with_payments:
                    logger.info(f"Skipping batch creation for {code_tiers} {currency_id} due to no valid payments")
                    continue
                
                # Generate batch number (timestamp-based)
                batch_number = _next_batch_number()
                
                # Log the calculated total
                logger.info(f"Creating payment batch {batch_number} with total_amount: {total_amount}")
                
                # Look up the supplier by code_tiers
                try:
                    supplier = Supplier.objects.get(code=code_tiers)
                except Supplier.DoesNotExist:
                    logger.error(f"Supplier with code {code_tiers} not found")
                    continue
                
                # Create payment batch with the pre-calculated total
                payment_batch = PaymentBatch.objects.create(
                    batch_number=batch_number,
                    code_tiers=code_tiers,
                    supplier=supplier,  # Add the supplier reference
                    currency=currency,
                    fx_rate=first_invoice.fx_rate,
                    payment_date=payment_date,
                    type='batch' if len(invoices_with_payments) > 1 else 'single',
                    created_by=request.user,
                    total_amount=total_amount,  # Use the pre-calculated total
                    invoice_count=len(invoices_with_payments),  # Set the invoice count
                    company_bank_account=CompanyBankAccount.default_for_currency(currency),
                )
                
                # Add invoices to payment batch
                for payment_info in invoices_with_payments:
                    invoice = payment_info['invoice']
                    amount_applied = payment_info['amount_applied']
                    
                    payment_line = PaymentLine.objects.create(
                        batch=payment_batch,
                        invoice=invoice,
                        amount_applied=amount_applied,
                        inv_fx_rate=invoice.fx_rate,
                        advance=None  # Connect to an Advance model if apply_advance is True
                    )
                    
                    # Log each payment line creation
                    logger.info(f"Added payment line for invoice {invoice.invoice_number} with amount {amount_applied}")
                
                payment_batches.append(payment_batch)
                
                # Log the final payment batch
                logger.info(f"Created payment batch ID: {payment_batch.id}, number: {batch_number} with total: {payment_batch.total_amount}")
            
            return Response({
                'status': 'success',
                'message': f'Created {len(payment_batches)} payment batches from {len(invoices_with_payments)} invoices',
                'payment_batch_ids': [str(batch.id) for batch in payment_batches],
                'redirect_to': str(payment_batches[0].id) if payment_batches else None
            }, status=status.HTTP_201_CREATED)
            
        except Exception as e:
            logger.error(f"Error creating payment batch: {str(e)}")
            return Response({
                'status': 'error',
                'message': str(e)
            }, status=status.HTTP_400_BAD_REQUEST)
    else:
        return Response({
            'status': 'error',
            'message': 'Invalid request method'
        }, status=status.HTTP_405_METHOD_NOT_ALLOWED)


@api_view(['GET'])
@permission_classes([IsAuthenticated])
def get_gl_accounts_template(request):
    """
    Generate a template file for GL account imports.
    Supports both CSV and Excel formats.
    """
    format_type = request.query_params.get('format', 'xlsx')
    
    # Define column headers and sample data
    columns = [
        'code', 'name', 'description', 'type', 'account_class', 
        'subclass', 'is_active', 'allow_posting', 'parent_account', 'level'
    ]
    
    # Sample data
    sample_data = [
        ['10100', 'Capital', 'Share Capital Account', 'equity', '1', 'Capital', 'true', 'false', '', '1'],
        ['41100', 'Suppliers', 'General Supplier Account', 'liability', '4', 'Third-party', 'true', 'false', '', '1'],
        ['41110', 'Supplier ABC', 'Specific Supplier ABC', 'liability', '4', 'Third-party', 'true', 'true', '41100', '2'],
        ['60100', 'Purchases - Raw Materials', 'Raw Materials Expenses', 'expense', '6', 'Expenses', 'true', 'true', '', '1']
    ]
    
    if format_type.lower() == 'csv':
        # Generate CSV
        output = io.StringIO()
        output.write(','.join(columns) + '\n')
        for row in sample_data:
            output.write(','.join([str(cell) for cell in row]) + '\n')
        
        response = HttpResponse(output.getvalue(), content_type='text/csv')
        response['Content-Disposition'] = 'attachment; filename=gl_accounts_template.csv'
        return response
    else:
        # Generate Excel
        output = io.BytesIO()
        workbook = xlsxwriter.Workbook(output)
        worksheet = workbook.add_worksheet('GL Accounts')
        header_format = workbook.add_format({'bold': True, 'bg_color': '#f0f0f0'})
        
        # Write headers
        for col, header in enumerate(columns):
            worksheet.write(0, col, header, header_format)
        
        # Write sample data
        for row_idx, row_data in enumerate(sample_data, start=1):
            for col_idx, cell_value in enumerate(row_data):
                worksheet.write(row_idx, col_idx, cell_value)
        
        # Add instructions sheet
        instructions = workbook.add_worksheet('Instructions')
        instructions.write(0, 0, 'GL Account Import Instructions', workbook.add_format({'bold': True, 'font_size': 14}))
        instructions.write(2, 0, 'Required Fields:', workbook.add_format({'bold': True}))
        instructions.write(3, 0, '- code: Unique account code (required)')
        instructions.write(4, 0, '- name: Account name (required)')
        
        instructions.write(6, 0, 'Optional Fields:', workbook.add_format({'bold': True}))
        instructions.write(7, 0, '- description: Account description')
        instructions.write(8, 0, '- type: Account type (asset, liability, equity, revenue, expense)')
        instructions.write(9, 0, '- account_class: Account class number (1-9)')
        instructions.write(10, 0, '- subclass: Subclass description')
        instructions.write(11, 0, '- is_active: Whether account is active (true/false)')
        instructions.write(12, 0, '- allow_posting: Whether account allows direct posting (true/false)')
        instructions.write(13, 0, '- parent_account: Code of parent account for hierarchical structure')
        instructions.write(14, 0, '- level: Hierarchy level (1 for root accounts, 2+ for nested accounts)')
        
        workbook.close()
        
        # Create response
        output.seek(0)
        response = HttpResponse(output.read(), content_type='application/vnd.openxmlformats-officedocument.spreadsheetml.sheet')
        response['Content-Disposition'] = 'attachment; filename=gl_accounts_template.xlsx'
        return response


@api_view(['GET'])
@permission_classes([IsAuthenticated])
def get_suppliers_template(request):
    """
    Generate a template file for supplier imports.
    Supports both CSV and Excel formats.
    """
    format_type = request.query_params.get('format', 'xlsx')
    
    # Define column headers for suppliers
    columns = [
        # Main supplier fields
        'code', 'legal_name', 'vat_number', 'address_street', 'address_city', 
        'address_postal_code', 'address_country', 'currency_code', 'default_gl_code',
        'payment_terms', 'credit_limit', 'category', 'industry', 'website', 'is_active',
        
        # Contact fields (first contact)
        'contact1_first_name', 'contact1_last_name', 'contact1_position', 'contact1_department',
        'contact1_email', 'contact1_phone', 'contact1_mobile', 'contact1_is_primary',
        
        # Contact fields (second contact)
        'contact2_first_name', 'contact2_last_name', 'contact2_position', 'contact2_department',
        'contact2_email', 'contact2_phone', 'contact2_mobile', 'contact2_is_primary',
        
        # Bank account fields (first bank account)
        'bank1_account_name', 'bank1_account_number', 'bank1_bank_name', 'bank1_branch',
        'bank1_currency_code', 'bank1_swift_code', 'bank1_iban', 'bank1_is_default',
        
        # Bank account fields (second bank account)
        'bank2_account_name', 'bank2_account_number', 'bank2_bank_name', 'bank2_branch',
        'bank2_currency_code', 'bank2_swift_code', 'bank2_iban', 'bank2_is_default'
    ]
    
    # Sample data
    sample_data = [
        # First supplier with two contacts and two bank accounts
        [
            # Main supplier data
            'SUP001', 'ABC Corporation', 'VAT12345', '123 Main St', 'New York', 
            '10001', 'USA', 'USD', '40100', '30', '100000', 'Hardware', 'Manufacturing',
            'www.abccorp.com', 'true',
            
            # First contact
            'John', 'Doe', 'Accounting Manager', 'Finance', 
            'john.doe@abccorp.com', '+1234567890', '+1987654321', 'true',
            
            # Second contact
            'Jane', 'Smith', 'Sales Manager', 'Sales',
            'jane.smith@abccorp.com', '+1234567891', '+1987654322', 'false',
            
            # First bank account
            'ABC Corp Main Account', '123456789', 'Bank of America', 'New York',
            'USD', 'BOFAUS3N', 'US12345678901234567890', 'true',
            
            # Second bank account
            'ABC Corp EUR Account', '987654321', 'Bank of America', 'New York',
            'EUR', 'BOFAEUR', 'EU98765432109876543210', 'false'
        ],
        
        # Second supplier with one contact and one bank account
        [
            # Main supplier data
            'SUP002', 'XYZ Ltd', 'VAT54321', '456 High St', 'London', 
            'SW1A 1AA', 'UK', 'GBP', '40200', '45', '50000', 'Software', 'Technology',
            'www.xyzltd.com', 'true',
            
            # First contact
            'Robert', 'Johnson', 'CEO', 'Management', 
            'robert.johnson@xyzltd.com', '+4412345678', '+4498765432', 'true',
            
            # Second contact (empty)
            '', '', '', '', '', '', '', '',
            
            # First bank account
            'XYZ Ltd Main Account', '5678901234', 'Barclays', 'London',
            'GBP', 'BARCGB22', 'GB98765432109876543210', 'true',
            
            # Second bank account (empty)
            '', '', '', '', '', '', '', ''
        ]
    ]
    
    if format_type.lower() == 'csv':
        # Generate CSV
        output = io.StringIO()
        output.write(','.join(columns) + '\n')
        for row in sample_data:
            # Pad row with empty strings if needed
            padded_row = row + [''] * (len(columns) - len(row))
            output.write(','.join([str(cell) for cell in padded_row]) + '\n')
        
        response = HttpResponse(output.getvalue(), content_type='text/csv')
        response['Content-Disposition'] = 'attachment; filename=suppliers_template.csv'
        return response
    else:
        # Generate Excel
        output = io.BytesIO()
        workbook = xlsxwriter.Workbook(output)
        worksheet = workbook.add_worksheet('Suppliers')
        header_format = workbook.add_format({'bold': True, 'bg_color': '#f0f0f0'})
        
        # Color formats for different sections
        supplier_format = workbook.add_format({'bg_color': '#e6f2ff'})
        contact_format = workbook.add_format({'bg_color': '#e6ffe6'})
        bank_format = workbook.add_format({'bg_color': '#fff2e6'})
        
        # Write headers
        for col, header in enumerate(columns):
            worksheet.write(0, col, header, header_format)
            
            # Apply column formatting
            if header.startswith('contact'):
                worksheet.set_column(col, col, 15, contact_format)
            elif header.startswith('bank'):
                worksheet.set_column(col, col, 15, bank_format)
            else:
                worksheet.set_column(col, col, 15, supplier_format)
        
        # Write sample data
        for row_idx, row_data in enumerate(sample_data, start=1):
            # Pad row with empty strings if needed
            padded_row = row_data + [''] * (len(columns) - len(row_data))
            for col_idx, cell_value in enumerate(padded_row):
                worksheet.write(row_idx, col_idx, cell_value)
        
        # Add instructions sheet
        instructions = workbook.add_worksheet('Instructions')
        instructions.write(0, 0, 'Supplier Import Instructions', workbook.add_format({'bold': True, 'font_size': 14}))
        
        # Supplier instructions
        instructions.write(2, 0, 'Required Supplier Fields:', workbook.add_format({'bold': True}))
        instructions.write(3, 0, '- code: Unique supplier code (required)')
        instructions.write(4, 0, '- legal_name: Supplier legal name (required)')
        
        instructions.write(6, 0, 'Optional Supplier Fields:', workbook.add_format({'bold': True}))
        instructions.write(7, 0, '- vat_number: VAT registration number')
        instructions.write(8, 0, '- address_street, address_city, address_postal_code, address_country')
        instructions.write(9, 0, '- currency_code: Currency code (must exist in system)')
        instructions.write(10, 0, '- default_gl_code: Default GL account code (must exist in system)')
        instructions.write(11, 0, '- payment_terms: Payment terms in days (e.g., 30, 45, 60)')
        instructions.write(12, 0, '- credit_limit: Maximum credit amount')
        instructions.write(13, 0, '- category, industry, website')
        instructions.write(14, 0, '- is_active: Whether supplier is active (true/false)')
        
        # Contact instructions
        instructions.write(16, 0, 'Contact Fields (use numberX_ prefix for multiple contacts):', workbook.add_format({'bold': True}))
        instructions.write(17, 0, '- contactX_first_name, contactX_last_name: Contact names')
        instructions.write(18, 0, '- contactX_position, contactX_department: Job details')
        instructions.write(19, 0, '- contactX_email, contactX_phone, contactX_mobile: Contact details')
        instructions.write(20, 0, '- contactX_is_primary: Whether this is the primary contact (true/false)')
        
        # Bank account instructions
        instructions.write(22, 0, 'Bank Account Fields (use bankX_ prefix for multiple accounts):', workbook.add_format({'bold': True}))
        instructions.write(23, 0, '- bankX_account_name, bankX_account_number: Account identifiers')
        instructions.write(24, 0, '- bankX_bank_name, bankX_branch: Bank details')
        instructions.write(25, 0, '- bankX_currency_code: Currency code (must exist in system)')
        instructions.write(26, 0, '- bankX_swift_code, bankX_iban: International banking codes')
        instructions.write(27, 0, '- bankX_is_default: Whether this is the default bank account (true/false)')
        
        workbook.close()
        
        # Create response
        output.seek(0)
        response = HttpResponse(output.read(), content_type='application/vnd.openxmlformats-officedocument.spreadsheetml.sheet')
        response['Content-Disposition'] = 'attachment; filename=suppliers_template.xlsx'
        return response


@api_view(['GET'])
@permission_classes([IsAuthenticated])
def get_articles_template(request):
    """
    Generate a template file for article imports.
    Supports both CSV and Excel formats.
    Provides template in French by default, or English if specified.
    """
    format_type = request.query_params.get('format', 'xlsx')
    language = request.query_params.get('language', 'fr')  # Default to French
    
    # Define column headers for articles based on language
    if language.lower() == 'fr':
        # French headers
        columns = [
            'code', 'nom', 'description', 'type', 'compte_gl', 'taux_tva',
            'prix_achat', 'devise', 'unite_mesure', 'actif'
        ]
        
        # Sample data in French
        sample_data = [
            ['ART001', 'Bureau', 'Bureau standard', 'product', '20100', 'VAT18', 
             '150.00', 'XOF', 'chaque', 'vrai'],
            ['ART002', 'Chaise de Bureau', 'Chaise de bureau ergonomique', 'product', '20100', 'VAT18', 
             '80.00', 'XOF', 'chaque', 'vrai'],
            ['SRV001', 'Support Informatique', 'Services de support technique', 'service', '60500', 'VAT18', 
             '50.00', 'XOF', 'heure', 'vrai'],
            ['SRV002', 'Consultation', 'Services de consultation', 'service', '60600', 'VAT18', 
             '100.00', 'XOF', 'jour', 'vrai']
        ]
    else:
        # English headers
        columns = [
            'code', 'name', 'description', 'type', 'default_gl_code', 'default_vat_code',
            'purchase_price', 'currency_code', 'unit_of_measure', 'is_active'
        ]
        
        # Sample data in English
        sample_data = [
            ['ART001', 'Office Desk', 'Standard office desk', 'product', '20100', 'VAT18', 
             '150.00', 'XOF', 'each', 'true'],
            ['ART002', 'Office Chair', 'Ergonomic office chair', 'product', '20100', 'VAT18', 
             '80.00', 'XOF', 'each', 'true'],
            ['SRV001', 'IT Support', 'Technical support services', 'service', '60500', 'VAT18', 
             '50.00', 'XOF', 'hour', 'true'],
            ['SRV002', 'Consulting', 'Business consulting services', 'service', '60600', 'VAT18', 
             '100.00', 'XOF', 'day', 'true']
        ]
    
    if format_type.lower() == 'csv':
        # Generate CSV
        output = io.StringIO()
        output.write(','.join(columns) + '\n')
        for row in sample_data:
            output.write(','.join([str(cell) for cell in row]) + '\n')
        
        response = HttpResponse(output.getvalue(), content_type='text/csv')
        filename = f"articles_template_{language}.csv"
        response['Content-Disposition'] = f'attachment; filename={filename}'
        return response
    else:
        # Generate Excel
        output = io.BytesIO()
        workbook = xlsxwriter.Workbook(output)
        worksheet = workbook.add_worksheet('Articles')
        header_format = workbook.add_format({'bold': True, 'bg_color': '#f0f0f0'})
        
        # Write headers
        for col, header in enumerate(columns):
            worksheet.write(0, col, header, header_format)
        
        # Write sample data
        for row_idx, row_data in enumerate(sample_data, start=1):
            for col_idx, cell_value in enumerate(row_data):
                worksheet.write(row_idx, col_idx, cell_value)
        
        # Add instructions sheet
        instructions = workbook.add_worksheet('Instructions')
        if language.lower() == 'fr':
            instructions.write(0, 0, 'Instructions pour l\'importation d\'articles', workbook.add_format({'bold': True, 'font_size': 14}))
            
            instructions.write(2, 0, 'Champs obligatoires:', workbook.add_format({'bold': True}))
            instructions.write(3, 0, '- code: Code unique de l\'article (obligatoire)')
            instructions.write(4, 0, '- nom: Nom de l\'article (obligatoire)')
            
            instructions.write(6, 0, 'Champs optionnels:', workbook.add_format({'bold': True}))
            instructions.write(7, 0, '- description: Description de l\'article')
            instructions.write(8, 0, '- type: Type d\'article (product, service, asset)')
            instructions.write(9, 0, '- compte_gl: Code du compte GL (doit exister dans le système)')
            instructions.write(10, 0, '- taux_tva: Code du taux de TVA (doit exister dans le système)')
            instructions.write(11, 0, '- prix_achat: Prix d\'achat')
            instructions.write(12, 0, '- devise: Code de la devise')
            instructions.write(13, 0, '- unite_mesure: Unité de mesure')
            instructions.write(14, 0, '- actif: Si l\'article est actif (vrai/faux)')
        else:
            instructions.write(0, 0, 'Article Import Instructions', workbook.add_format({'bold': True, 'font_size': 14}))
            
            instructions.write(2, 0, 'Required Fields:', workbook.add_format({'bold': True}))
            instructions.write(3, 0, '- code: Unique article code (required)')
            instructions.write(4, 0, '- name: Article name (required)')
            
            instructions.write(6, 0, 'Optional Fields:', workbook.add_format({'bold': True}))
            instructions.write(7, 0, '- description: Article description')
            instructions.write(8, 0, '- type: Article type (product, service, asset)')
            instructions.write(9, 0, '- default_gl_code: Default GL account code (must exist in system)')
            instructions.write(10, 0, '- default_vat_code: Default VAT rate code (must exist in system)')
            instructions.write(11, 0, '- purchase_price: Purchase price')
            instructions.write(12, 0, '- currency_code: Currency code')
            instructions.write(13, 0, '- unit_of_measure: Unit of measure')
            instructions.write(14, 0, '- is_active: Whether article is active (true/false)')
        
        workbook.close()
        
        output.seek(0)
        
        response = HttpResponse(output.read(), content_type='application/vnd.openxmlformats-officedocument.spreadsheetml.sheet')
        filename = f"articles_template_{language}.xlsx"
        response['Content-Disposition'] = f'attachment; filename={filename}'
        return response


@api_view(['POST'])
@permission_classes([IsAuthenticated, IsAccountant])
@parser_classes([MultiPartParser, FormParser])
def batch_import_gl_accounts(request):
    """
    API endpoint to import GL accounts from a CSV or Excel file.
    """
    if 'file' not in request.FILES:
        return Response({'error': 'No file provided'}, status=status.HTTP_400_BAD_REQUEST)
    
    file = request.FILES['file']
    file_extension = file.name.split('.')[-1].lower()
    
    if file_extension not in ['csv', 'xlsx', 'xls']:
        return Response({'error': 'Unsupported file format. Please use CSV or Excel.'}, 
                        status=status.HTTP_400_BAD_REQUEST)
    
    # Read file content
    file_content = file.read()
    
    # Default is to update existing accounts, can be overridden
    update_existing = request.data.get('update_existing', 'true').lower() == 'true'
    
    # Import accounts
    result = import_gl_accounts(file_content, file_extension, update_existing)
    
    return Response(result.to_dict())


@api_view(['POST'])
@permission_classes([IsAuthenticated, IsAccountant])
@parser_classes([MultiPartParser, FormParser])
def batch_import_suppliers(request):
    """
    API endpoint to import suppliers from a CSV or Excel file.
    Includes support for contacts and bank accounts.
    """
    if 'file' not in request.FILES:
        return Response({'error': 'No file provided'}, status=status.HTTP_400_BAD_REQUEST)
    
    file = request.FILES['file']
    file_extension = file.name.split('.')[-1].lower()
    
    if file_extension not in ['csv', 'xlsx', 'xls']:
        return Response({'error': 'Unsupported file format. Please use CSV or Excel.'}, 
                        status=status.HTTP_400_BAD_REQUEST)
    
    # Read file content
    file_content = file.read()
    
    # Default is to update existing suppliers, can be overridden
    update_existing = request.data.get('update_existing', 'true').lower() == 'true'
    
    # Import suppliers
    result = import_suppliers(file_content, file_extension, update_existing)
    
    return Response(result.to_dict())


@api_view(['POST'])
@permission_classes([IsAuthenticated, IsAccountant])
@parser_classes([MultiPartParser, FormParser])
def batch_import_articles(request):
    """
    API endpoint to import articles from a CSV or Excel file.
    """
    if 'file' not in request.FILES:
        return Response({'error': 'No file provided'}, status=status.HTTP_400_BAD_REQUEST)
    
    file = request.FILES['file']
    file_extension = file.name.split('.')[-1].lower()
    
    if file_extension not in ['csv', 'xlsx', 'xls']:
        return Response({'error': 'Unsupported file format. Please use CSV or Excel.'}, 
                        status=status.HTTP_400_BAD_REQUEST)
    
    # Read file content
    file_content = file.read()
    
    # Default is to update existing articles, can be overridden
    update_existing = request.data.get('update_existing', 'true').lower() == 'true'
    
    # Import articles
    result = import_articles(file_content, file_extension, update_existing)
    
    return Response(result.to_dict())


@api_view(['GET'])
@permission_classes([IsAuthenticated])
def get_status_history(request, model_type, object_id):
    """Get status change history for an invoice, payment batch, or advance payment"""
    try:
        # Only admin users can access this
        # Readable by every authenticated user: the objects themselves are already role-scoped
            
        # Get the content type for the model
        model_map = {
            'invoice': Invoice,
            'payment': PaymentBatch,
            'advance': Advance
        }
        
        if model_type not in model_map:
            return Response(
                {"detail": f"Invalid model type: {model_type}. Must be 'invoice', 'payment', or 'advance'."},
                status=status.HTTP_400_BAD_REQUEST
            )
            
        model_class = model_map[model_type]
        content_type = ContentType.objects.get_for_model(model_class)
        
        # Check if the object exists
        try:
            model_class.objects.get(id=object_id)
        except model_class.DoesNotExist:
            return Response(
                {"detail": f"{model_type.capitalize()} with id {object_id} does not exist."},
                status=status.HTTP_404_NOT_FOUND
            )
        
        # Get the status history
        history = StatusHistory.objects.filter(
            content_type=content_type,
            object_id=object_id
        ).order_by('changed_at')
        
        # Log the number of history records found
        logger = logging.getLogger(__name__)
        logger.info(f"Found {history.count()} status history records for {model_type} with ID {object_id}")
        
        # Format the results
        result = []
        for entry in history:
            # Get user name with a safer approach
            user_name = None
            if entry.changed_by:
                if hasattr(entry.changed_by, 'get_full_name') and callable(getattr(entry.changed_by, 'get_full_name')):
                    user_name = entry.changed_by.get_full_name()
                elif hasattr(entry.changed_by, 'name'):
                    user_name = entry.changed_by.name
                elif hasattr(entry.changed_by, 'email'):
                    user_name = entry.changed_by.email
                else:
                    user_name = str(entry.changed_by)
            
            result.append({
                'id': str(entry.id),
                'from_status': entry.from_status,
                'to_status': entry.to_status,
                'changed_at': entry.changed_at.isoformat(),
                'changed_by': user_name
            })
            
        return Response(result)
    except Exception as e:
        logger = logging.getLogger(__name__)
        logger.error(f"Error retrieving status history for {model_type} {object_id}: {str(e)}")
        return Response(
            {"detail": f"Error retrieving status history: {str(e)}"},
            status=status.HTTP_500_INTERNAL_SERVER_ERROR
        )


@api_view(['POST'])
@permission_classes([IsAuthenticated, IsTreasury])
def create_payment_batch_from_selected_advances(request):
    """
    API endpoint to create payment batches from selected advances.
    Groups advances by supplier code and currency.
    
    Expected payload:
    {
        "advance_ids": ["uuid1", "uuid2", ...],
        "payment_data": [
            {
                "advance_id": "uuid1",
                "amount_applied": 100.00
            },
            ...
        ],
        "payment_date": "2023-05-01"  // Optional, defaults to today
    }
    
    If payment_data is not provided, full payment of remaining amount is assumed.
    """
    if request.method == 'POST':
        try:
            # Extract selected advance IDs from request
            selected_advance_ids = request.data.get('advance_ids', [])
            payment_data = request.data.get('payment_data', [])
            payment_date = request.data.get('payment_date', timezone.now().date().isoformat())
            
            # Convert payment_date to date object if it's a string
            if isinstance(payment_date, str):
                try:
                    payment_date = datetime.strptime(payment_date, '%Y-%m-%d').date()
                except ValueError:
                    payment_date = timezone.now().date()
            
            if not selected_advance_ids:
                return Response({
                    'status': 'error',
                    'message': 'No advances selected'
                }, status=status.HTTP_400_BAD_REQUEST)
                
            # Fetch selected advances
            advances = Advance.objects.filter(id__in=selected_advance_ids)
            
            # Check if advances exist
            if not advances.exists():
                return Response({
                    'status': 'error',
                    'message': 'Selected advances not found'
                }, status=status.HTTP_404_NOT_FOUND)
                
            # Create a dictionary of payment data by advance ID for easier lookup
            payment_data_dict = {}
            if payment_data:
                for item in payment_data:
                    advance_id = item.get('advance_id')
                    if advance_id:
                        payment_data_dict[advance_id] = item
            
            # Group advances by supplier code and currency
            advance_groups = {}
            for advance in advances:
                key = f"{advance.code_tiers}_{advance.currency_id}"
                if key not in advance_groups:
                    advance_groups[key] = []
                advance_groups[key].append(advance)
                
            # Create payment batches for each group
            payment_batches = []
            for group_key, group_advances in advance_groups.items():
                code_tiers, currency_id = group_key.split('_')
                currency = Currency.objects.get(code=currency_id)
                
                # Use the first advance as a template for common values
                first_advance = group_advances[0]
                
                # Calculate total amount first, considering payment_data if provided
                total_amount = 0
                advances_with_payments = []
                
                for advance in group_advances:
                    # Get payment data for this advance, or use defaults
                    advance_payment = payment_data_dict.get(str(advance.id), {})
                    amount_applied = advance_payment.get('amount_applied')
                    
                    # If no amount_applied provided or invalid, use remaining amount (full payment)
                    if amount_applied is None or not isinstance(amount_applied, (int, float, Decimal)):
                        amount_applied = advance.remaining_amount
                    else:
                        # Convert to Decimal for consistency
                        amount_applied = Decimal(str(amount_applied))
                    
                    # Skip advances with zero payment amount
                    if amount_applied <= 0:
                        logger.info(f"Skipping advance {advance.reference} with zero payment amount")
                        continue
                    
                    # Cap amount_applied to the remaining amount
                    if amount_applied > advance.remaining_amount:
                        amount_applied = advance.remaining_amount
                        logger.info(f"Capped payment for advance {advance.reference} to remaining amount {advance.remaining_amount}")
                        
                    # Add to total
                    total_amount += amount_applied
                    
                    # Track advances that will actually be added to the batch
                    advances_with_payments.append({
                        'advance': advance,
                        'amount_applied': amount_applied
                    })
                
                # Skip creating batch if no valid payments
                if not advances_with_payments:
                    logger.info(f"Skipping batch creation for {code_tiers} {currency_id} due to no valid payments")
                    continue
                
                # Generate batch number (timestamp-based)
                batch_number = f"PB-ADV-{timezone.now().strftime('%Y%m%d-%H%M%S')}"
                
                # Log the calculated total
                logger.info(f"Creating payment batch {batch_number} with total_amount: {total_amount}")
                
                # Look up the supplier by code_tiers
                try:
                    supplier = Supplier.objects.get(code=code_tiers)
                except Supplier.DoesNotExist:
                    logger.error(f"Supplier with code {code_tiers} not found")
                    continue
                
                # Create payment batch with the pre-calculated total
                payment_batch = PaymentBatch.objects.create(
                    batch_number=batch_number,
                    code_tiers=code_tiers,
                    supplier=supplier,  # Add the supplier reference
                    currency=currency,
                    fx_rate=first_advance.fx_rate,
                    payment_date=payment_date,
                    type='batch' if len(advances_with_payments) > 1 else 'single',
                    created_by=request.user,
                    total_amount=total_amount,  # Use the pre-calculated total
                    invoice_count=len(advances_with_payments)  # Set the invoice count
                )
                
                # Add advances to payment batch - we need actual invoices
                for payment_info in advances_with_payments:
                    advance = payment_info['advance']
                    amount_applied = payment_info['amount_applied']
                    
                    # We need to create a placeholder invoice for advances
                    # Since payment lines require an invoice, but are also linked to the advance
                    # Create a dummy invoice with the advance details
                    dummy_invoice = Invoice.objects.create(
                        invoice_number=f"ADV-{advance.reference}",
                        code_tiers=advance.code_tiers,
                        supplier=advance.supplier,
                        currency=advance.currency,
                        fx_rate=advance.fx_rate,
                        invoice_date=advance.payment_date,
                        total_ht=advance.amount,
                        total_ttc=advance.amount,
                        remaining_amount=advance.amount,  # Set to full amount initially
                        status='approved',  # Use 'approved' status to match normal invoice flow
                        created_by=request.user,
                        from_advance=True  # Add a flag indicating this is from an advance
                    )
                    
                    # Now create the payment line
                    payment_line = PaymentLine.objects.create(
                        batch=payment_batch,
                        invoice=dummy_invoice,
                        amount_applied=amount_applied,
                        inv_fx_rate=advance.fx_rate,
                        advance=advance  # Link to the advance
                    )
                    
                    # Update the advance's remaining amount, but don't change the status yet
                    # The status will be updated when the payment batch is marked as paid
                    advance.remaining_amount -= amount_applied
                    advance.save()
                    
                    # Log each payment line creation
                    logger.info(f"Added payment line for advance {advance.reference} with amount {amount_applied}")
                
                payment_batches.append(payment_batch)
                
                # Log the final payment batch
                logger.info(f"Created payment batch ID: {payment_batch.id}, number: {batch_number} with total: {payment_batch.total_amount}")
            
            return Response({
                'status': 'success',
                'message': f'Created {len(payment_batches)} payment batches from {len(advances_with_payments)} advances',
                'payment_batch_ids': [str(batch.id) for batch in payment_batches],
                'redirect_to': str(payment_batches[0].id) if payment_batches else None
            }, status=status.HTTP_201_CREATED)
            
        except Exception as e:
            logger.error(f"Error creating payment batch: {str(e)}")
            return Response({
                'status': 'error',
                'message': str(e)
            }, status=status.HTTP_400_BAD_REQUEST)
    else:
        return Response({
            'status': 'error',
            'message': 'Invalid request method'
        }, status=status.HTTP_405_METHOD_NOT_ALLOWED)


@api_view(['GET'])
@permission_classes([IsAuthenticated, IsLedgerViewer])
def double_entry_transactions(request):
    """
    Get double entry transactions for accounting.
    
    This endpoint generates double entry accounting transactions based on
    posted invoices, payments, and advances.
    
    Query Parameters:
    - invoice_date_from: Filter by invoice date from (YYYY-MM-DD)
    - invoice_date_to: Filter by invoice date to (YYYY-MM-DD)
    - payment_date_from: Filter by payment date from (YYYY-MM-DD) 
    - payment_date_to: Filter by payment date to (YYYY-MM-DD)
    - supplier_code: Filter by supplier code
    """
    # Extract filter parameters
    filter_criteria = {}
    
    if 'invoice_date_from' in request.query_params:
        try:
            filter_criteria['invoice_date_from'] = datetime.strptime(
                request.query_params['invoice_date_from'], '%Y-%m-%d'
            ).date()
        except ValueError:
            return Response(
                {'error': 'Invalid invoice_date_from format. Use YYYY-MM-DD.'},
                status=status.HTTP_400_BAD_REQUEST
            )
    
    if 'invoice_date_to' in request.query_params:
        try:
            filter_criteria['invoice_date_to'] = datetime.strptime(
                request.query_params['invoice_date_to'], '%Y-%m-%d'
            ).date()
        except ValueError:
            return Response(
                {'error': 'Invalid invoice_date_to format. Use YYYY-MM-DD.'},
                status=status.HTTP_400_BAD_REQUEST
            )
    
    if 'payment_date_from' in request.query_params:
        try:
            filter_criteria['payment_date_from'] = datetime.strptime(
                request.query_params['payment_date_from'], '%Y-%m-%d'
            ).date()
        except ValueError:
            return Response(
                {'error': 'Invalid payment_date_from format. Use YYYY-MM-DD.'},
                status=status.HTTP_400_BAD_REQUEST
            )
    
    if 'payment_date_to' in request.query_params:
        try:
            filter_criteria['payment_date_to'] = datetime.strptime(
                request.query_params['payment_date_to'], '%Y-%m-%d'
            ).date()
        except ValueError:
            return Response(
                {'error': 'Invalid payment_date_to format. Use YYYY-MM-DD.'},
                status=status.HTTP_400_BAD_REQUEST
            )
    
    if 'supplier_code' in request.query_params:
        filter_criteria['supplier_code'] = request.query_params['supplier_code']
    
    # Generate and serialize transactions
    try:
        transactions = generate_all_double_entry_transactions(filter_criteria)
        serialized_transactions = [serialize_transaction(t) for t in transactions]
        
        # Calculate some summary statistics
        total_debit = sum(t['total_debit'] for t in serialized_transactions)
        total_credit = sum(t['total_credit'] for t in serialized_transactions)
        
        result = {
            'transactions': serialized_transactions,
            'summary': {
                'transaction_count': len(serialized_transactions),
                'total_debit': total_debit,
                'total_credit': total_credit,
                'is_balanced': abs(total_debit - total_credit) < 0.01
            }
        }
        
        return Response(result, status=status.HTTP_200_OK)
    
    except Exception as e:
        return Response(
            {'error': f'Error generating transactions: {str(e)}'},
            status=status.HTTP_500_INTERNAL_SERVER_ERROR
        )


class AccountingExportAPIView(APIView):
    """
    API endpoint to export accounting data in JSON format.
    """
    permission_classes = [IsAuthenticated, IsLedgerViewer]
    
    def get(self, request, *args, **kwargs):
        """Get accounting data export in JSON format"""
        try:
            # Parse filter parameters
            filter_criteria = {}
            
            if 'invoice_date_from' in request.query_params:
                try:
                    filter_criteria['invoice_date_from'] = datetime.strptime(
                        request.query_params['invoice_date_from'], '%Y-%m-%d'
                    ).date()
                except ValueError:
                    return Response(
                        {'error': 'Invalid invoice_date_from format. Use YYYY-MM-DD.'},
                        status=status.HTTP_400_BAD_REQUEST
                    )
            
            if 'invoice_date_to' in request.query_params:
                try:
                    filter_criteria['invoice_date_to'] = datetime.strptime(
                        request.query_params['invoice_date_to'], '%Y-%m-%d'
                    ).date()
                except ValueError:
                    return Response(
                        {'error': 'Invalid invoice_date_to format. Use YYYY-MM-DD.'},
                        status=status.HTTP_400_BAD_REQUEST
                    )
            
            if 'payment_date_from' in request.query_params:
                try:
                    filter_criteria['payment_date_from'] = datetime.strptime(
                        request.query_params['payment_date_from'], '%Y-%m-%d'
                    ).date()
                except ValueError:
                    return Response(
                        {'error': 'Invalid payment_date_from format. Use YYYY-MM-DD.'},
                        status=status.HTTP_400_BAD_REQUEST
                    )
            
            if 'payment_date_to' in request.query_params:
                try:
                    filter_criteria['payment_date_to'] = datetime.strptime(
                        request.query_params['payment_date_to'], '%Y-%m-%d'
                    ).date()
                except ValueError:
                    return Response(
                        {'error': 'Invalid payment_date_to format. Use YYYY-MM-DD.'},
                        status=status.HTTP_400_BAD_REQUEST
                    )
            
            if 'supplier_code' in request.query_params:
                filter_criteria['supplier_code'] = request.query_params['supplier_code']
            
            # Generate transactions with filter_criteria dictionary
            transactions = generate_all_double_entry_transactions(filter_criteria)
            
            # Format response
            response_data = {
                'transactions': [serialize_transaction(t) for t in transactions],
                'summary': {
                    'transaction_count': len(transactions),
                    'total_debit': sum(t['total_debit'] for t in transactions),
                    'total_credit': sum(t['total_credit'] for t in transactions),
                    'is_balanced': all(t['is_balanced'] for t in transactions),
                }
            }
            
            return Response(response_data)
            
        except Exception as e:
            logger.error(f"Error generating accounting export: {str(e)}")
            return Response(
                {"error": _("Failed to generate accounting export"), "details": str(e)},
                status=status.HTTP_500_INTERNAL_SERVER_ERROR
            )


class AccountingExportExcelView(APIView):
    """
    API endpoint to export accounting data in Excel format.
    """
    permission_classes = [IsAuthenticated, IsLedgerViewer]
    
    def get(self, request, *args, **kwargs):
        """Get accounting data export in Excel format"""
        try:
            # Parse filter parameters
            filter_criteria = {}
            
            if 'invoice_date_from' in request.query_params:
                try:
                    filter_criteria['invoice_date_from'] = datetime.strptime(
                        request.query_params['invoice_date_from'], '%Y-%m-%d'
                    ).date()
                except ValueError:
                    return Response(
                        {'error': 'Invalid invoice_date_from format. Use YYYY-MM-DD.'},
                        status=status.HTTP_400_BAD_REQUEST
                    )
            
            if 'invoice_date_to' in request.query_params:
                try:
                    filter_criteria['invoice_date_to'] = datetime.strptime(
                        request.query_params['invoice_date_to'], '%Y-%m-%d'
                    ).date()
                except ValueError:
                    return Response(
                        {'error': 'Invalid invoice_date_to format. Use YYYY-MM-DD.'},
                        status=status.HTTP_400_BAD_REQUEST
                    )
            
            if 'payment_date_from' in request.query_params:
                try:
                    filter_criteria['payment_date_from'] = datetime.strptime(
                        request.query_params['payment_date_from'], '%Y-%m-%d'
                    ).date()
                except ValueError:
                    return Response(
                        {'error': 'Invalid payment_date_from format. Use YYYY-MM-DD.'},
                        status=status.HTTP_400_BAD_REQUEST
                    )
            
            if 'payment_date_to' in request.query_params:
                try:
                    filter_criteria['payment_date_to'] = datetime.strptime(
                        request.query_params['payment_date_to'], '%Y-%m-%d'
                    ).date()
                except ValueError:
                    return Response(
                        {'error': 'Invalid payment_date_to format. Use YYYY-MM-DD.'},
                        status=status.HTTP_400_BAD_REQUEST
                    )
            
            if 'supplier_code' in request.query_params:
                filter_criteria['supplier_code'] = request.query_params['supplier_code']
            
            # Generate transactions with filter_criteria dictionary
            transactions = generate_all_double_entry_transactions(filter_criteria)
            
            # Serialize all transactions first
            serialized_transactions = [serialize_transaction(t) for t in transactions]
            
            # Create Excel file
            output = io.BytesIO()
            workbook = xlsxwriter.Workbook(output)
            worksheet = workbook.add_worksheet("Export Comptable")
            
            # Add header row
            headers = [
                'Date', 'Référence', 'Description', 'Type de Transaction', 
                'Compte GL', 'Description du Compte', 'Débit', 'Crédit', 
                'Devise', 'Montant en Devise', 'Taux de Change'
            ]
            
            # Define formats
            header_format = workbook.add_format({'bold': True, 'bg_color': '#DDDDDD'})
            date_format = workbook.add_format({'num_format': 'yyyy-mm-dd'})
            number_format = workbook.add_format({'num_format': '#,##0.00'})
            
            # Write headers
            for col, header in enumerate(headers):
                worksheet.write(0, col, header, header_format)
            
            # Write data rows
            row = 1
            for serialized in serialized_transactions:
                for line in serialized['lines']:
                    worksheet.write(row, 0, serialized['date'], date_format)
                    worksheet.write(row, 1, serialized['reference'])
                    
                    # Translate description to French
                    description = serialized['description']
                    if description.startswith("Invoice "):
                        description = description.replace("Invoice ", "Facture ")
                    elif description.startswith("Payment "):
                        description = description.replace("Payment ", "Paiement ")
                    elif description.startswith("Advance "):
                        description = description.replace("Advance ", "Avance ")
                    elif description.startswith("Exchange difference"):
                        description = description.replace("Exchange difference", "Différence de change")
                    elif description.startswith("Apply advance"):
                        description = description.replace("Apply advance", "Application d'avance")
                        
                    worksheet.write(row, 2, description)
                    
                    # Translate transaction types to French
                    transaction_type = serialized['transaction_type'].replace('_', ' ')
                    fr_transaction_type = transaction_type
                    if transaction_type == 'invoice':
                        fr_transaction_type = 'Facture'
                    elif transaction_type == 'payment':
                        fr_transaction_type = 'Paiement'
                    elif transaction_type == 'advance':
                        fr_transaction_type = 'Avance'
                    elif transaction_type == 'advance application':
                        fr_transaction_type = 'Application d\'Avance'
                    elif transaction_type == 'exchange difference':
                        fr_transaction_type = 'Différence de Change'
                    
                    worksheet.write(row, 3, fr_transaction_type)
                    worksheet.write(row, 4, line['gl_account'])
                    
                    # Translate line description to French
                    line_description = line['description']
                    if line_description.startswith("Invoice line"):
                        line_description = line_description.replace("Invoice line", "Ligne de facture")
                    elif line_description.startswith("VAT on invoice"):
                        line_description = line_description.replace("VAT on invoice", "TVA sur facture")
                    elif line_description.startswith("Invoice "):
                        line_description = line_description.replace("Invoice ", "Facture ")
                    elif line_description.startswith("Payment to"):
                        line_description = line_description.replace("Payment to", "Paiement à")
                    elif line_description.startswith("Payment from bank account"):
                        line_description = "Paiement depuis compte bancaire"
                    elif line_description.startswith("Exchange gain"):
                        line_description = line_description.replace("Exchange gain", "Gain de change")
                    elif line_description.startswith("Exchange loss"):
                        line_description = line_description.replace("Exchange loss", "Perte de change")
                    elif line_description.startswith("Advance to"):
                        line_description = line_description.replace("Advance to", "Avance à")
                    elif line_description.startswith("Apply advance to"):
                        line_description = line_description.replace("Apply advance to", "Application d'avance à")
                    elif line_description.startswith("Clear advance against"):
                        line_description = line_description.replace("Clear advance against", "Compensation d'avance contre")
                        
                    worksheet.write(row, 5, line_description)
                    worksheet.write(row, 6, line['debit'], number_format)
                    worksheet.write(row, 7, line['credit'], number_format)
                    if 'currency' in line and line['currency']:
                        worksheet.write(row, 8, line['currency'])
                        worksheet.write(row, 9, line.get('amount_currency', 0), number_format)
                        worksheet.write(row, 10, line.get('exchange_rate', 0), number_format)
                    row += 1
            
            # Add summary sheet
            summary_sheet = workbook.add_worksheet("Résumé")
            summary_sheet.write(0, 0, "Nombre de Transactions", header_format)
            summary_sheet.write(0, 1, len(serialized_transactions))
            summary_sheet.write(1, 0, "Total Débit", header_format)
            summary_sheet.write(1, 1, sum(t['total_debit'] for t in serialized_transactions), number_format)
            summary_sheet.write(2, 0, "Total Crédit", header_format)
            summary_sheet.write(2, 1, sum(t['total_credit'] for t in serialized_transactions), number_format)
            summary_sheet.write(3, 0, "Est Équilibré", header_format)
            summary_sheet.write(3, 1, "Oui" if all(t['is_balanced'] for t in serialized_transactions) else "Non")
            
            # Auto-adjust column widths
            for i, width in enumerate([12, 15, 40, 20, 15, 40, 15, 15, 10, 18, 15]):
                worksheet.set_column(i, i, width)
            
            # Close the workbook to write changes to output
            workbook.close()
            
            # Save the file to disk for document record
            try:
                # Import Document model
                try:
                    from documents.models import Document
                    from django.core.files import File
                except ImportError:
                    Document = None
                
                # Create the export directory if it doesn't exist
                export_dir = os.path.join(settings.MEDIA_ROOT, 'accounting', 'export')
                os.makedirs(export_dir, exist_ok=True)
                
                # Generate the file path and name
                filename = f"export_comptable_{datetime.now().strftime('%Y%m%d_%H%M%S')}.xlsx"
                file_path = os.path.join(export_dir, filename)
                
                # Save the Excel file to disk
                with open(file_path, 'wb') as file:
                    file.write(output.getvalue())
                
                # Create Document record if Document model is available
                document = None
                if Document is not None:
                    try:
                        # Get the user who created the file
                        user = request.user
                        
                        # Create a Document instance
                        with open(file_path, 'rb') as f:
                            document = Document(
                                title=f"Export Comptable {datetime.now().strftime('%Y-%m-%d')}",
                                description=f"Export comptable au format Excel avec {len(serialized_transactions)} transactions",
                                document_type="report",
                                uploaded_by=user
                            )
                            document.file.save(filename, File(f), save=False)
                            document.save()
                            
                        logger.info(f"Document record created for Excel export: {file_path}")
                    except Exception as e:
                        logger.error(f"Error creating document record for Excel export: {str(e)}")
                
            except Exception as e:
                logger.error(f"Error saving Excel file to disk: {str(e)}")
            
            # Set file response
            output.seek(0)
            
            response = HttpResponse(
                output.read(),
                content_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
            )
            response['Content-Disposition'] = f'attachment; filename="{filename}"'
            return response
            
        except Exception as e:
            logger.error(f"Error generating Excel accounting export: {str(e)}")
            return Response(
                {"error": _("Failed to generate Excel accounting export"), "details": str(e)},
                status=status.HTTP_500_INTERNAL_SERVER_ERROR
            )


@api_view(['GET'])
@permission_classes([IsAuthenticated, IsAdminRole])
def get_audit_trails(request):
    """Get audit trails for all models"""
    try:
        # Only admin users can access this
        if not request.user.is_staff and not request.user.is_superuser:
            return Response(
                {"detail": "You do not have permission to perform this action."},
                status=status.HTTP_403_FORBIDDEN
            )
            
        # Parse query parameters
        model_type = request.query_params.get('model_type')
        start_date = request.query_params.get('start_date')
        end_date = request.query_params.get('end_date')
        user_id = request.query_params.get('user_id')
        limit = int(request.query_params.get('limit', 100))
        offset = int(request.query_params.get('offset', 0))
        
        # Map model names to actual models
        model_map = {
            'invoice': Invoice,
            'payment': PaymentBatch,
            'advance': Advance
        }
        
        # Base query
        query = StatusHistory.objects.all()
        
        # Apply filters
        if model_type and model_type in model_map:
            content_type = ContentType.objects.get_for_model(model_map[model_type])
            query = query.filter(content_type=content_type)
        
        if start_date:
            query = query.filter(changed_at__gte=start_date)
            
        if end_date:
            query = query.filter(changed_at__lte=end_date)
            
        if user_id:
            query = query.filter(changed_by_id=user_id)
        
        # Count total before pagination
        total_count = query.count()
        
        # Order and paginate
        query = query.order_by('-changed_at')[offset:offset+limit]
        
        # Format the results
        result = []
        for entry in query:
            # Get user name
            user_name = None
            if entry.changed_by:
                if hasattr(entry.changed_by, 'get_full_name') and callable(getattr(entry.changed_by, 'get_full_name')):
                    user_name = entry.changed_by.get_full_name()
                elif hasattr(entry.changed_by, 'name'):
                    user_name = entry.changed_by.name
                elif hasattr(entry.changed_by, 'email'):
                    user_name = entry.changed_by.email
                else:
                    user_name = str(entry.changed_by)
            
            # Get object info based on content type
            object_info = {"id": str(entry.object_id)}
            try:
                if entry.content_type.model == 'invoice':
                    invoice = Invoice.objects.get(id=entry.object_id)
                    object_info.update({
                        "number": invoice.invoice_number,
                        "supplier": invoice.supplier.legal_name,
                        "amount": str(invoice.total_ttc)
                    })
                elif entry.content_type.model == 'paymentbatch':
                    payment = PaymentBatch.objects.get(id=entry.object_id)
                    object_info.update({
                        "number": payment.batch_number,
                        "supplier": payment.supplier.legal_name,
                        "amount": str(payment.total_amount)
                    })
                elif entry.content_type.model == 'advance':
                    advance = Advance.objects.get(id=entry.object_id)
                    object_info.update({
                        "reference": advance.reference,
                        "supplier": advance.supplier.legal_name,
                        "amount": str(advance.amount)
                    })
            except:
                # If object doesn't exist anymore, just use what we have
                pass
            
            result.append({
                'id': str(entry.id),
                'model_type': entry.content_type.model,
                'object': object_info,
                'from_status': entry.from_status,
                'to_status': entry.to_status,
                'changed_at': entry.changed_at.isoformat(),
                'changed_by_id': entry.changed_by_id,
                'changed_by_name': user_name
            })
            
        return Response({
            'count': total_count,
            'next': None if offset + limit >= total_count else f"/api/audit-trails/?offset={offset+limit}&limit={limit}",
            'previous': None if offset == 0 else f"/api/audit-trails/?offset={max(0, offset-limit)}&limit={limit}",
            'results': result
        })
    except Exception as e:
        logger = logging.getLogger(__name__)
        logger.error(f"Error retrieving audit trails: {str(e)}")
        return Response(
            {"detail": f"Error retrieving audit trails: {str(e)}"},
            status=status.HTTP_500_INTERNAL_SERVER_ERROR
        )


@api_view(['GET'])
@permission_classes([IsAuthenticated, IsFinanceViewer])
def dashboard_insights(request):
    """
    Provides aggregated data for the dashboard insights page.
    Includes invoice status distribution, payment status, currency distribution,
    monthly invoice trends, and key metrics.
    """
    # Time period filter (default to last 12 months)
    months = int(request.query_params.get('months', 12))
    start_date = timezone.now().date().replace(day=1) - timezone.timedelta(days=months*30)
    
    # Get invoice status distribution
    invoice_status_distribution = Invoice.objects.filter(
        created_at__gte=start_date
    ).values('status').annotate(
        count=Count('id')
    ).order_by('status')

    # Get payment status distribution
    payment_status_distribution = PaymentBatch.objects.filter(
        created_at__gte=start_date
    ).values('status').annotate(
        count=Count('id')
    ).order_by('status')

    # Get advance status distribution
    advance_status_distribution = Advance.objects.filter(
        created_at__gte=start_date
    ).values('status').annotate(
        count=Count('id')
    ).order_by('status')

    # Get currency distribution for invoices
    # These values are in their native currencies (not converted to XOF)
    currency_distribution = Invoice.objects.filter(
        status__in=['draft', 'validated', 'approved', 'liability_posted', 'paid_partial']
    ).values('currency__code', 'currency__name').annotate(
        value=Sum('remaining_amount')
    ).order_by('-value')

    # Calculate today for due date calculations
    today = timezone.now().date()
    
    # Get all active invoices to calculate due amounts
    active_invoices = Invoice.objects.filter(
        status__in=['draft', 'validated', 'approved', 'liability_posted', 'paid_partial']
    ).select_related('supplier', 'currency')
    
    # Calculate due amounts by currency and total due amount in XOF
    due_invoices = []
    due_by_currency = {}
    total_due_amount = 0
    
    for invoice in active_invoices:
        # Calculate due date based on supplier payment terms method
        if invoice.supplier.payment_terms_eom:
            # Calculate end of invoice month
            last_day_of_month = (invoice.invoice_date.replace(day=28) + timedelta(days=4)).replace(day=1) - timedelta(days=1)
            # Add payment terms days to end of month
            due_date = last_day_of_month + timedelta(days=invoice.supplier.payment_terms)
        else:
            # Standard method: directly from invoice date
            due_date = invoice.invoice_date + timedelta(days=invoice.supplier.payment_terms)
        
        # Only include invoices that are due today or in the future
        if due_date >= today:
            due_invoices.append(invoice)
            
            # Add to due by currency
            currency_code = invoice.currency.code
            if currency_code not in due_by_currency:
                due_by_currency[currency_code] = {
                    'code': currency_code,
                    'name': invoice.currency.name,
                    'value': 0
                }
            due_by_currency[currency_code]['value'] += invoice.remaining_amount
            
            # Convert to XOF for total
            if currency_code == 'XOF':
                total_due_amount += invoice.remaining_amount
            else:
                total_due_amount += invoice.remaining_amount * invoice.fx_rate
    
    # Format due by currency for response
    due_currency_distribution = [
        {'name': f"{item['code']} - {item['name']}", 'value': item['value']}
        for item in due_by_currency.values()
    ]

    # Get monthly invoice trends
    monthly_invoices = []
    current_date = timezone.now().date()
    
    for i in range(min(months, 12)):  # Limit to 12 months max
        month_start = (current_date.replace(day=1) - timezone.timedelta(days=i*30)).replace(day=1)
        month_end = month_start.replace(
            day=28 if month_start.month == 2 and not month_start.year % 4 == 0 
            else 30 if month_start.month in [4, 6, 9, 11]
            else 31
        )
        
        # Get invoice data for the month
        month_invoices = Invoice.objects.filter(
            invoice_date__gte=month_start,
            invoice_date__lte=month_end
        )
        
        month_data = {
            'month': month_start.strftime('%b %Y'),
            'count': month_invoices.count(),
            'amount': month_invoices.aggregate(total=Sum('total_ttc'))['total'] or 0
        }
        monthly_invoices.append(month_data)
    
    # Reverse to get chronological order
    monthly_invoices.reverse()

    # Get top suppliers by invoice amount
    top_suppliers = Invoice.objects.filter(
        created_at__gte=start_date
    ).values('supplier__legal_name').annotate(
        amount=Sum('total_ttc')
    ).order_by('-amount')[:5]
    
    # Convert supplier data to the format expected by the frontend
    top_suppliers_data = [
        {'supplier': item['supplier__legal_name'], 'amount': item['amount']}
        for item in top_suppliers
    ]

    # Calculate key metrics
    # 1. Outstanding amount (unpaid invoices) - explicitly convert all currencies to XOF
    outstanding_invoices = Invoice.objects.filter(
        status__in=['draft', 'validated', 'approved', 'liability_posted', 'paid_partial']
    )
    
    # Calculate total with proper currency conversion to XOF
    outstanding_amount = 0
    for invoice in outstanding_invoices:
        if invoice.currency.code == 'XOF':
            # No conversion needed for XOF
            outstanding_amount += invoice.remaining_amount
        else:
            # Convert to XOF using the stored exchange rate
            outstanding_amount += invoice.remaining_amount * invoice.fx_rate
    
    # 2. Monthly invoiced (current month)
    current_month_start = current_date.replace(day=1)
    monthly_invoiced = Invoice.objects.filter(
        invoice_date__gte=current_month_start
    ).aggregate(total=Sum('total_ttc'))['total'] or 0
    
    # 3. Monthly paid (current month)
    monthly_paid = PaymentBatch.objects.filter(
        payment_date__gte=current_month_start,
        status__in=['paid', 'posted']
    ).aggregate(total=Sum('total_amount'))['total'] or 0
    
    # 4. Overdue invoice percentage
    overdue_invoices = Invoice.objects.filter(
        status__in=['validated', 'approved', 'liability_posted', 'paid_partial'],
        invoice_date__lt=timezone.now().date() - timezone.timedelta(days=30)
    ).count()
    
    total_active_invoices = Invoice.objects.filter(
        status__in=['validated', 'approved', 'liability_posted', 'paid_partial']
    ).count()
    
    overdue_invoice_percent = (
        (overdue_invoices / total_active_invoices) * 100
        if total_active_invoices > 0 else 0
    )
    
    # 5. Advance metrics
    total_advance_issued = Advance.objects.filter(
        status__in=['approved', 'posted', 'applied', 'cleared']
    ).aggregate(total=Sum('amount'))['total'] or 0
    
    remaining_advances = Advance.objects.filter(
        status__in=['approved', 'posted', 'applied']
    ).aggregate(total=Sum('remaining_amount'))['total'] or 0
    
    advance_utilization = (
        ((total_advance_issued - remaining_advances) / total_advance_issued) * 100
        if total_advance_issued > 0 else 0
    )

    # Format data for response
    response_data = {
        'invoiceStatusData': [
            {'name': status['status'], 'value': status['count']}
            for status in invoice_status_distribution
        ],
        'paymentStatusData': [
            {'name': status['status'], 'value': status['count']}
            for status in payment_status_distribution
        ],
        'advanceStatusData': [
            {'name': status['status'], 'value': status['count']}
            for status in advance_status_distribution
        ],
        'currencyDistributionData': [
            {'name': f"{item['currency__code']} - {item['currency__name']}", 'value': item['value']}
            for item in currency_distribution
        ],
        'monthlyInvoiceData': monthly_invoices,
        'topSuppliersData': top_suppliers_data,
        'metrics': {
            'outstandingAmount': outstanding_amount,
            'monthlyInvoiced': monthly_invoiced,
            'monthlyPaid': monthly_paid,
            'advanceUtilization': float(advance_utilization),
            'totalAdvanceIssued': total_advance_issued,
            'remainingAdvances': remaining_advances,
            'overdueInvoicePercent': float(overdue_invoice_percent),
        },
        'dueCurrencyDistribution': due_currency_distribution,
        'totalDueAmount': total_due_amount,
    }
    
    return Response(response_data)


@api_view(['GET'])
@permission_classes([IsAuthenticated, IsFinanceViewer])
def overdue_amounts(request):
    """
    Provides overdue amounts data for the dashboard.
    Returns total overdue amount and currency distribution.
    """
    # Calculate today for due date calculations
    today = timezone.now().date()
    
    # Get all active invoices to calculate overdue amounts
    active_invoices = Invoice.objects.filter(
        status__in=['draft', 'validated', 'approved', 'liability_posted', 'paid_partial']
    ).select_related('supplier', 'currency')
    
    # Calculate overdue amounts by currency and total overdue amount in XOF
    overdue_by_currency = {}
    total_overdue_amount = 0
    
    for invoice in active_invoices:
        # Calculate due date based on supplier payment terms method
        if invoice.supplier.payment_terms_eom:
            # Calculate end of invoice month
            last_day_of_month = (invoice.invoice_date.replace(day=28) + timedelta(days=4)).replace(day=1) - timedelta(days=1)
            # Add payment terms days to end of month
            due_date = last_day_of_month + timedelta(days=invoice.supplier.payment_terms)
        else:
            # Standard method: directly from invoice date
            due_date = invoice.invoice_date + timedelta(days=invoice.supplier.payment_terms)
        
        # Check if invoice is overdue (due date has already passed)
        if due_date < today:
            # Add to overdue by currency
            currency_code = invoice.currency.code
            if currency_code not in overdue_by_currency:
                overdue_by_currency[currency_code] = {
                    'code': currency_code,
                    'name': invoice.currency.name,
                    'value': 0
                }
            overdue_by_currency[currency_code]['value'] += invoice.remaining_amount
            
            # Convert to XOF for total
            if currency_code == 'XOF':
                total_overdue_amount += invoice.remaining_amount
            else:
                total_overdue_amount += invoice.remaining_amount * invoice.fx_rate
    
    # Format overdue by currency for response
    overdue_currency_distribution = [
        {'name': f"{item['code']} - {item['name']}", 'value': item['value']}
        for item in overdue_by_currency.values()
    ]
    
    # Format response data
    response_data = {
        'overdueCurrencyDistribution': overdue_currency_distribution,
        'totalOverdueAmount': total_overdue_amount,
    }
    
    return Response(response_data)


@api_view(['GET'])
@permission_classes([IsAuthenticated, IsFinanceViewer])
def invoice_insights(request):
    """
    Provides detailed invoice insights for analytics.
    Includes aging analysis, monthly trends, top outstanding invoices,
    supplier exposure, and GL distribution.
    """
    # Time period filter (default to last 12 months)
    months = int(request.query_params.get('months', 12))
    start_date = timezone.now().date().replace(day=1) - timezone.timedelta(days=months*30)
    
    # Calculate today for aging calculations
    today = timezone.now().date()
    
    # Get invoice aging buckets
    aging_data = []
    
    # 0-30 days
    amount_0_30 = Invoice.objects.filter(
        status__in=['draft', 'validated', 'approved', 'liability_posted', 'paid_partial'],
        invoice_date__gte=today - timezone.timedelta(days=30)
    ).aggregate(total=Sum('remaining_amount'))['total'] or 0
    
    aging_data.append({'bucket': '0-30', 'amount': amount_0_30})
    
    # 31-60 days
    amount_31_60 = Invoice.objects.filter(
        status__in=['draft', 'validated', 'approved', 'liability_posted', 'paid_partial'],
        invoice_date__lt=today - timezone.timedelta(days=30),
        invoice_date__gte=today - timezone.timedelta(days=60)
    ).aggregate(total=Sum('remaining_amount'))['total'] or 0
    
    aging_data.append({'bucket': '31-60', 'amount': amount_31_60})
    
    # 61-90 days
    amount_61_90 = Invoice.objects.filter(
        status__in=['draft', 'validated', 'approved', 'liability_posted', 'paid_partial'],
        invoice_date__lt=today - timezone.timedelta(days=60),
        invoice_date__gte=today - timezone.timedelta(days=90)
    ).aggregate(total=Sum('remaining_amount'))['total'] or 0
    
    aging_data.append({'bucket': '61-90', 'amount': amount_61_90})
    
    # 90+ days
    amount_90_plus = Invoice.objects.filter(
        status__in=['draft', 'validated', 'approved', 'liability_posted', 'paid_partial'],
        invoice_date__lt=today - timezone.timedelta(days=90)
    ).aggregate(total=Sum('remaining_amount'))['total'] or 0
    
    aging_data.append({'bucket': '90+', 'amount': amount_90_plus})
    
    # Get monthly invoice trends
    monthly_trends = []
    current_date = timezone.now().date()
    
    for i in range(min(months, 12)):  # Limit to 12 months max
        month_start = (current_date.replace(day=1) - timezone.timedelta(days=i*30)).replace(day=1)
        month_end = month_start.replace(
            day=28 if month_start.month == 2 and not month_start.year % 4 == 0 
            else 30 if month_start.month in [4, 6, 9, 11]
            else 31
        )
        
        # Get invoice data for the month
        month_invoices = Invoice.objects.filter(
            invoice_date__gte=month_start,
            invoice_date__lte=month_end
        )
        
        month_data = {
            'month': month_start.strftime('%b %Y'),
            'count': month_invoices.count(),
            'amount': month_invoices.aggregate(total=Sum('total_ttc'))['total'] or 0
        }
        monthly_trends.append(month_data)
    
    # Reverse to get chronological order
    monthly_trends.reverse()
    
    # Get all outstanding invoices for comprehensive table display
    # This is now used both for the top 5 display and the full table
    outstanding_invoices = Invoice.objects.filter(
        status__in=['draft', 'validated', 'approved', 'liability_posted', 'paid_partial']
    ).select_related('supplier').order_by('-remaining_amount')
    
    # Format all OVERDUE invoices for table display - only include invoices past due date
    all_outstanding_invoices_data = []
    for invoice in outstanding_invoices:
        # Calculate days outstanding from invoice date
        days_outstanding = (today - invoice.invoice_date).days
        
        # Calculate due date based on supplier payment terms
        if invoice.supplier.payment_terms_eom:
            # Calculate end of invoice month
            last_day_of_month = (invoice.invoice_date.replace(day=28) + timedelta(days=4)).replace(day=1) - timedelta(days=1)
            # Add payment terms days to end of month
            due_date = last_day_of_month + timedelta(days=invoice.supplier.payment_terms)
        else:
            # Standard method: directly from invoice date
            due_date = invoice.invoice_date + timedelta(days=invoice.supplier.payment_terms)
        
        # Calculate if invoice is overdue
        is_overdue = due_date < today
        days_overdue = (today - due_date).days if is_overdue else 0
        
        if is_overdue: all_outstanding_invoices_data.append({
            'id': str(invoice.id),
            'invoice_number': invoice.invoice_number,
            'supplier': {
                'code': invoice.supplier.code,
                'legal_name': invoice.supplier.legal_name
            },
            'remaining_amount': invoice.remaining_amount,
            'invoice_date': invoice.invoice_date.strftime('%Y-%m-%d'),
            'due_date': due_date.strftime('%Y-%m-%d'),
            'currency': invoice.currency.code,
            'days_outstanding': days_outstanding,
            'days_overdue': days_overdue,
            'is_overdue': is_overdue,
            'payment_terms': invoice.supplier.payment_terms,
            'payment_terms_eom': invoice.supplier.payment_terms_eom
        })
    
    # Take top 5 for the summary card
    top_outstanding_invoices_data = all_outstanding_invoices_data[:5]
    
    # Get supplier exposure (suppliers with the most outstanding invoice amount)
    supplier_exposure = Invoice.objects.filter(
        status__in=['draft', 'validated', 'approved', 'liability_posted', 'paid_partial']
    ).values('supplier__legal_name').annotate(
        amount=Sum('remaining_amount')
    ).order_by('-amount')[:5]
    
    # Format supplier exposure
    supplier_exposure_data = [
        {
            'supplier': item['supplier__legal_name'], 
            'amount': item['amount']
        } 
        for item in supplier_exposure
    ]
    
    # Get GL account distribution (which GL accounts have the most invoice amount)
    gl_distribution = InvoiceLine.objects.filter(
        invoice__status__in=['draft', 'validated', 'approved', 'liability_posted', 'paid_partial', 'paid_full', 'payment_posted'],
        invoice__invoice_date__gte=start_date
    ).values('gl_account__name').annotate(
        amount=Sum('amount_ht')
    ).order_by('-amount')[:10]
    
    # Format GL distribution
    gl_distribution_data = [
        {
            'gl_account': item['gl_account__name'] or 'Uncategorized', 
            'amount': item['amount']
        } 
        for item in gl_distribution
    ]
    
    # Calculate metrics
    # Get all invoices with statuses that indicate unpaid, including drafts
    active_invoices = Invoice.objects.filter(
        status__in=['draft', 'validated', 'approved', 'liability_posted', 'paid_partial']
    ).select_related('supplier')
    
    # Calculate due dates and find overdue invoices
    overdue_invoices = []
    total_days_overdue = 0
    
    for invoice in active_invoices:
        # Calculate due date based on supplier payment terms method
        if invoice.supplier.payment_terms_eom:
            # Calculate end of invoice month
            last_day_of_month = (invoice.invoice_date.replace(day=28) + timedelta(days=4)).replace(day=1) - timedelta(days=1)
            # Add payment terms days to end of month
            due_date = last_day_of_month + timedelta(days=invoice.supplier.payment_terms)
        else:
            # Standard method: directly from invoice date
            due_date = invoice.invoice_date + timedelta(days=invoice.supplier.payment_terms)
        
        # Check if invoice is overdue
        if due_date < today:
            days_overdue = (today - due_date).days
            total_days_overdue += days_overdue
            overdue_invoices.append(invoice)
    
    # Calculate average days overdue
    avg_days_overdue = total_days_overdue / len(overdue_invoices) if overdue_invoices else 0
    
    # Percentage of invoices that are overdue
    percent_overdue = (len(overdue_invoices) / active_invoices.count()) * 100 if active_invoices.count() > 0 else 0
    
    # Recalculate aging buckets based on due dates rather than fixed days
    aging_data = []
    not_due_count = 0
    days_0_30_count = 0
    days_31_60_count = 0
    days_61_90_count = 0
    days_90_plus_count = 0
    
    for invoice in active_invoices:
        # Recalculate due date
        if invoice.supplier.payment_terms_eom:
            last_day_of_month = (invoice.invoice_date.replace(day=28) + timedelta(days=4)).replace(day=1) - timedelta(days=1)
            due_date = last_day_of_month + timedelta(days=invoice.supplier.payment_terms)
        else:
            due_date = invoice.invoice_date + timedelta(days=invoice.supplier.payment_terms)
        
        # Calculate days overdue
        if due_date >= today:
            not_due_count += 1
        else:
            days_overdue = (today - due_date).days
            if days_overdue <= 30:
                days_0_30_count += 1
            elif days_overdue <= 60:
                days_31_60_count += 1
            elif days_overdue <= 90:
                days_61_90_count += 1
            else:
                days_90_plus_count += 1
    
    # Update aging buckets
    aging_data = [
        {'bucket': 'Not Due', 'count': not_due_count},
        {'bucket': '0-30', 'count': days_0_30_count},
        {'bucket': '31-60', 'count': days_31_60_count},
        {'bucket': '61-90', 'count': days_61_90_count},
        {'bucket': '90+', 'count': days_90_plus_count}
    ]
    
    # Get invoice status data for all invoices
    # Get distinct statuses
    all_statuses = Invoice.objects.values_list('status', flat=True).distinct()
    invoice_status_data = []

    for status in all_statuses:
        invoices = Invoice.objects.filter(status=status)
        count = invoices.count()
        amount = invoices.aggregate(total=Sum('total_ttc'))['total'] or 0
        
        # Define a human-readable status name
        status_name = status
        # Map "liability_posted" to "Comptabilisé" for consistency across the application
        if status == 'liability_posted':
            status_display = 'Comptabilisé'
        else:
            status_display = status_name
            
        invoice_status_data.append({
            'status': status_name,
            'status_display': status_display,
            'count': count,
            'amount': amount
        })
    
    # Sort status data by amount descending
    invoice_status_data.sort(key=lambda x: x['amount'], reverse=True)
    
    # Get invoice status data for due invoices only
    due_invoice_status_data = []
    
    # Identify due invoices - We need to calculate which invoices are actually due based on due dates
    # This will distinguish between currently due vs. not due invoices
    active_invoices = list(Invoice.objects.filter(
        status__in=['draft', 'validated', 'approved', 'liability_posted', 'paid_partial']
    ).select_related('supplier'))
    
    # Group all active invoices by status
    status_to_all_invoices = {}
    # Group due invoices by status
    status_to_due_invoices = {}
    
    # Process each invoice to determine if it's due or not due
    for invoice in active_invoices:
        # Calculate due date based on supplier payment terms method
        if invoice.supplier.payment_terms_eom:
            # Calculate end of invoice month
            last_day_of_month = (invoice.invoice_date.replace(day=28) + timedelta(days=4)).replace(day=1) - timedelta(days=1)
            # Add payment terms days to end of month
            due_date = last_day_of_month + timedelta(days=invoice.supplier.payment_terms)
        else:
            # Standard method: directly from invoice date
            due_date = invoice.invoice_date + timedelta(days=invoice.supplier.payment_terms)
        
        # Add to all invoices group first
        if invoice.status not in status_to_all_invoices:
            status_to_all_invoices[invoice.status] = []
        status_to_all_invoices[invoice.status].append(invoice)
        
        # Check if invoice is due (due date has passed)
        if due_date <= today:
            # Add to due invoices group
            if invoice.status not in status_to_due_invoices:
                status_to_due_invoices[invoice.status] = []
            status_to_due_invoices[invoice.status].append(invoice)
    
    # Calculate stats for due invoices by status
    for status, invoices_list in status_to_due_invoices.items():
        total_amount = sum(invoice.total_ttc for invoice in invoices_list)
        
        # Define a human-readable status name (in French)
        status_name = status
        # Map all statuses to French translations for consistency
        status_translations = {
            'draft': 'Brouillon',
            'validated': 'Validée',
            'approved': 'Approuvée',
            'liability_posted': 'Comptabilisée',
            'paid_partial': 'Partiellement Payée',
            'paid_full': 'Entièrement Payée',
            'payment_posted': 'Paiement Comptabilisé'
        }
        status_display = status_translations.get(status, status_name)
        
        due_invoice_status_data.append({
            'status': status_name,
            'status_display': status_display,
            'count': len(invoices_list),
            'amount': total_amount
        })
    
    # Ensure all active statuses are represented in due data, even if with zero values
    # This helps with chart rendering and calculations
    for status in status_to_all_invoices.keys():
        if status not in status_to_due_invoices:
            status_translations = {
                'draft': 'Brouillon',
                'validated': 'Validée',
                'approved': 'Approuvée',
                'liability_posted': 'Comptabilisée',
                'paid_partial': 'Partiellement Payée',
                'paid_full': 'Entièrement Payée',
                'payment_posted': 'Paiement Comptabilisé'
            }
            status_display = status_translations.get(status, status)
            
            due_invoice_status_data.append({
                'status': status,
                'status_display': status_display,
                'count': 0,
                'amount': 0
            })
    
    # Sort due status data by amount descending
    due_invoice_status_data.sort(key=lambda x: x['amount'], reverse=True)
    
    # Format data for response
    response_data = {
        'agingBuckets': aging_data,
        'monthlyTrends': monthly_trends,
        'topOutstandingInvoices': top_outstanding_invoices_data,
        'allOutstandingInvoices': all_outstanding_invoices_data,
        'supplierExposure': supplier_exposure_data,
        'glDistribution': gl_distribution_data,
        'invoiceStatusData': invoice_status_data,
        'dueInvoiceStatusData': due_invoice_status_data,
        'metrics': {
            'averageDaysOverdue': round(avg_days_overdue),
            'percentOverdue': round(percent_overdue, 1)
        }
    }
    
    return Response(response_data)


@api_view(['GET'])
@permission_classes([IsAuthenticated, IsFinanceViewer])
def supplier_insights(request):
    """
    Provides supplier analytics data for the dashboard.
    Includes active supplier count, total outstanding amount, supplier credit limit usage,
    suppliers exceeding credit limits, and suppliers with payment delays.
    """
    # Get suppliers with active status
    active_suppliers = Supplier.objects.filter(is_active=True)
    
    # Calculate total outstanding amount by supplier
    supplier_outstanding = {}
    outstanding_invoices = Invoice.objects.filter(
        status__in=['validated', 'approved', 'liability_posted', 'paid_partial']
    ).select_related('supplier')
    
    for invoice in outstanding_invoices:
        supplier_code = invoice.supplier.code  # Use code instead of id
        if supplier_code not in supplier_outstanding:
            supplier_outstanding[supplier_code] = {
                'code': supplier_code,
                'legal_name': invoice.supplier.legal_name,
                'amount': 0,
                'credit_limit': invoice.supplier.credit_limit or 0
            }
        supplier_outstanding[supplier_code]['amount'] += invoice.remaining_amount
    
    # Calculate total outstanding amount
    total_outstanding_amount = sum(supplier['amount'] for supplier in supplier_outstanding.values())
    
    # Calculate average credit limit usage
    total_credit_limit = sum(supplier.credit_limit or 0 for supplier in active_suppliers)
    credit_limit_usage_percentage = 0
    if total_credit_limit > 0:
        credit_limit_usage_percentage = (total_outstanding_amount / total_credit_limit) * 100
    
    # Identify suppliers exceeding credit limit
    suppliers_exceeding_credit_limit = []
    for supplier_code, data in supplier_outstanding.items():
        if data['credit_limit'] > 0 and data['amount'] > data['credit_limit']:
            percentage_used = (data['amount'] / data['credit_limit']) * 100
            suppliers_exceeding_credit_limit.append({
                'id': supplier_code,  # Use code as id
                'legal_name': data['legal_name'],
                'credit_limit': data['credit_limit'],
                'current_exposure': data['amount'],
                'percentage_used': percentage_used,
            })
    
    # Sort by percentage used (highest first)
    suppliers_exceeding_credit_limit.sort(key=lambda x: x['percentage_used'], reverse=True)
    
    # Get top suppliers by exposure
    top_suppliers_exposure = [
        {
            'id': supplier_code,  # Use code as id
            'legal_name': data['legal_name'],
            'amount': data['amount'],
            'credit_limit': data['credit_limit'],
            'percentage_used': (data['amount'] / data['credit_limit'] * 100) if data['credit_limit'] > 0 else None
        }
        for supplier_code, data in sorted(
            supplier_outstanding.items(), 
            key=lambda x: x[1]['amount'], 
            reverse=True
        )
    ][:5]  # Limit to top 5
    
    # Calculate supplier payment delays
    today = timezone.now().date()
    suppliers_with_delays = {}
    
    # Get all invoices with statuses that indicate unpaid
    unpaid_invoices = Invoice.objects.filter(
        status__in=['validated', 'approved', 'liability_posted', 'paid_partial']
    ).select_related('supplier')
    
    for invoice in unpaid_invoices:
        supplier = invoice.supplier
        supplier_code = supplier.code
        
        # Calculate due date based on supplier payment terms method
        if supplier.payment_terms_eom:
            # Calculate end of invoice month
            last_day_of_month = (invoice.invoice_date.replace(day=28) + timedelta(days=4)).replace(day=1) - timedelta(days=1)
            # Add payment terms days to end of month
            due_date = last_day_of_month + timedelta(days=supplier.payment_terms)
        else:
            # Standard method: directly from invoice date
            due_date = invoice.invoice_date + timedelta(days=supplier.payment_terms)
        
        # Only process overdue invoices
        if due_date >= today:
            continue
            
        # Calculate days overdue
        days_overdue = (today - due_date).days
        
        if supplier_code not in suppliers_with_delays:
            suppliers_with_delays[supplier_code] = {
                'id': supplier_code,  # Use code as id
                'legal_name': supplier.legal_name,
                'total_days_overdue': 0,
                'invoice_count': 0
            }
        
        suppliers_with_delays[supplier_code]['total_days_overdue'] += days_overdue
        suppliers_with_delays[supplier_code]['invoice_count'] += 1
    
    # Calculate average days overdue for each supplier
    for supplier_code in suppliers_with_delays:
        data = suppliers_with_delays[supplier_code]
        data['avg_days_overdue'] = data['total_days_overdue'] / data['invoice_count']
    
    # Get suppliers with highest average delay
    suppliers_with_high_delay = [
        {
            'id': data['id'],
            'legal_name': data['legal_name'],
            'avg_days_overdue': data['avg_days_overdue']
        }
        for supplier_code, data in sorted(
            suppliers_with_delays.items(), 
            key=lambda x: x[1]['avg_days_overdue'], 
            reverse=True
        )
    ][:5]  # Limit to top 5
    
    # Format response data
    response_data = {
        'topSuppliersByExposure': top_suppliers_exposure,
        'suppliersExceedingCreditLimit': suppliers_exceeding_credit_limit,
        'suppliersWithHighDelay': suppliers_with_high_delay,
        'metrics': {
            'totalActiveSuppliers': active_suppliers.count(),
            'totalOutstandingAmount': total_outstanding_amount,
            'creditLimitUsagePercentage': credit_limit_usage_percentage,
        }
    }
    
    return Response(response_data)


@api_view(['POST'])
@permission_classes([IsAuthenticated])
def get_bulk_status_history(request):
    """Get status change history for multiple invoices, payment batches, or advance payments in a single request"""
    try:
        # Only admin users can access this
        # Readable by every authenticated user: the objects themselves are already role-scoped
            
        # Get request data
        object_ids = request.data.get('object_ids', [])
        if not object_ids:
            return Response(
                {"detail": "No object IDs provided."},
                status=status.HTTP_400_BAD_REQUEST
            )
        
        # Map for model types
        model_map = {
            'invoice': Invoice,
            'payment': PaymentBatch,
            'advance': Advance
        }
        
        # Results will be a dictionary with keys in format "type:id"
        results = {}
        
        # Process each object
        for obj_data in object_ids:
            model_type = obj_data.get('type')
            object_id = obj_data.get('id')
            
            if not model_type or not object_id:
                continue
                
            if model_type not in model_map:
                continue
                
            # Get the content type for the model
            model_class = model_map[model_type]
            content_type = ContentType.objects.get_for_model(model_class)
            
            # Check if the object exists (optional - can skip for performance)
            try:
                model_class.objects.get(id=object_id)
            except model_class.DoesNotExist:
                results[f"{model_type}:{object_id}"] = []
                continue
            
            # Get the status history
            history = StatusHistory.objects.filter(
                content_type=content_type,
                object_id=object_id
            ).order_by('changed_at')
            
            # Log how many records were found
            logger = logging.getLogger(__name__)
            logger.info(f"Found {history.count()} status history records for {model_type} with ID {object_id}")
            
            # Format the results
            history_data = []
            for entry in history:
                # Get user name with a safer approach
                user_name = None
                if entry.changed_by:
                    if hasattr(entry.changed_by, 'get_full_name') and callable(getattr(entry.changed_by, 'get_full_name')):
                        user_name = entry.changed_by.get_full_name()
                    elif hasattr(entry.changed_by, 'name'):
                        user_name = entry.changed_by.name
                    elif hasattr(entry.changed_by, 'email'):
                        user_name = entry.changed_by.email
                    else:
                        user_name = str(entry.changed_by)
                
                history_data.append({
                    'id': str(entry.id),
                    'from_status': entry.from_status,
                    'to_status': entry.to_status,
                    'changed_at': entry.changed_at.isoformat(),
                    'changed_by': user_name
                })
                
            # Add to results
            results[f"{model_type}:{object_id}"] = history_data
            
        return Response(results)
    except Exception as e:
        logger = logging.getLogger(__name__)
        logger.error(f"Error retrieving bulk status history: {str(e)}")
        return Response(
            {"detail": f"Error retrieving bulk status history: {str(e)}"},
            status=status.HTTP_500_INTERNAL_SERVER_ERROR
        )


@api_view(['POST'])
@permission_classes([IsAuthenticated])
def export_invoices(request):
    """
    Export invoices to Excel and save the file to the documents app.
    POST parameters:
    - invoice_ids: list of invoice IDs to export (optional, if not provided exports all accessible invoices)
    - filters: JSON string with filter criteria (optional)
    """
    logger.info("Export invoices request received")
    try:
        # Get invoice IDs from request or apply filters
        invoice_ids = request.data.get('invoice_ids', [])
        filter_params = request.data.get('filters', {})
        
        logger.info(f"Export request - IDs: {invoice_ids}, Filters: {filter_params}")
        
        # Same visibility rule as the invoice list: assistants only export their own invoices
        user = request.user
        base_qs = Invoice.objects.all()
        if not (user.is_superuser or user.is_staff) and user.groups.filter(name='assistant').exists()                 and not user.groups.filter(name__in=['accountant', 'manager', 'treasury', 'reader']).exists():
            base_qs = base_qs.filter(created_by=user)

        # Query invoices based on provided IDs or filters
        if invoice_ids:
            invoices = base_qs.filter(id__in=invoice_ids).select_related('supplier', 'currency')
            logger.info(f"Filtering by IDs, found {invoices.count()} invoices")
        else:
            invoices = base_qs.select_related('supplier', 'currency')
            logger.info(f"Starting with all invoices: {invoices.count()}")
            
            # Apply filters if provided
            if filter_params:
                # Filter by supplier
                if 'supplier' in filter_params and filter_params['supplier'] != 'all':
                    invoices = invoices.filter(code_tiers=filter_params['supplier'])
                    logger.info(f"After supplier filter: {invoices.count()} invoices")
                
                # Filter by currency
                if 'currency' in filter_params and filter_params['currency'] != 'all':
                    invoices = invoices.filter(currency=filter_params['currency'])
                    logger.info(f"After currency filter: {invoices.count()} invoices")
                
                # Filter by month
                if 'month' in filter_params and filter_params['month']:
                    try:
                        year, month = filter_params['month'].split('-')
                        invoices = invoices.filter(
                            invoice_date__year=year,
                            invoice_date__month=month
                        )
                        logger.info(f"After month filter: {invoices.count()} invoices")
                    except Exception as e:
                        logger.error(f"Error parsing month filter: {str(e)}")
                
                # Filter by amount
                if 'amount_greater_than' in filter_params and filter_params['amount_greater_than']:
                    try:
                        amount = float(filter_params['amount_greater_than'])
                        invoices = invoices.filter(total_ttc__gte=amount)
                        logger.info(f"After amount filter: {invoices.count()} invoices")
                    except (ValueError, TypeError) as e:
                        logger.error(f"Error in amount filter: {str(e)}")
                
                # Filter by status
                if 'status' in filter_params and filter_params['status'] != 'all':
                    invoices = invoices.filter(status=filter_params['status'])
                    logger.info(f"After status filter: {invoices.count()} invoices")
                    
                # Search term
                if 'search' in filter_params and filter_params['search']:
                    search_term = filter_params['search']
                    invoices = invoices.filter(
                        Q(invoice_number__icontains=search_term) | 
                        Q(code_tiers__icontains=search_term)
                    )
                    logger.info(f"After search filter: {invoices.count()} invoices")
        
        logger.info(f"Total invoices for export: {invoices.count()}")
        
        # Create Excel workbook
        wb = openpyxl.Workbook()
        ws = wb.active
        ws.title = "Factures" # French title for "Invoices"
        
        # Define styles
        header_font = Font(bold=True, color="FFFFFF")
        header_fill = PatternFill(start_color="4F81BD", end_color="4F81BD", fill_type="solid")
        header_alignment = Alignment(horizontal="center", vertical="center", wrap_text=True)
        
        thin_border = Border(
            left=Side(style='thin'),
            right=Side(style='thin'),
            top=Side(style='thin'),
            bottom=Side(style='thin')
        )
        
        # Add headers in French
        headers = [
            "N° de Facture", "Fournisseur", "Date de Facture", "Date de Création", 
            "Devise", "Montant HT", "Montant TTC", "Montant Restant", "Statut",
            "Délai de Paiement (jours)", "Fin de Mois"
        ]
        
        for col_num, header in enumerate(headers, 1):
            cell = ws.cell(row=1, column=col_num)
            cell.value = header
            cell.font = header_font
            cell.fill = header_fill
            cell.alignment = header_alignment
            cell.border = thin_border
        
        # Add data rows
        for row_num, invoice in enumerate(invoices, 2):
            # Get French status label
            status_mapping = {
                'draft': 'Brouillon',
                'validated': 'Validée',
                'approved': 'Approuvée',
                'liability_posted': 'Comptabilisée',
                'paid_partial': 'Partiellement Payée',
                'paid_full': 'Entièrement Payée',
                'payment_posted': 'Paiement Comptabilisé'
            }
            
            status_label = status_mapping.get(invoice.status, invoice.status)
            
            # Format dates
            invoice_date = invoice.invoice_date.strftime('%d/%m/%Y') if invoice.invoice_date else ''
            created_date = timezone.localtime(invoice.created_at).strftime('%d/%m/%Y %H:%M') if invoice.created_at else ''
            
            # Get supplier payment terms
            payment_terms = invoice.supplier.payment_terms if invoice.supplier else 0
            payment_terms_eom = "Oui" if invoice.supplier and invoice.supplier.payment_terms_eom else "Non"
            
            # Prepare row data
            row_data = [
                invoice.invoice_number,
                invoice.code_tiers,
                invoice_date,
                created_date,
                invoice.currency.code,  # Use currency.code instead of currency object
                invoice.total_ht,
                invoice.total_ttc,
                invoice.remaining_amount,
                status_label,
                payment_terms,
                payment_terms_eom
            ]
            
            # Write row to worksheet
            for col_num, cell_value in enumerate(row_data, 1):
                cell = ws.cell(row=row_num, column=col_num)
                cell.value = cell_value
                cell.border = thin_border
                
                # Set number format for amounts
                if col_num in [6, 7, 8]:  # Columns with monetary values
                    cell.number_format = '#,##0.00'
        
        # Auto-adjust column widths
        for col in ws.columns:
            max_length = 0
            column = col[0].column_letter
            for cell in col:
                if cell.value:
                    try:
                        cell_length = len(str(cell.value))
                        if cell_length > max_length:
                            max_length = cell_length
                    except:
                        pass
            
            adjusted_width = max_length + 2  # Add some padding
            ws.column_dimensions[column].width = min(adjusted_width, 30)  # Cap width at 30
        
        # Save to in-memory file
        logger.info("Creating in-memory file")
        from io import BytesIO
        buffer = BytesIO()
        wb.save(buffer)
        buffer.seek(0)
        
        # Generate filename with timestamp
        timestamp = datetime.now().strftime("%Y%m%d_%H%M%S")
        filename = f"factures_export_{timestamp}.xlsx"
        
        # Save to Document model and media storage
        logger.info(f"Saving document with filename: {filename}")
        file_content = ContentFile(buffer.getvalue())
        
        document = Document(
            title=f"Export des factures - {timestamp}",
            description=f"Export Excel des factures généré le {datetime.now().strftime('%d/%m/%Y à %H:%M')}",
            document_type="report",
            uploaded_by=request.user
        )
        document.file.save(filename, file_content)
        document.save()
        
        logger.info("Document saved successfully with ID: %s", document.id)
        
        # Return download URL and document info
        return Response({
            'success': True,
            'message': f"{len(invoices)} factures exportées avec succès",
            'document_id': str(document.id),
            'document_url': document.file.url,
            'document_title': document.title,
            'filename': filename
        })
        
    except Document.DoesNotExist:
        logger.error("Document model not found")
        return Response({
            'success': False,
            'message': "Erreur lors de l'exportation: Document model not found"
        }, status=status.HTTP_500_INTERNAL_SERVER_ERROR)
    except Exception as e:
        logger.error(f"Error in export_invoices: {str(e)}", exc_info=True)
        return Response({
            'success': False,
            'message': f"Erreur lors de l'exportation: {str(e)}"
        }, status=status.HTTP_500_INTERNAL_SERVER_ERROR)



