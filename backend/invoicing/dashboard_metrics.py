"""
Shared rules of the management dashboard.

* Amounts are always in XOF: amount x exchange rate of the invoice (or of the batch).
* Due date = invoice date + supplier payment terms, counted from the end of the invoice
  month when the supplier pays "fin de mois". An invoice is overdue when its due date is
  before today (an invoice due today is not overdue).
* Amount owed = remaining amount of validated, approved, posted and partly paid invoices.
  Drafts are waiting for validation and are reported separately.
* Invoices carried over from the previous year (Hypersoft opening entries, "report à
  nouveau") carry the opening date, not their real date: their age is unknown.
* Periods are calendar months, based on the invoice date (imported invoices were all
  created on the import day, so created_at means nothing for them).
* Year filter: one calendar year of invoice date (or fiscal year of the Hypersoft folder),
  or all years.
"""

import calendar
from dataclasses import dataclass
from datetime import date, timedelta
from decimal import Decimal
from typing import Iterable, List, Optional

from django.db.models import DecimalField, ExpressionWrapper, F, Q

OPEN_STATUSES = ('validated', 'approved', 'liability_posted', 'paid_partial')
DRAFT_STATUS = 'draft'
PAID_BATCH_STATUSES = ('paid', 'posted')
TAKEOVER_PAYMENT_REFERENCE = 'REPRISE-HYPERSOFT'
SYNC_PAYMENT_REFERENCE = 'HYPERSOFT-SYNC'
CARRIED_OVER_MARKERS = ('report a nouveau', 'report à nouveau')
ZERO = Decimal('0')

AGING_NOT_DUE = 'Not Due'
AGING_UNKNOWN = 'Unknown'
AGING_BUCKETS = (AGING_NOT_DUE, '0-30', '31-60', '61-90', '90+', AGING_UNKNOWN)

XOF_AMOUNT = DecimalField(max_digits=24, decimal_places=2)


def xof(amount, fx_rate) -> Decimal:
    """Amount converted to XOF (rate 1 for XOF amounts)."""
    return (Decimal(amount or 0) * Decimal(fx_rate or 1)).quantize(Decimal('0.01'))


def xof_expression(amount_field: str, rate_field: str):
    """Database expression of an amount in XOF, for Sum()."""
    return ExpressionWrapper(F(amount_field) * F(rate_field), output_field=XOF_AMOUNT)


def end_of_month(day: date) -> date:
    return day.replace(day=calendar.monthrange(day.year, day.month)[1])


def add_months(day: date, months: int) -> date:
    """Same day `months` later (clamped to the end of the month); months may be negative."""
    index = day.year * 12 + day.month - 1 + months
    year, month = divmod(index, 12)
    month += 1
    return day.replace(year=year, month=month, day=min(day.day, calendar.monthrange(year, month)[1]))


def month_starts(count: int, today: date) -> List[date]:
    """First day of each of the last `count` calendar months, oldest first, current month last."""
    first = today.replace(day=1)
    return [add_months(first, -offset) for offset in range(count - 1, -1, -1)]


def period_start(months: int, today: date) -> date:
    """First day of the period covering the last `months` calendar months (current one included)."""
    return month_starts(max(1, months), today)[0]


def due_date(invoice_date: date, payment_terms: int, payment_terms_eom: bool) -> date:
    base = end_of_month(invoice_date) if payment_terms_eom else invoice_date
    return base + timedelta(days=payment_terms or 0)


def invoice_due_date(invoice) -> date:
    supplier = invoice.supplier
    return due_date(invoice.invoice_date, supplier.payment_terms, supplier.payment_terms_eom)


def is_overdue(due: date, today: date) -> bool:
    return due < today


def is_carried_over(invoice) -> bool:
    text = f"{getattr(invoice, 'label', '')} {getattr(invoice, 'notes', '')}".lower()
    return (any(marker in text for marker in CARRIED_OVER_MARKERS)
            or invoice.invoice_number.upper().startswith('AN-'))


def carried_over_q(prefix: str = '') -> Q:
    """Database filter equivalent to is_carried_over()."""
    query = Q(**{f'{prefix}invoice_number__istartswith': 'AN-'})
    for marker in CARRIED_OVER_MARKERS:
        query |= Q(**{f'{prefix}label__icontains': marker}) | Q(**{f'{prefix}notes__icontains': marker})
    return query


