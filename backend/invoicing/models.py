import uuid
import logging

from django.db import models
from django.conf import settings
from django_fsm import FSMField, transition
from django.utils.translation import gettext_lazy as _
from decimal import Decimal
from django.contrib.contenttypes.fields import GenericForeignKey
from django.contrib.contenttypes.models import ContentType
from django.utils import timezone
from rest_framework.exceptions import ValidationError


class Currency(models.Model):
    """Currency model for multi-currency support"""
    code = models.CharField(_('Code'), max_length=3, primary_key=True)  # XOF, USD, etc
    name = models.CharField(_('Name'), max_length=32)  # CFA Franc, US Dollar
    symbol = models.CharField(_('Symbol'), max_length=10)  # FCFA, $, CAD $
    decimal_places = models.PositiveSmallIntegerField(_('Decimal Places'), default=2)
    active = models.BooleanField(_('Active'), default=True)
    
    # Additional fields to match frontend model
    is_base_currency = models.BooleanField(_('Is Base Currency'), default=False)
    symbol_position = models.CharField(_('Symbol Position'), max_length=6, 
                                     choices=[('before', 'Before'), ('after', 'After')], 
                                     default='after')
    thousands_separator = models.CharField(_('Thousands Separator'), max_length=1, default=' ')
    decimal_separator = models.CharField(_('Decimal Separator'), max_length=1, default=',')
    country = models.CharField(_('Country'), max_length=50, blank=True, null=True)
    
    class Meta:
        verbose_name = _('Currency')
        verbose_name_plural = _('Currencies')
    
    def __str__(self):
        return f"{self.code} - {self.name}"


class GLAccount(models.Model):
    """General Ledger Account - OHADA Chart of Accounts"""
    code = models.CharField(_('Code'), max_length=10, primary_key=True)
    name = models.CharField(_('Name'), max_length=100)
    description = models.TextField(_('Description'), blank=True, null=True)
    
    # Classification
    ACCOUNT_TYPES = [
        ('asset', _('Asset')),
        ('liability', _('Liability')),
        ('equity', _('Equity')),
        ('revenue', _('Revenue')),
        ('expense', _('Expense')),
    ]
    type = models.CharField(_('Account Type'), max_length=10, choices=ACCOUNT_TYPES)
    account_class = models.CharField(_('Account Class'), max_length=2)  # 1-9
    subclass = models.CharField(_('Subclass'), max_length=4, blank=True, null=True)
    
    # Settings
    is_active = models.BooleanField(_('Active'), default=True)
    allow_posting = models.BooleanField(_('Allow Direct Posting'), default=False)
    
    # Hierarchy
    parent_account = models.ForeignKey('self', on_delete=models.SET_NULL, 
                                     blank=True, null=True,
                                     related_name='child_accounts',
                                     verbose_name=_('Parent Account'))
    level = models.PositiveSmallIntegerField(_('Account Level'), default=3)  # 1=main, 2=sub, 3=detail
    
    class Meta:
        verbose_name = _('GL Account')
        verbose_name_plural = _('GL Accounts')
        ordering = ['code']
    
    def __str__(self):
        return f"{self.code} - {self.name}"


class VATRate(models.Model):
    """VAT Rates for Tax Calculations"""
    code = models.CharField(_('Code'), max_length=10, primary_key=True)
    name = models.CharField(_('Name'), max_length=50)
    description = models.TextField(_('Description'), blank=True, null=True)
    rate = models.DecimalField(_('Rate %'), max_digits=5, decimal_places=2)
    
    # Accounting configuration
    gl_account = models.ForeignKey(GLAccount, on_delete=models.PROTECT,
                                 verbose_name=_('GL Account'),
                                 related_name='vat_rates',
                                 null=True, blank=True)
    
    # Status and metadata
    is_active = models.BooleanField(_('Active'), default=True)
    country = models.CharField(_('Country'), max_length=50, blank=True, null=True)
    applicable_for_sales = models.BooleanField(_('Applicable for Sales'), default=True)
    applicable_for_purchases = models.BooleanField(_('Applicable for Purchases'), default=True)
    is_default = models.BooleanField(_('Default VAT Rate'), default=False)
    
    # Special handling
    is_reduced = models.BooleanField(_('Reduced Rate'), default=False)
    is_exempt = models.BooleanField(_('Exempt from VAT'), default=False)
    is_zero_rated = models.BooleanField(_('Zero-rated VAT'), default=False)
    
    # Tracking fields
    effective_date = models.DateField(_('Effective Date'), blank=True, null=True)
    expiry_date = models.DateField(_('Expiry Date'), blank=True, null=True)
    created_at = models.DateTimeField(_('Created At'), auto_now_add=True)
    updated_at = models.DateTimeField(_('Updated At'), auto_now=True)
    
    class Meta:
        verbose_name = _('VAT Rate')
        verbose_name_plural = _('VAT Rates')
    
    def __str__(self):
        return f"{self.code} - {self.name} ({self.rate}%)"
    
    def save(self, *args, **kwargs):
        # If this is marked as default, unmark other default rates
        if self.is_default:
            VATRate.objects.filter(is_default=True).exclude(pk=self.pk).update(is_default=False)
        super().save(*args, **kwargs)


class Company(models.Model):
    """Company information model"""
    code = models.CharField(_('Code'), max_length=10, primary_key=True)
    name = models.CharField(_('Name'), max_length=100)
    legal_name = models.CharField(_('Legal Name'), max_length=100)
    tax_id = models.CharField(_('Tax ID'), max_length=50)
    vat_number = models.CharField(_('VAT Number'), max_length=50, blank=True, null=True)
    
    # Address information
    address_street = models.CharField(_('Street'), max_length=100, blank=True, null=True)
    address_city = models.CharField(_('City'), max_length=50, blank=True, null=True)
    address_postal_code = models.CharField(_('Postal Code'), max_length=20, blank=True, null=True)
    address_country = models.CharField(_('Country'), max_length=50, blank=True, null=True)
    
    # Additional information
    website = models.URLField(_('Website'), blank=True, null=True)
    industry = models.CharField(_('Industry'), max_length=50, blank=True, null=True)
    company_size = models.CharField(_('Company Size'), max_length=20, blank=True, null=True)
    year_founded = models.PositiveIntegerField(_('Year Founded'), blank=True, null=True)
    
    # Default settings
    default_currency = models.ForeignKey(Currency, on_delete=models.PROTECT, 
                                        verbose_name=_('Default Currency'),
                                        related_name='companies')
    # We'll add default_bank_account and default_contact as string fields initially
    # and then properly link them in a data migration after the initial structure is created
    default_bank_account_code = models.CharField(_('Default Bank Account Code'), max_length=20, blank=True, null=True)
    default_contact_id = models.CharField(_('Default Contact ID'), max_length=50, blank=True, null=True)
    
    is_active = models.BooleanField(_('Active'), default=True)
    
    class Meta:
        verbose_name = _('Company')
        verbose_name_plural = _('Companies')
    
    def __str__(self):
        return f"{self.code} - {self.name}"
        
    @property
    def default_bank_account(self):
        """Get the default bank account object"""
        if not self.default_bank_account_code:
            return None
        try:
            return self.bank_accounts.get(code=self.default_bank_account_code)
        except CompanyBankAccount.DoesNotExist:
            return None
    
    @property
    def default_contact(self):
        """Get the default contact object"""
        if not self.default_contact_id:
            return None
        try:
            return self.contacts.get(id=self.default_contact_id)
        except CompanyContact.DoesNotExist:
            return None
            
    def set_default_bank_account(self, bank_account):
        """Set a bank account as default"""
        if bank_account and bank_account.company == self:
            self.default_bank_account_code = bank_account.code
            self.save(update_fields=['default_bank_account_code'])
            # Also update the is_default flag on the bank account
            bank_account.is_default_account = True
            bank_account.save()
    
    def set_default_contact(self, contact):
        """Set a contact as default"""
        if contact and contact.company == self:
            self.default_contact_id = str(contact.id)
            self.save(update_fields=['default_contact_id'])
            # Also update the is_primary flag on the contact
            contact.is_primary = True
            contact.save()


