from django.contrib import admin
from django.utils.translation import gettext_lazy as _
from .models import Currency, Invoice, InvoiceLine, Advance, PaymentBatch, PaymentLine


class InvoiceLineInline(admin.TabularInline):
    model = InvoiceLine
    extra = 0


@admin.register(Invoice)
class InvoiceAdmin(admin.ModelAdmin):
    list_display = ('invoice_number', 'code_tiers', 'currency', 'total_ttc', 'remaining_amount', 'status', 'created_at')
    list_filter = ('status', 'currency', 'created_at')
    search_fields = ('invoice_number', 'code_tiers')
    readonly_fields = ('status', 'remaining_amount')
    date_hierarchy = 'created_at'
    inlines = [InvoiceLineInline]
    fieldsets = (
        (_('Invoice Information'), {
            'fields': ('invoice_number', 'invoice_date', 'code_tiers')
        }),
        (_('Amounts'), {
            'fields': ('currency', 'fx_rate', 'total_ht', 'total_ttc', 'remaining_amount')
        }),
        (_('Status'), {
            'fields': ('status', 'created_by', 'created_at')
        }),
    )


class PaymentLineInline(admin.TabularInline):
    model = PaymentLine
    extra = 0


@admin.register(PaymentBatch)
class PaymentBatchAdmin(admin.ModelAdmin):
    list_display = ('id', 'code_tiers', 'currency', 'total_amount', 'payment_date', 'status', 'type')
    list_filter = ('status', 'type', 'currency', 'payment_date')
    search_fields = ('code_tiers', 'id')
    readonly_fields = ('status',)
    date_hierarchy = 'payment_date'
    inlines = [PaymentLineInline]
    fieldsets = (
        (_('Payment Information'), {
            'fields': ('code_tiers', 'payment_date', 'bank_account')
        }),
        (_('Amounts'), {
            'fields': ('currency', 'fx_rate', 'total_amount')
        }),
        (_('Status'), {
            'fields': ('status', 'type', 'created_by', 'created_at')
        }),
    )


@admin.register(Currency)
class CurrencyAdmin(admin.ModelAdmin):
    list_display = ('code', 'name', 'symbol', 'decimal_places', 'active')
    list_filter = ('active',)
    search_fields = ('code', 'name')
    list_editable = ('active',)


@admin.register(Advance)
class AdvanceAdmin(admin.ModelAdmin):
    list_display = ('reference', 'code_tiers', 'currency', 'amount', 'remaining_amount', 'status')
    list_filter = ('status', 'currency', 'created_at')
    search_fields = ('reference', 'code_tiers')
    readonly_fields = ('status', 'remaining_amount')
    date_hierarchy = 'created_at'
    fieldsets = (
        (_('Advance Information'), {
            'fields': ('reference', 'code_tiers')
        }),
        (_('Amounts'), {
            'fields': ('currency', 'fx_rate', 'amount', 'remaining_amount')
        }),
        (_('Status'), {
            'fields': ('status', 'created_by', 'created_at')
        }),
    )