@dataclass
class OpenInvoice:
    """One owed invoice with everything the dashboard needs, computed once."""
    invoice: object
    due: date
    remaining_xof: Decimal
    total_xof: Decimal
    carried_over: bool
    days_overdue: int
    bucket: str

    @property
    def overdue(self) -> bool:
        return self.bucket not in (AGING_NOT_DUE, AGING_UNKNOWN)


def aging_bucket(days_overdue: int, carried_over: bool) -> str:
    if carried_over:
        return AGING_UNKNOWN
    if days_overdue <= 0:
        return AGING_NOT_DUE
    if days_overdue <= 30:
        return '0-30'
    if days_overdue <= 60:
        return '31-60'
    if days_overdue <= 90:
        return '61-90'
    return '90+'


def analyse_invoices(invoices: Iterable, today: date) -> List[OpenInvoice]:
    result = []
    for invoice in invoices:
        due = invoice_due_date(invoice)
        carried = is_carried_over(invoice)
        days = (today - due).days if is_overdue(due, today) else 0
        result.append(OpenInvoice(
            invoice=invoice, due=due,
            remaining_xof=xof(invoice.remaining_amount, invoice.fx_rate),
            total_xof=xof(invoice.total_ttc, invoice.fx_rate),
            carried_over=carried, days_overdue=days, bucket=aging_bucket(days, carried),
        ))
    return result


def open_invoices(today: date, statuses=OPEN_STATUSES, year: Optional[int] = None) -> List[OpenInvoice]:
    """Open invoices; with `year`, only those dated that year."""
    from invoicing.models import Invoice
    queryset = (Invoice.objects.filter(status__in=statuses, remaining_amount__gt=0)
                .select_related('supplier', 'currency'))
    if year:
        queryset = queryset.filter(invoice_date__year=year)
    return analyse_invoices(queryset, today)


def parse_year(value) -> Optional[int]:
    """Year of the `year` query parameter; None means all years."""
    try:
        year = int(value)
    except (TypeError, ValueError):
        return None
    return year if 1900 <= year <= 2999 else None


def available_years() -> List[int]:
    """Years with invoices or with an imported Hypersoft folder, most recent first."""
    from django.db.models.functions import ExtractYear
    from invoicing.models import HypersoftFolder, Invoice
    years = set(Invoice.objects.annotate(y=ExtractYear('invoice_date')).values_list('y', flat=True).distinct())
    years |= set(HypersoftFolder.objects.exclude(fiscal_year=None).values_list('fiscal_year', flat=True))
    return sorted((y for y in years if y), reverse=True)


def payments_between(start: date, end: date) -> dict:
    """Payments made in [start, end], in XOF: paid batches, recorded payments, Hypersoft-synced ones."""
    from django.db.models import Sum
    from invoicing.models import PaymentBatch, PaymentRecord

    batches = (PaymentBatch.objects.filter(status__in=PAID_BATCH_STATUSES,
                                           payment_date__gte=start, payment_date__lte=end)
               .aggregate(total=Sum(xof_expression('total_amount', 'fx_rate')))['total'] or ZERO)
    records = PaymentRecord.objects.filter(payment_date__gte=start, payment_date__lte=end)
    manual = (records.exclude(reference_number__in=(TAKEOVER_PAYMENT_REFERENCE, SYNC_PAYMENT_REFERENCE))
              .aggregate(total=Sum(xof_expression('amount', 'invoice__fx_rate')))['total'] or ZERO)
    synced = (records.filter(reference_number=SYNC_PAYMENT_REFERENCE)
              .aggregate(total=Sum(xof_expression('amount', 'invoice__fx_rate')))['total'] or ZERO)
    return {'batches': batches, 'manual': manual, 'hypersoft': synced, 'total': batches + manual}


def as_number(value) -> float:
    """JSON-friendly number (the frontend formats it)."""
    return float(value or 0)


def month_label(day: date) -> str:
    return day.strftime('%Y-%m')


def safe_percent(part, whole) -> float:
    return round(float(part) / float(whole) * 100, 1) if whole else 0.0