class CompanyContact(models.Model):
    """Company contact persons"""
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    company = models.ForeignKey(Company, on_delete=models.CASCADE, 
                              related_name='contacts',
                              verbose_name=_('Company'))
    is_primary = models.BooleanField(_('Primary Contact'), default=False)
    first_name = models.CharField(_('First Name'), max_length=50)
    last_name = models.CharField(_('Last Name'), max_length=50)
    position = models.CharField(_('Position'), max_length=50, blank=True, null=True)
    department = models.CharField(_('Department'), max_length=50, blank=True, null=True)
    email = models.EmailField(_('Email'), blank=True, null=True)
    phone = models.CharField(_('Phone'), max_length=20, blank=True, null=True)
    mobile = models.CharField(_('Mobile'), max_length=20, blank=True, null=True)
    is_active = models.BooleanField(_('Active'), default=True)
    notes = models.TextField(_('Notes'), blank=True, null=True)
    created_at = models.DateTimeField(_('Created At'), auto_now_add=True)
    updated_at = models.DateTimeField(_('Updated At'), auto_now=True)
    
    class Meta:
        verbose_name = _('Company Contact')
        verbose_name_plural = _('Company Contacts')
    
    def __str__(self):
        return f"{self.first_name} {self.last_name} - {self.company.name}"
    
    def save(self, *args, **kwargs):
        # If this is marked as primary, unmark other primary contacts
        if self.is_primary:
            CompanyContact.objects.filter(
                company=self.company, 
                is_primary=True
            ).exclude(pk=self.pk).update(is_primary=False)
            
            # Also update the company default contact ID reference
            if self.is_primary and self.company.default_contact_id != str(self.id):
                self.company.default_contact_id = str(self.id)
                self.company.save(update_fields=['default_contact_id'])
                
        super().save(*args, **kwargs)


class CompanyBankAccount(models.Model):
    """Company bank accounts"""
    code = models.CharField(_('Code'), max_length=20, primary_key=True)
    name = models.CharField(_('Name'), max_length=100)
    company = models.ForeignKey(Company, on_delete=models.CASCADE, 
                              related_name='bank_accounts',
                              verbose_name=_('Company'))
    account_number = models.CharField(_('Account Number'), max_length=50)
    # Hypersoft bank or cash account (521..., 57...) holding this account's movements
    gl_account = models.ForeignKey(GLAccount, on_delete=models.SET_NULL, null=True, blank=True,
                                   related_name='company_bank_accounts', verbose_name=_('GL Account'))
    bank_name = models.CharField(_('Bank Name'), max_length=100)
    branch = models.CharField(_('Branch'), max_length=100, blank=True, null=True)
    currency = models.ForeignKey(Currency, on_delete=models.PROTECT, 
                               verbose_name=_('Currency'))
    
    # Swift and bank address details
    swift_code = models.CharField(_('SWIFT Code'), max_length=20, blank=True, null=True)
    bank_address_street = models.CharField(_('Bank Street'), max_length=100, blank=True, null=True)
    bank_address_city = models.CharField(_('Bank City'), max_length=50, blank=True, null=True)
    bank_address_postal_code = models.CharField(_('Bank Postal Code'), max_length=20, blank=True, null=True)
    bank_address_country = models.CharField(_('Bank Country'), max_length=50, blank=True, null=True)
    
    # Settings and status
    is_default_account = models.BooleanField(_('Default Account'), default=False)
    is_active = models.BooleanField(_('Active'), default=True)
    account_type = models.CharField(_('Account Type'), max_length=20, 
                                   choices=[
                                       ('checking', _('Checking')),
                                       ('savings', _('Savings')),
                                       ('other', _('Other'))
                                   ], default='checking')
    
    # Contact information
    contact_person = models.CharField(_('Contact Person'), max_length=100, blank=True, null=True)
    contact_phone = models.CharField(_('Contact Phone'), max_length=20, blank=True, null=True)
    online_banking = models.BooleanField(_('Online Banking'), default=True)
    
    # Additional details
    notes = models.TextField(_('Notes'), blank=True, null=True)
    opening_date = models.DateField(_('Opening Date'), blank=True, null=True)
    opening_balance = models.DecimalField(_('Opening Balance'), max_digits=18, decimal_places=2, 
                                        default=0)
    last_reconciled = models.DateField(_('Last Reconciled'), blank=True, null=True)
    
    class Meta:
        verbose_name = _('Company Bank Account')
        verbose_name_plural = _('Company Bank Accounts')
    
    def __str__(self):
        return f"{self.code} - {self.bank_name}"
    
    @classmethod
    def default_for_currency(cls, currency, company=None):
        """
        Company bank account used to pay in ``currency``: the default active account
        of that currency, else the only active account of that currency, else None.
        Jet Contractors holds one account per currency, so a batch is always paid
        from the account matching its currency.
        """
        qs = cls.objects.filter(currency=currency, is_active=True)
        if company is not None:
            qs = qs.filter(company=company)
        default = qs.filter(is_default_account=True).first()
        if default:
            return default
        return qs.first() if qs.count() == 1 else None

    def save(self, *args, **kwargs):
        # One default account per company *and currency*: marking this account as
        # default only unmarks the other accounts of the same currency
        if self.is_default_account:
            CompanyBankAccount.objects.filter(
                company=self.company,
                currency=self.currency,
                is_default_account=True
            ).exclude(pk=self.pk).update(is_default_account=False)

            # Also update the company default bank account reference (base currency only)
            base = self.company.default_currency_id
            if (base is None or base == self.currency_id) and self.company.default_bank_account_code != self.code:
                self.company.default_bank_account_code = self.code
                self.company.save(update_fields=['default_bank_account_code'])
                
        super().save(*args, **kwargs)


