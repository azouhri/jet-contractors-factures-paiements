"""
Management dashboard endpoints (admin and managers). Rules in dashboard_metrics.py.
"""

from collections import defaultdict
from decimal import Decimal

from django.db.models import Count, Sum
from django.db.models.functions import TruncMonth
from django.utils import timezone
from rest_framework.decorators import api_view, permission_classes
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response

from . import dashboard_metrics as dm
from .models import Advance, Invoice, InvoiceLine, PaymentBatch, Supplier
from .permissions import IsManagementViewer

MONTHS_FR = ('janv.', 'févr.', 'mars', 'avr.', 'mai', 'juin', 'juil.', 'août', 'sept.', 'oct.', 'nov.', 'déc.')
STATUS_FR = {
    'draft': 'Brouillon', 'validated': 'Validée', 'approved': 'Approuvée', 'liability_posted': 'Comptabilisée',
    'paid_partial': 'Partiellement payée', 'paid_full': 'Entièrement payée', 'payment_posted': 'Paiement comptabilisé',
}


def _months_param(request, default=12) -> int:
    try:
        value = int(request.query_params.get('months', default))
    except (TypeError, ValueError):
        value = default
    return max(1, min(value, 36))


def _today():
    return timezone.localdate()


def _month_name(day) -> str:
    return f"{MONTHS_FR[day.month - 1]} {day.year}"


def monthly_invoices(months: int, today):
    """Invoices received per calendar month (by invoice date), in XOF; carried-over ones excluded."""
    starts = dm.month_starts(months, today)
    rows = (Invoice.objects.filter(invoice_date__gte=starts[0], invoice_date__lte=dm.end_of_month(today))
            .exclude(dm.carried_over_q())
            .annotate(month=TruncMonth('invoice_date'))
            .values('month')
            .annotate(count=Count('id'), amount=Sum(dm.xof_expression('total_ttc', 'fx_rate'))))
    by_month = {row['month']: row for row in rows}
    result = []
    for start in starts:
        row = by_month.get(start, {})
        result.append({'month': _month_name(start), 'monthKey': dm.month_label(start),
                       'count': row.get('count', 0), 'amount': dm.as_number(row.get('amount'))})
    return result


def _currency_rows(items):
    """Native amounts per currency (never added across currencies)."""
    table = {}
    for item in items:
        invoice = item.invoice
        code = invoice.currency.code
        row = table.setdefault(code, {'currency': code, 'name': invoice.currency.name, 'outstanding': Decimal(0),
                                      'due': Decimal(0), 'overdue': Decimal(0), 'unknown': Decimal(0),
                                      'outstandingXof': Decimal(0)})
        row['outstanding'] += invoice.remaining_amount
        row['outstandingXof'] += item.remaining_xof
        if item.bucket == dm.AGING_UNKNOWN:
            row['unknown'] += invoice.remaining_amount
        elif item.overdue:
            row['overdue'] += invoice.remaining_amount
        else:
            row['due'] += invoice.remaining_amount
    return sorted(table.values(), key=lambda r: -r['outstandingXof'])


def _numbers(row: dict) -> dict:
    return {k: (dm.as_number(v) if isinstance(v, Decimal) else v) for k, v in row.items()}


