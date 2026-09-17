from django.urls import path, include
from rest_framework.routers import DefaultRouter
from .views import (
    CurrencyViewSet, InvoiceViewSet,
    PaymentBatchViewSet, PaymentLineViewSet, AdvanceViewSet,
    PaymentRecordViewSet, UnpaidInvoicesView,
    InvoiceDocumentsView, AdvanceDocumentsView, create_payment_batch_from_selected_invoices,
    create_payment_batch_from_selected_advances,
    GLAccountViewSet, VATRateViewSet, 
    CompanyViewSet, CompanyContactViewSet, CompanyBankAccountViewSet,
    SupplierViewSet, SupplierContactViewSet, SupplierBankAccountViewSet,
    ArticleViewSet, batch_import_gl_accounts, batch_import_suppliers, batch_import_articles,
    get_gl_accounts_template, get_suppliers_template, get_articles_template,
    get_status_history, get_bulk_status_history, AccountingExportAPIView, AccountingExportExcelView, double_entry_transactions,
    get_audit_trails, export_invoices
)
from .views_dashboard import dashboard_insights, invoice_insights, overdue_amounts, supplier_insights
from .views_kpi import kpi_section, kpi_site_detail, kpi_tax_deadline, kpi_years

from .views_hypersoft import HypersoftSyncViewSet


router = DefaultRouter()
# Core financial data
router.register(r'currencies', CurrencyViewSet, basename='currency')
router.register(r'gl-accounts', GLAccountViewSet, basename='gl-account')
router.register(r'vat-rates', VATRateViewSet, basename='vat-rate')

# Company and contacts
router.register(r'companies', CompanyViewSet, basename='company')
router.register(r'company-contacts', CompanyContactViewSet, basename='company-contact')
router.register(r'company-bank-accounts', CompanyBankAccountViewSet, basename='company-bank-account')

# Suppliers and contacts
router.register(r'suppliers', SupplierViewSet, basename='supplier')
router.register(r'supplier-contacts', SupplierContactViewSet, basename='supplier-contact')
router.register(r'supplier-bank-accounts', SupplierBankAccountViewSet, basename='supplier-bank-account')

# Products and services
router.register(r'articles', ArticleViewSet, basename='article')

# Invoicing and payments
router.register(r'invoices', InvoiceViewSet, basename='invoice')
router.register(r'payments', PaymentBatchViewSet, basename='payment')
router.register(r'payment-lines', PaymentLineViewSet, basename='payment-line')
router.register(r'advances', AdvanceViewSet, basename='advance')
router.register(r'payment-records', PaymentRecordViewSet, basename='payment-record')

# Import Hypersoft page
router.register(r'hypersoft-sync', HypersoftSyncViewSet, basename='hypersoft-sync')

urlpatterns = [
    path('', include(router.urls)),
    path('reports/unpaid/', UnpaidInvoicesView.as_view(), name='unpaid-invoices'),
    path('reports/unpaid-excel/', UnpaidInvoicesView.as_view(format='excel'), name='unpaid-invoices-excel'),
    path('documents/', InvoiceDocumentsView.as_view(), name='invoice-documents'),
    path('advance-documents/', AdvanceDocumentsView.as_view(), name='advance-documents'),
    path('create-payment-batch/', create_payment_batch_from_selected_invoices, name='create-payment-batch'),
    path('create-advance-payment-batch/', create_payment_batch_from_selected_advances, name='create-advance-payment-batch'),
    path('export-invoices/', export_invoices, name='export-invoices'),
    
    # Batch import endpoints
    path('batch-import/gl-accounts/', batch_import_gl_accounts, name='batch-import-gl-accounts'),
    path('batch-import/suppliers/', batch_import_suppliers, name='batch-import-suppliers'),
    path('batch-import/articles/', batch_import_articles, name='batch-import-articles'),
    
    # Template download endpoints
    path('batch-import/gl-accounts/template/', get_gl_accounts_template, name='gl-accounts-template'),
    path('batch-import/suppliers/template/', get_suppliers_template, name='suppliers-template'),
    path('batch-import/articles/template/', get_articles_template, name='articles-template'),
    
    path('stats/', UnpaidInvoicesView.as_view(format='json'), name='invoice-stats'),
    path('unpaid-invoices/', UnpaidInvoicesView.as_view(format='json'), name='unpaid-invoices-json'),
    path('export-payment-data/<uuid:pk>/', UnpaidInvoicesView.as_view(format='json'), name='export-payment-data'),
    path('generate-payment-file/<str:payment_id>/', UnpaidInvoicesView.as_view(format='json'), name='generate-payment-file'),
    path('status-history/<str:model_type>/<uuid:object_id>/', get_status_history, name='status-history'),
    path('status-history/bulk/', get_bulk_status_history, name='bulk-status-history'),
    path('audit-trails/', get_audit_trails, name='audit-trails'),
    
    # Dashboard insights endpoints
    path('dashboard/insights/', dashboard_insights, name='dashboard-insights'),
    path('dashboard/invoice-insights/', invoice_insights, name='invoice-insights'),
    path('dashboard/supplier-insights/', supplier_insights, name='supplier-insights'),
    path('dashboard/overdue-amounts/', overdue_amounts, name='overdue-amounts'),
    path('kpi/annees/', kpi_years, name='kpi-years'),
    path('kpi/chantiers/<str:code>/', kpi_site_detail, name='kpi-site-detail'),
    path('kpi/fiscalite/<str:code>/', kpi_tax_deadline, name='kpi-tax-deadline'),
    path('kpi/<slug:section>/', kpi_section, name='kpi-section'),

    # Nested routes for supplier contacts and bank accounts
    path('suppliers/<str:supplier_code>/contacts/', SupplierContactViewSet.as_view({'get': 'list', 'post': 'create'}), name='supplier-contacts'),
    path('suppliers/<str:supplier_code>/contacts/<uuid:pk>/', SupplierContactViewSet.as_view({'get': 'retrieve', 'patch': 'update', 'delete': 'destroy'}), name='supplier-contact-detail'),
    path('suppliers/<str:supplier_code>/bank-accounts/', SupplierBankAccountViewSet.as_view({'get': 'list', 'post': 'create'}), name='supplier-bank-accounts'),
    path('suppliers/<str:supplier_code>/bank-accounts/<uuid:pk>/', SupplierBankAccountViewSet.as_view({'get': 'retrieve', 'patch': 'update', 'delete': 'destroy'}), name='supplier-bank-account-detail'),
    
    # Nested routes for company contacts and bank accounts
    path('companies/<str:company_code>/contacts/', CompanyContactViewSet.as_view({'get': 'list', 'post': 'create'}), name='company-contacts'),
    path('companies/<str:company_code>/contacts/<uuid:pk>/', CompanyContactViewSet.as_view({'get': 'retrieve', 'patch': 'update', 'delete': 'destroy'}), name='company-contact-detail'),
    path('companies/<str:company_code>/bank-accounts/', CompanyBankAccountViewSet.as_view({'get': 'list', 'post': 'create'}), name='company-bank-accounts'),
    path('companies/<str:company_code>/bank-accounts/<str:code>/', CompanyBankAccountViewSet.as_view({'get': 'retrieve', 'patch': 'update', 'delete': 'destroy'}), name='company-bank-account-detail'),

    # Add standalone API endpoints
    path('accounting-export/', AccountingExportAPIView.as_view(), name='accounting_export'),
    path('accounting-export-excel/', AccountingExportExcelView.as_view(), name='accounting_export_excel'),
    path('double-entry-transactions/', double_entry_transactions, name='double_entry_transactions'),
]