class Supplier(models.Model):
    """Supplier model"""
    code = models.CharField(_('Code'), max_length=20, primary_key=True)
    legal_name = models.CharField(_('Legal Name'), max_length=100)
    vat_number = models.CharField(_('VAT Number'), max_length=50, blank=True, null=True)
    
    # Address information
    address_street = models.CharField(_('Street'), max_length=100, blank=True, null=True)
    address_city = models.CharField(_('City'), max_length=50, blank=True, null=True)
    address_postal_code = models.CharField(_('Postal Code'), max_length=20, blank=True, null=True)
    address_country = models.CharField(_('Country'), max_length=50, blank=True, null=True)
    
    # Financial information
    currency = models.ForeignKey(Currency, on_delete=models.PROTECT, 
                               verbose_name=_('Currency'))
    default_gl = models.ForeignKey(GLAccount, on_delete=models.PROTECT,
                                 verbose_name=_('Default GL Account'),
                                 related_name='suppliers',
                                 null=True, blank=True)
    payment_terms = models.PositiveIntegerField(_('Payment Terms (Days)'), default=30)
    payment_terms_eom = models.BooleanField(
        _('End of Month Terms'), 
        default=False,
        help_text=_('If enabled, payment terms days are counted from the end of the invoice month. If disabled, counted from the invoice date.')
    )
    credit_limit = models.DecimalField(_('Credit Limit'), max_digits=18, decimal_places=2,
                                     blank=True, null=True)
    
    # Default references (stored as string IDs to avoid circular dependencies)
    default_bank_account_id = models.CharField(_('Default Bank Account ID'), max_length=50, blank=True, null=True)
    default_contact_id = models.CharField(_('Default Contact ID'), max_length=50, blank=True, null=True)
    
    # Additional information
    category = models.CharField(_('Category'), max_length=50, blank=True, null=True)
    industry = models.CharField(_('Industry'), max_length=50, blank=True, null=True)
    website = models.URLField(_('Website'), blank=True, null=True)
    is_active = models.BooleanField(_('Active'), default=True)
    created_at = models.DateTimeField(_('Created At'), auto_now_add=True)
    updated_at = models.DateTimeField(_('Updated At'), auto_now=True)
    
    class Meta:
        verbose_name = _('Supplier')
        verbose_name_plural = _('Suppliers')
    
    def __str__(self):
        return f"{self.code} - {self.legal_name}"
        
    @property
    def default_bank_account(self):
        """Get the default bank account object"""
        if not self.default_bank_account_id:
            return None
        try:
            return self.bank_accounts.get(id=self.default_bank_account_id)
        except SupplierBankAccount.DoesNotExist:
            return None
    
    @property
    def default_contact(self):
        """Get the default contact object"""
        if not self.default_contact_id:
            return None
        try:
            return self.contacts.get(id=self.default_contact_id)
        except SupplierContact.DoesNotExist:
            return None
            
    def set_default_bank_account(self, bank_account):
        """Set a bank account as default"""
        if bank_account and bank_account.supplier == self:
            self.default_bank_account_id = str(bank_account.id)
            self.save(update_fields=['default_bank_account_id'])
            # Also update the is_default flag on the bank account
            bank_account.is_default = True
            bank_account.save()
    
    def set_default_contact(self, contact):
        """Set a contact as primary contact"""
        if contact and contact.supplier == self:
            self.default_contact_id = str(contact.id)
            self.save(update_fields=['default_contact_id'])
            # Also update the is_primary flag on the contact
            contact.is_primary = True
            contact.save()


class SupplierContact(models.Model):
    """Supplier contact persons"""
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    supplier = models.ForeignKey(Supplier, on_delete=models.CASCADE, 
                               related_name='contacts',
                               verbose_name=_('Supplier'))
    is_primary = models.BooleanField(_('Primary Contact'), default=False)
    first_name = models.CharField(_('First Name'), max_length=50)
    last_name = models.CharField(_('Last Name'), max_length=50)
    position = models.CharField(_('Position'), max_length=50, blank=True, null=True)
    department = models.CharField(_('Department'), max_length=50, blank=True, null=True)
    email = models.EmailField(_('Email'), blank=True, null=True)
    phone = models.CharField(_('Phone'), max_length=20, blank=True, null=True)
    mobile = models.CharField(_('Mobile'), max_length=20, blank=True, null=True)
    
    # Additional information
    preferred_language = models.CharField(_('Preferred Language'), max_length=10, default='fr')
    preferred_contact_method = models.CharField(_('Preferred Contact Method'), max_length=10,
                                             choices=[
                                                 ('email', _('Email')),
                                                 ('phone', _('Phone')),
                                                 ('mobile', _('Mobile')),
                                             ], default='email')
    
    is_active = models.BooleanField(_('Active'), default=True)
    notes = models.TextField(_('Notes'), blank=True, null=True)
    created_at = models.DateTimeField(_('Created At'), auto_now_add=True)
    updated_at = models.DateTimeField(_('Updated At'), auto_now=True)
    
    class Meta:
        verbose_name = _('Supplier Contact')
        verbose_name_plural = _('Supplier Contacts')
    
    def __str__(self):
        return f"{self.first_name} {self.last_name} - {self.supplier.legal_name}"
    
    def save(self, *args, **kwargs):
        # If this is marked as primary, unmark other primary contacts
        if self.is_primary:
            SupplierContact.objects.filter(
                supplier=self.supplier, 
                is_primary=True
            ).exclude(pk=self.pk).update(is_primary=False)
            
            # Also update the supplier default contact ID reference
            if self.is_primary and self.supplier.default_contact_id != str(self.id):
                self.supplier.default_contact_id = str(self.id)
                self.supplier.save(update_fields=['default_contact_id'])
                
        super().save(*args, **kwargs)


class SupplierBankAccount(models.Model):
    """Supplier bank accounts"""
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    supplier = models.ForeignKey(Supplier, on_delete=models.CASCADE, 
                               related_name='bank_accounts',
                               verbose_name=_('Supplier'))
    is_default = models.BooleanField(_('Default Account'), default=False)
    account_name = models.CharField(_('Account Name'), max_length=100)
    account_number = models.CharField(_('Account Number'), max_length=50)
    bank_name = models.CharField(_('Bank Name'), max_length=100)
    branch = models.CharField(_('Branch'), max_length=100, blank=True, null=True)
    currency = models.ForeignKey(Currency, on_delete=models.PROTECT, 
                               verbose_name=_('Currency'))
    
    # International banking details
    swift_code = models.CharField(_('SWIFT Code'), max_length=20, blank=True, null=True)
    iban = models.CharField(_('IBAN'), max_length=50, blank=True, null=True)
    routing_number = models.CharField(_('Routing Number'), max_length=50, blank=True, null=True)
    bank_address = models.TextField(_('Bank Address'), blank=True, null=True)
    
    is_active = models.BooleanField(_('Active'), default=True)
    notes = models.TextField(_('Notes'), blank=True, null=True)
    created_at = models.DateTimeField(_('Created At'), auto_now_add=True)
    updated_at = models.DateTimeField(_('Updated At'), auto_now=True)
    
    class Meta:
        verbose_name = _('Supplier Bank Account')
        verbose_name_plural = _('Supplier Bank Accounts')
    
    def __str__(self):
        return f"{self.account_name} - {self.bank_name}"
    
    def save(self, *args, **kwargs):
        # If this is marked as default, unmark other default accounts
        if self.is_default:
            SupplierBankAccount.objects.filter(
                supplier=self.supplier, 
                is_default=True
            ).exclude(pk=self.pk).update(is_default=False)
            
            # Also update the supplier default bank account reference
            if self.is_default and self.supplier.default_bank_account_id != str(self.id):
                self.supplier.default_bank_account_id = str(self.id)
                self.supplier.save(update_fields=['default_bank_account_id'])
                
        super().save(*args, **kwargs)