@api_view(['GET'])
@permission_classes([IsAuthenticated, IsManagementViewer])
def dashboard_insights(request):
    """Overview tab: amounts owed, due and overdue, statuses, monthly trend, top suppliers."""
    months = _months_param(request)
    today = _today()
    start = dm.period_start(months, today)
    items = dm.open_invoices(today)

    outstanding = sum((i.remaining_xof for i in items), Decimal(0))
    overdue = [i for i in items if i.overdue]
    unknown = [i for i in items if i.bucket == dm.AGING_UNKNOWN]
    not_due = [i for i in items if i.bucket == dm.AGING_NOT_DUE]
    currency_rows = _currency_rows(items)

    drafts = Invoice.objects.filter(status=dm.DRAFT_STATUS).aggregate(
        count=Count('id'), amount=Sum(dm.xof_expression('total_ttc', 'fx_rate')))

    this_month = today.replace(day=1)
    paid = dm.payments_between(this_month, today)
    invoiced = (Invoice.objects.filter(invoice_date__gte=this_month, invoice_date__lte=today)
                .exclude(status=dm.DRAFT_STATUS)
                .aggregate(total=Sum(dm.xof_expression('total_ttc', 'fx_rate')))['total'])

    top_suppliers = (Invoice.objects.filter(invoice_date__gte=start).exclude(status=dm.DRAFT_STATUS)
                     .values('supplier__legal_name')
                     .annotate(amount=Sum(dm.xof_expression('total_ttc', 'fx_rate')))
                     .order_by('-amount')[:5])

    advances = Advance.objects.filter(status__in=['approved', 'posted', 'applied', 'cleared']).aggregate(
        issued=Sum(dm.xof_expression('amount', 'fx_rate')))
    remaining_advances = Advance.objects.filter(status__in=['approved', 'posted', 'applied']).aggregate(
        remaining=Sum(dm.xof_expression('remaining_amount', 'fx_rate')))['remaining'] or Decimal(0)
    issued = advances['issued'] or Decimal(0)

    def distribution(queryset, date_field):
        rows = (queryset.filter(**{f'{date_field}__gte': start}).values('status')
                .annotate(count=Count('id')).order_by('status'))
        return [{'name': r['status'], 'value': r['count']} for r in rows]

    return Response({
        'periodStart': start,
        'invoiceStatusData': distribution(Invoice.objects.all(), 'invoice_date'),
        'paymentStatusData': distribution(PaymentBatch.objects.all(), 'payment_date'),
        'advanceStatusData': distribution(Advance.objects.all(), 'payment_date'),
        # pie chart: XOF equivalent per currency; table: native amounts per currency
        'currencyDistributionData': [{'name': f"{r['currency']} - {r['name']}", 'value': dm.as_number(r['outstandingXof'])}
                                     for r in currency_rows],
        'currencyTable': [_numbers(r) for r in currency_rows],
        'dueCurrencyDistribution': [{'name': f"{r['currency']} - {r['name']}", 'value': dm.as_number(r['due'])}
                                    for r in currency_rows if r['due']],
        'monthlyInvoiceData': monthly_invoices(months, today),
        'topSuppliersData': [{'supplier': r['supplier__legal_name'], 'amount': dm.as_number(r['amount'])}
                             for r in top_suppliers],
        'metrics': {
            'outstandingAmount': dm.as_number(outstanding),
            'outstandingCount': len(items),
            'overdueAmount': dm.as_number(sum((i.remaining_xof for i in overdue), Decimal(0))),
            'unknownAgeAmount': dm.as_number(sum((i.remaining_xof for i in unknown), Decimal(0))),
            'unknownAgeCount': len(unknown),
            'draftCount': drafts['count'] or 0,
            'draftAmount': dm.as_number(drafts['amount']),
            'monthlyInvoiced': dm.as_number(invoiced),
            'monthlyPaid': dm.as_number(paid['total']),
            'monthlyPaidBatches': dm.as_number(paid['batches']),
            'monthlyPaidManual': dm.as_number(paid['manual']),
            'monthlyPaidHypersoft': dm.as_number(paid['hypersoft']),
            'advanceUtilization': dm.safe_percent(issued - remaining_advances, issued),
            'totalAdvanceIssued': dm.as_number(issued),
            'remainingAdvances': dm.as_number(remaining_advances),
            'overdueInvoicePercent': dm.safe_percent(len(overdue), len(items)),
        },
        'totalDueAmount': dm.as_number(sum((i.remaining_xof for i in not_due), Decimal(0))),
    })


@api_view(['GET'])
@permission_classes([IsAuthenticated, IsManagementViewer])
def overdue_amounts(request):
    """Overdue amounts (due date before today), in XOF and per currency."""
    items = [i for i in dm.open_invoices(_today()) if i.overdue]
    rows = _currency_rows(items)
    return Response({
        'overdueCurrencyDistribution': [{'name': f"{r['currency']} - {r['name']}", 'value': dm.as_number(r['overdue'])}
                                        for r in rows],
        'totalOverdueAmount': dm.as_number(sum((i.remaining_xof for i in items), Decimal(0))),
    })


def _overdue_row(item):
    invoice, supplier = item.invoice, item.invoice.supplier
    return {
        'id': str(invoice.id),
        'invoice_number': invoice.invoice_number,
        'supplier': {'code': supplier.code, 'legal_name': supplier.legal_name},
        'remaining_amount': dm.as_number(invoice.remaining_amount),
        'remaining_amount_xof': dm.as_number(item.remaining_xof),
        'invoice_date': invoice.invoice_date.isoformat(),
        'due_date': item.due.isoformat(),
        'currency': invoice.currency.code,
        'days_outstanding': (_today() - invoice.invoice_date).days,
        'days_overdue': item.days_overdue,
        'is_overdue': True,
        'payment_terms': supplier.payment_terms,
        'payment_terms_eom': supplier.payment_terms_eom,
    }


