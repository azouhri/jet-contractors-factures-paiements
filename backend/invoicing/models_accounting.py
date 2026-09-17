"""
Accounting data read from Hypersoft (read-only copies), for the management KPIs.

One HypersoftFolder per company-year folder (CRJETC-24, CRJETC-25...). Each import of a
folder replaces its entries and its monthly balances. Amounts are in XOF: Hypersoft keeps
no foreign-currency amount on the entries of Jet Contractors' folders.
"""

from django.conf import settings
from django.db import models
from django.utils.translation import gettext_lazy as _


class HypersoftFolder(models.Model):
    name = models.CharField(_('Folder'), max_length=100, unique=True)
    fiscal_year = models.PositiveSmallIntegerField(_('Fiscal Year'), null=True, blank=True)
    first_entry_date = models.DateField(_('First Entry Date'), null=True, blank=True)
    last_entry_date = models.DateField(_('Last Entry Date'), null=True, blank=True)
    entry_count = models.PositiveIntegerField(_('Entries'), default=0)
    has_opening_entries = models.BooleanField(_('Has Opening Entries'), default=False)
    imported_at = models.DateTimeField(_('Imported At'), null=True, blank=True)
    imported_by = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.SET_NULL, null=True, blank=True,
                                    related_name='+', verbose_name=_('Imported By'))

    class Meta:
        verbose_name = _('Hypersoft Folder')
        verbose_name_plural = _('Hypersoft Folders')
        ordering = ['-fiscal_year', 'name']

    def __str__(self):
        return self.name


class HypersoftSite(models.Model):
    """Construction site / cost centre (Hypersoft CEN.FIC)."""
    code = models.CharField(_('Code'), max_length=10, unique=True)
    name = models.CharField(_('Name'), max_length=100)

    class Meta:
        verbose_name = _('Site')
        verbose_name_plural = _('Sites')
        ordering = ['code']

    def __str__(self):
        return f"{self.code} - {self.name}"


class HypersoftEntry(models.Model):
    folder = models.ForeignKey(HypersoftFolder, on_delete=models.CASCADE, related_name='entries')
    fiscal_year = models.PositiveSmallIntegerField(_('Fiscal Year'), null=True, blank=True)
    journal = models.CharField(_('Journal'), max_length=10)
    entry_date = models.DateField(_('Date'), null=True, blank=True)
    piece = models.CharField(_('Entry Number'), max_length=20, blank=True, default='')
    line_no = models.IntegerField(_('Line'), default=0)
    account_code = models.CharField(_('Account'), max_length=20)
    site_code = models.CharField(_('Site'), max_length=10, blank=True, default='')
    label = models.CharField(_('Label'), max_length=120, blank=True, default='')
    debit = models.DecimalField(_('Debit'), max_digits=18, decimal_places=2, default=0)
    credit = models.DecimalField(_('Credit'), max_digits=18, decimal_places=2, default=0)
    currency = models.CharField(_('Currency'), max_length=3, default='XOF')
    amount_currency = models.DecimalField(_('Amount in Currency'), max_digits=18, decimal_places=2,
                                          null=True, blank=True)
    is_closing = models.BooleanField(_('Closing Entry'), default=False)

    class Meta:
        verbose_name = _('Hypersoft Entry')
        verbose_name_plural = _('Hypersoft Entries')
        indexes = [
            models.Index(fields=['account_code', 'entry_date'], name='hsentry_account_date'),
            models.Index(fields=['site_code', 'entry_date'], name='hsentry_site_date'),
            models.Index(fields=['folder', 'journal'], name='hsentry_folder_journal'),
        ]


class HypersoftAccountBalance(models.Model):
    """Movements of one account on one site in one month (rebuilt at every import of the folder)."""
    folder = models.ForeignKey(HypersoftFolder, on_delete=models.CASCADE, related_name='balances')
    account_code = models.CharField(_('Account'), max_length=20)
    site_code = models.CharField(_('Site'), max_length=10, blank=True, default='')
    month = models.DateField(_('Month'))
    is_closing = models.BooleanField(_('Closing Entries'), default=False)
    debit = models.DecimalField(_('Debit'), max_digits=18, decimal_places=2, default=0)
    credit = models.DecimalField(_('Credit'), max_digits=18, decimal_places=2, default=0)
    balance = models.DecimalField(_('Balance'), max_digits=18, decimal_places=2, default=0)

    class Meta:
        verbose_name = _('Account Balance')
        verbose_name_plural = _('Account Balances')
        constraints = [
            models.UniqueConstraint(fields=['folder', 'account_code', 'site_code', 'month', 'is_closing'],
                                    name='hsbalance_unique'),
        ]
        indexes = [
            models.Index(fields=['account_code', 'month'], name='hsbalance_account_month'),
            models.Index(fields=['site_code', 'month'], name='hsbalance_site_month'),
        ]


class Customer(models.Model):
    """Customer (Hypersoft customer sub-account 411..., or third party of kind C)."""
    code = models.CharField(_('Code'), max_length=20, primary_key=True)
    name = models.CharField(_('Name'), max_length=100)
    account = models.ForeignKey('invoicing.GLAccount', on_delete=models.PROTECT, null=True, blank=True,
                                related_name='customers', verbose_name=_('GL Account'))
    payment_terms = models.PositiveIntegerField(_('Payment Terms (Days)'), default=30)
    is_active = models.BooleanField(_('Active'), default=True)
    created_at = models.DateTimeField(_('Created At'), auto_now_add=True)

    class Meta:
        verbose_name = _('Customer')
        verbose_name_plural = _('Customers')
        ordering = ['name']

    def __str__(self):
        return f"{self.code} - {self.name}"


class TaxObligation(models.Model):
    """
    A tax to declare and pay, with the ledger accounts holding it and its legal deadline
    (day of the month following the period). Defaults from Benin's Code général des
    impôts 2025; editable by administrators.
    """
    code = models.CharField(_('Code'), max_length=20, primary_key=True)
    label = models.CharField(_('Label'), max_length=100)
    account_prefixes = models.CharField(_('Account Prefixes'), max_length=200,
                                        help_text=_('Comma-separated account prefixes, e.g. 443,444,445'))
    deadline_day = models.PositiveSmallIntegerField(_('Deadline Day'), default=10)
    legal_reference = models.CharField(_('Legal Reference'), max_length=200, blank=True, default='')
    sort_order = models.PositiveSmallIntegerField(_('Order'), default=0)
    is_active = models.BooleanField(_('Active'), default=True)

    class Meta:
        verbose_name = _('Tax Obligation')
        verbose_name_plural = _('Tax Obligations')
        ordering = ['sort_order', 'code']

    def __str__(self):
        return self.label

    @property
    def prefixes(self):
        return [p.strip() for p in self.account_prefixes.split(',') if p.strip()]