class Article(models.Model):
    """Products and Services"""
    code = models.CharField(_('Code'), max_length=20, primary_key=True)
    name = models.CharField(_('Name'), max_length=100)
    description = models.TextField(_('Description'), blank=True, null=True)
    
    # Type classification
    TYPE_CHOICES = [
        ('product', _('Product')),
        ('service', _('Service')),
        ('other', _('Other')),
    ]
    type = models.CharField(_('Type'), max_length=10, choices=TYPE_CHOICES, default='product')
    
    # Accounting information
    default_gl = models.ForeignKey(GLAccount, on_delete=models.PROTECT, 
                                  related_name='articles',
                                  verbose_name=_('Default GL Account'))
    default_vat = models.ForeignKey(VATRate, on_delete=models.PROTECT, 
                                   related_name='articles',
                                   verbose_name=_('Default VAT Rate'))
    
    # Pricing information
    purchase_price = models.DecimalField(_('Purchase Price'), max_digits=12, decimal_places=2, default=0)
    currency = models.ForeignKey(Currency, on_delete=models.PROTECT, 
                               verbose_name=_('Currency'))
    unit_of_measure = models.CharField(_('Unit of Measure'), max_length=20, default='each')
    
    # Status and metadata
    is_active = models.BooleanField(_('Active'), default=True)
    created_at = models.DateTimeField(_('Created At'), auto_now_add=True)
    updated_at = models.DateTimeField(_('Updated At'), auto_now=True)
    
    class Meta:
        verbose_name = _('Article')
        verbose_name_plural = _('Articles')
    
    def __str__(self):
        return f"{self.code} - {self.name}"


class StatusHistory(models.Model):
    """Records every status change for invoices and payments with timestamps"""
    content_type = models.ForeignKey(ContentType, on_delete=models.CASCADE)
    object_id = models.UUIDField()
    content_object = GenericForeignKey('content_type', 'object_id')
    
    from_status = models.CharField(_('From Status'), max_length=50)
    to_status = models.CharField(_('To Status'), max_length=50)
    changed_at = models.DateTimeField(_('Changed At'), auto_now_add=True)
    changed_by = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.PROTECT, 
                                  verbose_name=_('Changed By'), null=True)
    
    class Meta:
        verbose_name = _('Status History')
        verbose_name_plural = _('Status Histories')
        ordering = ['-changed_at']
        indexes = [
            models.Index(fields=['content_type', 'object_id']),
        ]
    
    def __str__(self):
        return f"{self.content_type.name} {self.object_id}: {self.from_status} → {self.to_status}"