@api_view(['GET'])
@permission_classes([IsAuthenticated, IsManagementViewer])
def invoice_insights(request):
    """Invoices tab: aging, overdue list, supplier exposure, spend by account, amounts by status."""
    months = _months_param(request)
    today = _today()
    start = dm.period_start(months, today)
    items = dm.open_invoices(today)

    buckets = {name: {'bucket': name, 'count': 0, 'amount': Decimal(0)} for name in dm.AGING_BUCKETS}
    exposure = defaultdict(Decimal)
    overdue_by_status = defaultdict(lambda: {'count': 0, 'amount': Decimal(0)})
    overdue = []
    for item in items:
        bucket = buckets[item.bucket]
        bucket['count'] += 1
        bucket['amount'] += item.remaining_xof
        exposure[item.invoice.supplier.legal_name] += item.remaining_xof
        if item.overdue:
            overdue.append(item)
            overdue_by_status[item.invoice.status]['count'] += 1
            overdue_by_status[item.invoice.status]['amount'] += item.remaining_xof
    overdue.sort(key=lambda i: -i.remaining_xof)
    overdue_rows = [_overdue_row(i) for i in overdue]

    gl_rows = (InvoiceLine.objects.filter(invoice__invoice_date__gte=start)
               .exclude(invoice__status=dm.DRAFT_STATUS)
               .values('gl_account__code', 'gl_account__name')
               .annotate(amount=Sum(dm.xof_expression('amount_ht', 'invoice__fx_rate')))
               .order_by('-amount')[:10])

    by_status = (Invoice.objects.values('status')
                 .annotate(count=Count('id'), amount=Sum(dm.xof_expression('remaining_amount', 'fx_rate'))))
    status_rows = sorted(({'status': r['status'], 'status_display': STATUS_FR.get(r['status'], r['status']),
                           'count': r['count'], 'amount': dm.as_number(r['amount'])} for r in by_status),
                         key=lambda r: -r['amount'])
    due_rows = [{'status': r['status'], 'status_display': r['status_display'],
                 'count': overdue_by_status[r['status']]['count'],
                 'amount': dm.as_number(overdue_by_status[r['status']]['amount'])} for r in status_rows]

    return Response({
        'periodStart': start,
        'agingBuckets': [{**b, 'amount': dm.as_number(b['amount'])} for b in buckets.values()],
        'monthlyTrends': monthly_invoices(months, today),
        'topOutstandingInvoices': overdue_rows[:5],
        'allOutstandingInvoices': overdue_rows,
        'supplierExposure': [{'supplier': name, 'amount': dm.as_number(amount)}
                             for name, amount in sorted(exposure.items(), key=lambda kv: -kv[1])[:5]],
        'glDistribution': [{'gl_account': f"{r['gl_account__code']} {r['gl_account__name'] or ''}".strip(),
                            'amount': dm.as_number(r['amount'])} for r in gl_rows],
        'invoiceStatusData': status_rows,
        'dueInvoiceStatusData': due_rows,
        'metrics': {
            'averageDaysOverdue': round(sum(i.days_overdue for i in overdue) / len(overdue)) if overdue else 0,
            'percentOverdue': dm.safe_percent(len(overdue), len(items)),
        },
    })


@api_view(['GET'])
@permission_classes([IsAuthenticated, IsManagementViewer])
def supplier_insights(request):
    """Suppliers: exposure in XOF, credit limits (when any), average delay."""
    today = _today()
    items = dm.open_invoices(today)
    per_supplier = {}
    for item in items:
        supplier = item.invoice.supplier
        row = per_supplier.setdefault(supplier.code, {
            'id': supplier.code, 'legal_name': supplier.legal_name, 'amount': Decimal(0),
            'credit_limit': supplier.credit_limit or Decimal(0), 'days': 0, 'overdue_count': 0})
        row['amount'] += item.remaining_xof
        if item.overdue:
            row['days'] += item.days_overdue
            row['overdue_count'] += 1

    active = Supplier.objects.filter(is_active=True)
    total_limit = active.aggregate(total=Sum('credit_limit'))['total'] or Decimal(0)
    has_limits = active.filter(credit_limit__gt=0).exists()
    total_outstanding = sum((r['amount'] for r in per_supplier.values()), Decimal(0))

    def percent(row):
        return dm.safe_percent(row['amount'], row['credit_limit']) if row['credit_limit'] else None

    exceeding = sorted(({'id': r['id'], 'legal_name': r['legal_name'], 'credit_limit': dm.as_number(r['credit_limit']),
                         'current_exposure': dm.as_number(r['amount']), 'percentage_used': percent(r)}
                        for r in per_supplier.values() if r['credit_limit'] and r['amount'] > r['credit_limit']),
                       key=lambda r: -r['percentage_used'])
    top = sorted(per_supplier.values(), key=lambda r: -r['amount'])[:5]
    delays = sorted((r for r in per_supplier.values() if r['overdue_count']),
                    key=lambda r: -(r['days'] / r['overdue_count']))[:5]
    return Response({
        'hasCreditLimits': has_limits,
        'topSuppliersByExposure': [{'id': r['id'], 'legal_name': r['legal_name'], 'amount': dm.as_number(r['amount']),
                                    'credit_limit': dm.as_number(r['credit_limit']), 'percentage_used': percent(r)}
                                   for r in top],
        'suppliersExceedingCreditLimit': exceeding,
        'suppliersWithHighDelay': [{'id': r['id'], 'legal_name': r['legal_name'],
                                    'avg_days_overdue': round(r['days'] / r['overdue_count'], 1)} for r in delays],
        'metrics': {
            'totalActiveSuppliers': active.count(),
            'totalOutstandingAmount': dm.as_number(total_outstanding),
            'creditLimitUsagePercentage': dm.safe_percent(total_outstanding, total_limit) if has_limits else None,
        },
    })