class Invoice(models.Model):
    """Invoice model with FSM status transitions"""
    DOCUMENT_TYPE_CHOICES = (
        ('invoice', _('Invoice')),
        ('purchase_order', _('Purchase Order')),
        ('delivery_note', _('Delivery Note')),
        ('other', _('Other')),
    )
    
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    supplier = models.ForeignKey(Supplier, on_delete=models.PROTECT, 
                              verbose_name=_('Supplier'))
    # Keep code_tiers for backwards compatibility - will be phased out
    code_tiers = models.CharField(_('Supplier Code'), max_length=20)
    currency = models.ForeignKey(Currency, on_delete=models.PROTECT, verbose_name=_('Currency'))
    fx_rate = models.DecimalField(_('Exchange Rate'), max_digits=12, decimal_places=6)
    total_ht = models.DecimalField(_('Total Excl. Tax'), max_digits=18, decimal_places=2)
    total_ttc = models.DecimalField(_('Total Incl. Tax'), max_digits=18, decimal_places=2)
    status = FSMField(_('Status'), default='draft', protected=True)
    created_by = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.PROTECT, 
                                 verbose_name=_('Created By'))
    created_at = models.DateTimeField(_('Created At'), auto_now_add=True)
    invoice_date = models.DateField(_('Invoice Date'))
    invoice_number = models.CharField(_('Invoice Number'), max_length=50)
    # Label and notes taken over from Hypersoft ("report a nouveau" marks a carried-over invoice)
    label = models.CharField(_('Label'), max_length=255, blank=True, default='')
    notes = models.TextField(_('Notes'), blank=True, default='')
    remaining_amount = models.DecimalField(_('Remaining Amount'), max_digits=18, decimal_places=2)
    document_type = models.CharField(_('Document Type'), max_length=20, choices=DOCUMENT_TYPE_CHOICES, null=True, blank=True)
    document_url = models.FileField(_('Document'), upload_to='invoices/documents/', null=True, blank=True)
    from_advance = models.BooleanField(_('Created from Advance'), default=False, help_text=_('Indicates if this invoice was created for an advance payment'))
    
    # Tracking fields for all status changes
    validated_at = models.DateTimeField(_('Validated At'), null=True, blank=True)
    validated_by = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.PROTECT,
                                   related_name='validated_invoices', null=True, blank=True,
                                   verbose_name=_('Validated By'))
    approved_at = models.DateTimeField(_('Approved At'), null=True, blank=True)
    approved_by = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.PROTECT,
                                  related_name='approved_invoices', null=True, blank=True,
                                  verbose_name=_('Approved By'))
    liability_posted_at = models.DateTimeField(_('Liability Posted At'), null=True, blank=True)
    liability_posted_by = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.PROTECT,
                                         related_name='liability_posted_invoices', null=True, blank=True,
                                         verbose_name=_('Liability Posted By'))
    paid_partial_at = models.DateTimeField(_('Partially Paid At'), null=True, blank=True)
    paid_partial_by = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.PROTECT,
                                     related_name='partially_paid_invoices', null=True, blank=True,
                                     verbose_name=_('Partially Paid By'))
    paid_full_at = models.DateTimeField(_('Fully Paid At'), null=True, blank=True)
    paid_full_by = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.PROTECT,
                                   related_name='fully_paid_invoices', null=True, blank=True,
                                   verbose_name=_('Fully Paid By'))
    payment_posted_at = models.DateTimeField(_('Payment Posted At'), null=True, blank=True)
    payment_posted_by = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.PROTECT,
                                       related_name='payment_posted_invoices', null=True, blank=True,
                                       verbose_name=_('Payment Posted By'))
    
    # Add fields to track send_back action
    sent_back_at = models.DateTimeField(_('Sent Back At'), null=True, blank=True)
    sent_back_by = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.PROTECT,
                                    related_name='sent_back_invoices', null=True, blank=True,
                                    verbose_name=_('Sent Back By'))
    
    # Track previous status for notification purposes
    _previous_status = None
    
    class Meta:
        verbose_name = _('Invoice')
        verbose_name_plural = _('Invoices')
        unique_together = [['invoice_number', 'supplier']]
        permissions = (
            ('validate_invoice', _('Can validate invoice')),
            ('approve_invoice', _('Can approve invoice')),
            ('mark_paid_invoice', _('Can mark invoice as paid')),
            ('post_invoice', _('Can post invoice')),
            ('send_back_invoice', _('Can send invoice back to draft')),
        )
    
    def __str__(self):
        return f"{self.invoice_number} - {self.supplier.legal_name}"
    
    def __init__(self, *args, **kwargs):
        super().__init__(*args, **kwargs)
        # Store initial status to detect changes
        self._previous_status = self.status
    
    def save(self, *args, **kwargs):
        # Set remaining amount to total_ttc initially for new invoices
        # Force set it even if it's already provided to fix serialization issues
        if not self.pk:
            print(f"Setting remaining_amount to {self.total_ttc} for invoice {self.invoice_number}")
            self.remaining_amount = self.total_ttc
        elif hasattr(self, 'total_ttc') and not hasattr(self, 'remaining_amount'):
            # Handle case where total_ttc is set but remaining_amount is not
            print(f"Ensuring remaining_amount is set for existing invoice {self.invoice_number}")
            # Only update remaining_amount if it's a new record or has not been partially paid
            if self.status == 'draft':
                self.remaining_amount = self.total_ttc
        
        # Check for status change
        status_changed = self.pk is not None and self.status != self._previous_status
        
        # Save the model
        super().save(*args, **kwargs)
        
        # Send notification if status changed
        if status_changed:
            try:
                from .utils.notifications import send_invoice_status_notification
                previous_status = self._previous_status
                
                # Get user info if available
                username = None
                user_id = None
                if hasattr(self, '_user_id') and self._user_id:
                    try:
                        from django.contrib.auth import get_user_model
                        User = get_user_model()
                        user = User.objects.get(id=int(self._user_id))
                        username = user.get_username()
                        user_id = self._user_id
                    except Exception as e:
                        logger = logging.getLogger(__name__)
                        logger.error(f"Error getting username: {str(e)}")
                
                # Call notification function with username
                send_invoice_status_notification(self, previous_status, username=username)
                
                # Record status change in history
                try:
                    StatusHistory.objects.create(
                        content_type=ContentType.objects.get_for_model(self),
                        object_id=self.id,
                        from_status=previous_status,
                        to_status=self.status,
                        changed_by_id=int(user_id) if user_id else None
                    )
                except Exception as e:
                    logger = logging.getLogger(__name__)
                    logger.error(f"Failed to record status history for invoice {self.invoice_number}: {str(e)}")
            except Exception as e:
                # Log the error but continue execution
                logger = logging.getLogger(__name__)
                logger.error(f"Failed to send notification for invoice {self.invoice_number}: {str(e)}")
                print(f"Warning: Failed to send notification for invoice {self.invoice_number}: {str(e)}")
            
        # Update the previous status
        self._previous_status = self.status
    
    # FSM transitions
    @transition(field=status, source='draft', target='validated')
    def validate(self, user):
        """Validate the invoice"""
        self.validated_at = timezone.now()
        self.validated_by = user

    @transition(field=status, source='validated', target='approved')
    def approve(self, user):
        """Approve the invoice"""
        self.approved_at = timezone.now()
        self.approved_by = user

    @transition(field=status, source='approved', target='liability_posted')
    def post_liability(self, user):
        """Post liability to accounting"""
        self.liability_posted_at = timezone.now()
        self.liability_posted_by = user

    # Payments are allowed once the manager has approved the invoice, whether or not the
    # accountant has already posted the liability (see GUIDE_UTILISATEUR: "Approuvée ->
    # Comptabiliser la dette, Créer un paiement").
    PAYABLE_STATUSES = ('approved', 'liability_posted', 'paid_partial')

    @transition(field=status, source=['approved', 'liability_posted'], target='paid_partial')
    def mark_paid_partial(self, user):
        """Mark as partially paid"""
        self.paid_partial_at = timezone.now()
        self.paid_partial_by = user
        self._user_id = str(user.id) if user else None

    @transition(field=status, source=['approved', 'liability_posted', 'paid_partial'], target='paid_full')
    def mark_paid_full(self, user):
        """Mark as fully paid"""
        self.paid_full_at = timezone.now()
        self.paid_full_by = user
        self._user_id = str(user.id) if user else None

    def recompute_remaining(self):
        """
        Set ``remaining_amount`` from every payment of the invoice: payment batch lines,
        advance applications and manual payment records (including the payments made
        before go-live, taken over from Hypersoft). Does not save.
        """
        from_lines = self.payments.aggregate(total=models.Sum('amount_applied'))['total'] or Decimal('0')
        manual = self.manual_payments.aggregate(total=models.Sum('amount'))['total'] or Decimal('0')
        self.remaining_amount = max(Decimal('0'), self.total_ttc - from_lines - manual)
        return self.remaining_amount

    def apply_payment_status(self, user):
        """
        Move the invoice to paid_partial / paid_full according to ``remaining_amount``.
        Returns the transition name applied, or None when no transition was needed.
        Raises django_fsm.TransitionNotAllowed if the invoice is not payable.
        """
        if self.remaining_amount <= 0:
            if self.status != 'paid_full':
                self.mark_paid_full(user)
                return 'mark_paid_full'
        elif self.remaining_amount < self.total_ttc and self.status in ('approved', 'liability_posted'):
            self.mark_paid_partial(user)
            return 'mark_paid_partial'
        return None

    @transition(field=status, source='paid_full', target='payment_posted')
    def post_payment(self, user):
        """Post payment to accounting"""
        self.payment_posted_at = timezone.now()
        self.payment_posted_by = user

    @transition(field=status, source='validated', target='draft')
    def send_back(self, user):
        """Send invoice back to draft (accountant)"""
        self.sent_back_at = timezone.now()
        self.sent_back_by = user
        self._user_id = str(user.id) if user else None


class InvoiceLine(models.Model):
    """Invoice line items"""
    invoice = models.ForeignKey(Invoice, related_name='lines', on_delete=models.CASCADE,
                              verbose_name=_('Invoice'))
    line_no = models.PositiveIntegerField(_('Line Number'))
    article = models.ForeignKey(Article, on_delete=models.PROTECT, verbose_name=_('Article'))
    code_art = models.CharField(_('Article Code'), max_length=20)
    gl_account = models.ForeignKey(GLAccount, on_delete=models.PROTECT, verbose_name=_('GL Account'))
    qty = models.DecimalField(_('Quantity'), max_digits=12, decimal_places=3)
    unit_price = models.DecimalField(_('Unit Price'), max_digits=12, decimal_places=2)
    vat_rate = models.ForeignKey(VATRate, on_delete=models.PROTECT, verbose_name=_('VAT Rate'))
    tva = models.DecimalField(_('VAT Rate'), max_digits=5, decimal_places=2)
    amount_ht = models.DecimalField(_('Amount Excl. Tax'), max_digits=18, decimal_places=2)
    
    class Meta:
        verbose_name = _('Invoice Line')
        verbose_name_plural = _('Invoice Lines')
        ordering = ['invoice', 'line_no']
    
    def __str__(self):
        return f"{self.invoice.invoice_number} - Line {self.line_no}"


class Advance(models.Model):
    """Advance payments (4091 account)"""
    STATUS_CHOICES = (
        ('draft', _('Draft')),
        ('validated', _('Validated')),
        ('approved', _('Approved')),
        ('posted', _('Posted')),
        ('applied', _('Applied')),
        ('cleared', _('Cleared')),
    )
    
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    supplier = models.ForeignKey(Supplier, on_delete=models.PROTECT, 
                              verbose_name=_('Supplier'))
    # Keep code_tiers for backwards compatibility - will be phased out
    code_tiers = models.CharField(_('Supplier Code'), max_length=20)
    currency = models.ForeignKey(Currency, on_delete=models.PROTECT, verbose_name=_('Currency'))
    fx_rate = models.DecimalField(_('Exchange Rate'), max_digits=12, decimal_places=6)
    amount = models.DecimalField(_('Amount'), max_digits=18, decimal_places=2)
    remaining_amount = models.DecimalField(_('Remaining Amount'), max_digits=18, decimal_places=2)
    status = FSMField(_('Status'), default='draft', protected=True)
    created_by = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.PROTECT,
                                 verbose_name=_('Created By'))
    created_at = models.DateTimeField(_('Created At'), auto_now_add=True)
    validated_at = models.DateTimeField(_('Validated At'), null=True, blank=True)
    validated_by = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.PROTECT,
                                   related_name='validated_advances', null=True, blank=True,
                                   verbose_name=_('Validated By'))
    approved_at = models.DateTimeField(_('Approved At'), null=True, blank=True)
    approved_by = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.PROTECT,
                                  related_name='approved_advances', null=True, blank=True,
                                  verbose_name=_('Approved By'))
    posted_at = models.DateTimeField(_('Posted At'), null=True, blank=True)
    posted_by = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.PROTECT,
                                related_name='posted_advances', null=True, blank=True,
                                verbose_name=_('Posted By'))
    applied_at = models.DateTimeField(_('Applied At'), null=True, blank=True)
    applied_by = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.PROTECT,
                                related_name='applied_advances', null=True, blank=True,
                                verbose_name=_('Applied By'))
    cleared_at = models.DateTimeField(_('Cleared At'), null=True, blank=True)
    cleared_by = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.PROTECT,
                                related_name='cleared_advances', null=True, blank=True,
                                verbose_name=_('Cleared By'))
    sent_back_at = models.DateTimeField(_('Sent Back At'), null=True, blank=True)
    sent_back_by = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.PROTECT,
                                  related_name='sent_back_advances', null=True, blank=True,
                                  verbose_name=_('Sent Back By'))
    reference = models.CharField(_('Reference'), max_length=50)
    payment_date = models.DateField(_('Payment Date'))
    notes = models.TextField(_('Notes'), blank=True, null=True)
    
    # Track previous status for notification purposes
    _previous_status = None
    
    class Meta:
        verbose_name = _('Advance')
        verbose_name_plural = _('Advances')
        permissions = (
            ('validate_advance', _('Can validate advances')),
            ('approve_advance', _('Can approve advances')),
            ('post_advance', _('Can post advances')),
            ('apply_advance', _('Can apply advance to invoices')),
            ('clear_advance', _('Can mark advance as cleared')),
        )
    
    def __str__(self):
        return f"{self.reference} - {self.supplier.legal_name}"
    
    def __init__(self, *args, **kwargs):
        super().__init__(*args, **kwargs)
        # Store initial status to detect changes
        self._previous_status = self.status
    
    def save(self, *args, **kwargs):
        # Set remaining amount to amount initially for new advances
        if not self.pk:
            self.remaining_amount = self.amount
        
        # Check for status change
        status_changed = self.pk is not None and self.status != self._previous_status
        
        # Store the previous status before saving
        previous_status = self._previous_status
        
        # Save the model
        super().save(*args, **kwargs)
        
        # Send notification if status changed
        if status_changed:
            try:
                # Get user info if available
                username = None
                user_id = None
                if hasattr(self, '_user_id') and self._user_id:
                    try:
                        from django.contrib.auth import get_user_model
                        User = get_user_model()
                        user = User.objects.get(id=int(self._user_id))
                        username = user.get_username()
                        user_id = self._user_id
                    except Exception as e:
                        logger = logging.getLogger(__name__)
                        logger.error(f"Error getting username for advance status change: {str(e)}")
                
                # Record status change in history
                try:
                    # Import ContentType for the StatusHistory
                    from django.contrib.contenttypes.models import ContentType
                    
                    StatusHistory.objects.create(
                        content_type=ContentType.objects.get_for_model(self),
                        object_id=self.id,
                        from_status=previous_status,
                        to_status=self.status,
                        changed_by_id=int(user_id) if user_id else None
                    )
                    
                    logger = logging.getLogger(__name__)
                    logger.info(
                        f"Recorded status history for advance {self.reference}: "
                        f"{previous_status} → {self.status} by user_id={user_id}"
                    )
                except Exception as e:
                    logger = logging.getLogger(__name__)
                    logger.error(f"Failed to record status history for advance {self.reference}: {str(e)}")
            except Exception as e:
                # Log the error but continue execution
                logger = logging.getLogger(__name__)
                logger.error(f"Failed to process status change for advance {self.reference}: {str(e)}")
            
        # Update the previous status
        self._previous_status = self.status
    
    # FSM transitions
    @transition(field=status, source='draft', target='validated',
              permission=lambda instance, user: user.has_perm('invoicing.validate_advance'))
    def validate(self, user):
        """Validate advance (accountant)"""
        self.validated_at = timezone.now()
        self.validated_by = user
        # Store user ID as string for status history tracking
        self._user_id = str(user.id) if user else None
        # Log the transition for debugging
        logger = logging.getLogger(__name__)
        logger.info(f"Advance {self.reference} transitioning from draft to validated by user_id={self._user_id}")
    
    @transition(field=status, source='validated', target='approved',
              permission=lambda instance, user: user.has_perm('invoicing.approve_advance'))
    def approve(self, user):
        """Approve advance (manager)"""
        self.approved_at = timezone.now()
        self.approved_by = user
        # Store user ID as string for status history tracking
        self._user_id = str(user.id) if user else None
        # Log the transition for debugging
        logger = logging.getLogger(__name__)
        logger.info(f"Advance {self.reference} transitioning from validated to approved by user_id={self._user_id}")
    
    @transition(field=status, source='approved', target='posted',
              permission=lambda instance, user: user.has_perm('invoicing.post_advance'))
    def post(self, user):
        """Post advance to accounting (accountant)"""
        self.posted_at = timezone.now()
        self.posted_by = user
        # Store user ID as string for status history tracking
        self._user_id = str(user.id) if user else None
        # Log the transition for debugging
        logger = logging.getLogger(__name__)
        logger.info(f"Advance {self.reference} transitioning from approved to posted by user_id={self._user_id}")
    
    @transition(field=status, source=['posted', 'applied'], target='applied',
              permission=lambda instance, user: user.has_perm('invoicing.apply_advance'))
    def apply(self, user):
        """Apply advance to invoice (treasury)"""
        self.applied_at = timezone.now()
        self.applied_by = user
        # Store user ID as string for status history tracking
        self._user_id = str(user.id) if user else None
        # Log the transition for debugging
        logger = logging.getLogger(__name__)
        logger.info(f"Advance {self.reference} transitioning to applied by user_id={self._user_id}")
    
    @transition(field=status, source=['posted', 'applied'], target='cleared',
              permission=lambda instance, user: user.has_perm('invoicing.clear_advance'))
    def mark_cleared(self, user):
        """Mark advance as cleared (treasury)"""
        self.cleared_at = timezone.now()
        self.cleared_by = user
        # Store user ID as string for status history tracking
        self._user_id = str(user.id) if user else None
        # Log the transition for debugging
        logger = logging.getLogger(__name__)
        logger.info(f"Advance {self.reference} transitioning to cleared by user_id={self._user_id}")
    
    @transition(field=status, source='validated', target='draft',
              permission=lambda instance, user: user.has_perm('invoicing.validate_advance'))
    def send_back(self, user):
        """Send advance back to draft (accountant)"""
        self.sent_back_at = timezone.now()
        self.sent_back_by = user
        # Store user ID as string for status history tracking
        self._user_id = str(user.id) if user else None
        # Log the transition for debugging
        logger = logging.getLogger(__name__)
        logger.info(f"Advance {self.reference} transitioning from validated to draft by user_id={self._user_id}")


class PaymentBatch(models.Model):
    """Payment batch with FSM status transitions"""
    TYPE_CHOICES = (
        ('single', _('Single')),
        ('batch', _('Batch')),
    )
    
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    batch_number = models.CharField(_('Batch Number'), max_length=50, blank=True, null=True)
    supplier = models.ForeignKey(Supplier, on_delete=models.PROTECT, 
                              verbose_name=_('Supplier'))
    # Keep code_tiers for backwards compatibility - will be phased out
    code_tiers = models.CharField(_('Supplier Code'), max_length=20)
    currency = models.ForeignKey(Currency, on_delete=models.PROTECT, verbose_name=_('Currency'))
    fx_rate = models.DecimalField(_('Exchange Rate'), max_digits=12, decimal_places=6)
    total_amount = models.DecimalField(_('Total Amount'), max_digits=18, decimal_places=2)
    company_bank_account = models.ForeignKey(CompanyBankAccount, on_delete=models.PROTECT,
                                           verbose_name=_('Company Bank Account'),
                                           null=True, blank=True)
    supplier_bank_account = models.ForeignKey(SupplierBankAccount, on_delete=models.PROTECT,
                                           verbose_name=_('Supplier Bank Account'),
                                           null=True, blank=True)
    # Keep bank_account for backwards compatibility - will be phased out
    bank_account = models.CharField(_('Bank Account'), max_length=20, blank=True, null=True)
    payment_date = models.DateField(_('Payment Date'))
    status = FSMField(_('Status'), default='pending', protected=True)
    type = models.CharField(_('Type'), max_length=6, choices=TYPE_CHOICES)
    invoice_count = models.IntegerField(_('Invoice Count'), default=0)
    created_by = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.PROTECT,
                                 verbose_name=_('Created By'))
    created_at = models.DateTimeField(_('Created At'), auto_now_add=True)
    
    # Tracking fields for all status changes
    validated_at = models.DateTimeField(_('Validated At'), null=True, blank=True)
    validated_by = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.PROTECT,
                                   related_name='validated_payments', null=True, blank=True,
                                   verbose_name=_('Validated By'))
    sent_at = models.DateTimeField(_('Sent At'), null=True, blank=True)
    sent_by = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.PROTECT,
                              related_name='sent_payments', null=True, blank=True,
                              verbose_name=_('Sent By'))
    processing_at = models.DateTimeField(_('Processing Started At'), null=True, blank=True)
    processing_by = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.PROTECT,
                                   related_name='processing_payments', null=True, blank=True,
                                   verbose_name=_('Processing Started By'))
    paid_at = models.DateTimeField(_('Paid At'), null=True, blank=True)
    paid_by = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.PROTECT,
                              related_name='paid_payments', null=True, blank=True,
                              verbose_name=_('Paid By'))
    posted_at = models.DateTimeField(_('Posted At'), null=True, blank=True)
    posted_by = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.PROTECT,
                                related_name='posted_payments', null=True, blank=True,
                                verbose_name=_('Posted By'))
    
    # Track previous status for notification purposes
    _previous_status = None
    _user_id = None
    
    class Meta:
        verbose_name = _('Payment Batch')
        verbose_name_plural = _('Payment Batches')
        permissions = (
            ('validate_payment', _('Can validate payment')),
            ('send_payment', _('Can send payment')),
            ('process_payment', _('Can process payment')),
            ('mark_paid_payment', _('Can mark payment as paid')),
            ('post_payment', _('Can post payment')),
        )
    
    def __str__(self):
        return f"Payment {self.id} - {self.code_tiers}"
    
    def __init__(self, *args, **kwargs):
        super().__init__(*args, **kwargs)
        # Store initial status to detect changes
        self._previous_status = self.status
    
    def save(self, *args, **kwargs):
        # Check for status change
        status_changed = self.pk is not None and self.status != self._previous_status
        
        # Save the model
        super().save(*args, **kwargs)
        
        # Send notification if status changed
        if status_changed:
            try:
                from core.notifications import send_notification_to_role
                from notifications.services import NotificationService as DBNotificationService
                
                previous_status = self._previous_status
                
                # Get user info if available
                username = None
                user_id = None
                if hasattr(self, '_user_id') and self._user_id:
                    try:
                        from django.contrib.auth import get_user_model
                        User = get_user_model()
                        user = User.objects.get(id=int(self._user_id))
                        username = user.get_username()
                        user_id = self._user_id
                    except Exception as e:
                        logger = logging.getLogger(__name__)
                        logger.error(f"Error getting username: {str(e)}")
                
                # Prepare notification payload
                payload = {
                    "payment_id": str(self.id),
                    "supplier_code": self.code_tiers,
                    "currency": str(self.currency.code),
                    "amount": float(self.total_amount),
                    "status": self.status,
                    "previous_status": previous_status,
                    "payment_date": self.payment_date.strftime("%Y-%m-%d")
                }
                
                # Add action performed
                action_map = {
                    'validated': 'validated',
                    'sent': 'sent to bank',
                    'processing': 'marked as processing',
                    'paid': 'marked as paid',
                    'posted': 'posted to accounting'
                }
                
                action = action_map.get(self.status, 'updated')
                payload["action"] = action
                
                # Add user who performed the action
                if username:
                    payload["updated_by"] = username
                
                # Send to all relevant roles
                roles_to_notify = ['accountant', 'treasury']
                action_fr = {'validated': 'validé', 'sent to bank': 'envoyé à la banque', 'marked as processing': 'en traitement', 'marked as paid': 'payé', 'posted to accounting': 'comptabilisé'}.get(action, 'mis à jour')
                content = f"Lot de paiement {getattr(self, 'batch_number', None) or self.id} {action_fr}" + (f" par {username}" if username else "")
                for role in roles_to_notify:
                    send_notification_to_role(role, f'payment-{action.replace(" ", "-")}', content, notification_type='payment', reference_id=str(self.id), payload=payload)
                
                # Create notification in the database
                if user_id:
                    DBNotificationService.create_notification(
                        user_id=int(user_id),
                        content=content,
                        notification_type='payment',
                        reference_id=str(self.id),
                        payload=payload
                    )
                
                # Record status change in history
                try:
                    StatusHistory.objects.create(
                        content_type=ContentType.objects.get_for_model(self),
                        object_id=self.id,
                        from_status=previous_status,
                        to_status=self.status,
                        changed_by_id=int(user_id) if user_id else None
                    )
                except Exception as e:
                    logger = logging.getLogger(__name__)
                    logger.error(f"Failed to record status history for payment {self.id}: {str(e)}")
                
            except Exception as e:
                # Log the error but continue execution
                logger = logging.getLogger(__name__)
                logger.error(f"Failed to send notification for payment {self.id}: {str(e)}")
        
        # Update the previous status
        self._previous_status = self.status
    
    # FSM transitions
    @transition(field=status, source='pending', target='validated')
    def validate(self, user):
        """Validate the payment batch"""
        self.validated_at = timezone.now()
        self.validated_by = user

    @transition(field=status, source='validated', target='sent')
    def send(self, user):
        """Send payment to bank"""
        self.sent_at = timezone.now()
        self.sent_by = user

    @transition(field=status, source='sent', target='processing')
    def mark_processing(self, user):
        """Mark payment as being processed"""
        self.processing_at = timezone.now()
        self.processing_by = user

    @transition(field=status, source='processing', target='paid')
    def mark_paid(self, user):
        """Mark payment as paid"""
        self.paid_at = timezone.now()
        self.paid_by = user

    @transition(field=status, source='paid', target='posted')
    def post(self, user):
        """Post payment to accounting"""
        self.posted_at = timezone.now()
        self.posted_by = user


class PaymentLine(models.Model):
    """Payment batch line items"""
    # Null for advance applications (an advance settles an invoice without a bank batch)
    batch = models.ForeignKey(PaymentBatch, related_name='lines', on_delete=models.CASCADE,
                            verbose_name=_('Payment Batch'), null=True, blank=True)
    invoice = models.ForeignKey(Invoice, related_name='payments', on_delete=models.PROTECT,
                              verbose_name=_('Invoice'))
    amount_applied = models.DecimalField(_('Amount Applied'), max_digits=18, decimal_places=2)
    inv_fx_rate = models.DecimalField(_('Invoice Exchange Rate'), max_digits=12, decimal_places=6)
    advance = models.ForeignKey(Advance, related_name='payment_applications', on_delete=models.PROTECT,
                              verbose_name=_('Advance'), null=True, blank=True)
    
    class Meta:
        verbose_name = _('Payment Line')
        verbose_name_plural = _('Payment Lines')
    
    def __str__(self):
        source = f"Payment {self.batch_id}" if self.batch_id else f"Advance {self.advance_id}"
        return f"{source} - Invoice {self.invoice.invoice_number}"
    
    def save(self, *args, **kwargs):
        """
        Persist the line and keep the invoice's ``remaining_amount`` in sync with the
        sum of every payment line (batch payments and advance applications).

        The invoice *status* is deliberately not changed here: a payment batch only
        settles the invoice once treasury marks the batch as paid
        (``PaymentBatchViewSet.mark_paid``), and advance applications call
        ``Invoice.apply_payment_status`` themselves.
        """
        super().save(*args, **kwargs)

        invoice = self.invoice
        invoice.recompute_remaining()
        invoice.save(update_fields=['remaining_amount'])


class PaymentRecord(models.Model):
    """Manual payment record for invoices"""
    PAYMENT_METHOD_CHOICES = (
        ('bank_transfer', _('Bank Transfer')),
        ('credit_card', _('Credit Card')),
        ('check', _('Check')),
        ('cash', _('Cash')),
        ('other', _('Other')),
    )
    
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    invoice = models.ForeignKey(Invoice, related_name='manual_payments', on_delete=models.CASCADE,
                               verbose_name=_('Invoice'))
    payment_date = models.DateField(_('Payment Date'))
    payment_method = models.CharField(_('Payment Method'), max_length=20, choices=PAYMENT_METHOD_CHOICES)
    reference_number = models.CharField(_('Reference Number'), max_length=100, null=True, blank=True)
    amount = models.DecimalField(_('Amount'), max_digits=18, decimal_places=2)
    notes = models.TextField(_('Notes'), null=True, blank=True)
    created_by = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.PROTECT,
                                  verbose_name=_('Created By'))
    created_at = models.DateTimeField(_('Created At'), auto_now_add=True)
    
    class Meta:
        verbose_name = _('Payment Record')
        verbose_name_plural = _('Payment Records')
    
    def __str__(self):
        return f"Payment {self.id} - Invoice {self.invoice.invoice_number}"



class HypersoftSync(models.Model):
    """One analysis or import of a Hypersoft company folder, run from the "Import Hypersoft" page."""
    KIND_CHOICES = (
        ('analyse', _('Analysis')),
        ('import', _('Import')),
    )
    STATUS_CHOICES = (
        ('running', _('Running')),
        ('done', _('Done')),
        ('failed', _('Failed')),
    )

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    kind = models.CharField(_('Kind'), max_length=10, choices=KIND_CHOICES)
    status = models.CharField(_('Status'), max_length=10, choices=STATUS_CHOICES, default='running')
    source_path = models.CharField(_('Source Path'), max_length=500)
    accounting_only = models.BooleanField(_('Accounting Only'), default=False)
    folder = models.CharField(_('Folder'), max_length=255, blank=True, default='')
    folder_signature = models.TextField(_('Folder Signature'), blank=True, default='')
    step = models.CharField(_('Current Step'), max_length=200, blank=True, default='')
    message = models.TextField(_('Message'), blank=True, default='')
    summary = models.JSONField(_('Summary'), default=dict, blank=True)
    report_file = models.CharField(_('Report File'), max_length=500, blank=True, default='')
    analysis = models.ForeignKey('self', on_delete=models.SET_NULL, null=True, blank=True,
                                 related_name='imports', verbose_name=_('Analysis'))
    created_by = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.PROTECT,
                                   verbose_name=_('Created By'))
    created_at = models.DateTimeField(_('Created At'), auto_now_add=True)
    finished_at = models.DateTimeField(_('Finished At'), null=True, blank=True)

    class Meta:
        verbose_name = _('Hypersoft Synchronisation')
        verbose_name_plural = _('Hypersoft Synchronisations')
        ordering = ['-created_at']

    def __str__(self):
        return f"{self.kind} {self.folder} {self.status}"

# Add these fields to Company after the related models are defined
# This avoids circular import issues
def add_default_relations():
    # Add relation fields to Company model
    Company.add_to_class(
        'default_bank_account',
        models.ForeignKey(
            'CompanyBankAccount',
            on_delete=models.SET_NULL,
            verbose_name=_('Default Bank Account'),
            related_name='default_for_companies',
            null=True,
            blank=True
        )
    )
    
    Company.add_to_class(
        'default_contact',
        models.ForeignKey(
            'CompanyContact',
            on_delete=models.SET_NULL,
            verbose_name=_('Default Contact'),
            related_name='default_for_companies',
            null=True,
            blank=True
        )
    )

# Call this function after all models are defined
models.signals.class_prepared.connect(
    lambda sender, **kwargs: add_default_relations() 
    if sender.__name__ == 'CompanyContact' else None
)


# Accounting data read from Hypersoft (entries, balances, sites, customers)
from .models_accounting import (  # noqa: E402,F401
    Customer, HypersoftAccountBalance, HypersoftEntry, HypersoftFolder, HypersoftSite, TaxObligation,
)
