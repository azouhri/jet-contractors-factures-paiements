"""
Management KPIs computed from the Hypersoft ledger copy (HypersoftEntry / HypersoftAccountBalance)
and from the application's invoices. SYSCOHADA account classes throughout; amounts in XOF.

"Current folder" = the most recent fiscal year loaded. Balances of a folder include its
opening entries ("report à nouveau"); a folder without them only holds the year's movements.
Year filter: one fiscal year = that folder. All years: balances are those of the most recent
folder (a balance already carries the previous years); flows (results, sites, purchases) are
added up across folders, or shown year by year.
Closing entries (journal "Résultat de la période") are excluded from income statement figures.
"""

from collections import defaultdict
from dataclasses import dataclass
from datetime import date, timedelta
from decimal import Decimal
from typing import Dict, Iterable, List, Optional

from django.db.models import Count, Q, Sum
from django.utils import timezone

from . import dashboard_metrics as dm
from .models import (CompanyBankAccount, Customer, GLAccount, HypersoftAccountBalance, HypersoftEntry,
                     HypersoftFolder, HypersoftSite, HypersoftSync, Invoice, InvoiceLine, PaymentBatch,
                     PaymentLine, StatusHistory, Supplier, TaxObligation)
from .utils.factures_ouvertes import IMPORT_ARTICLE_CODE

ZERO = Decimal('0')
OPENING_JOURNAL = 'AN'

# SYSCOHADA
TREASURY_PREFIXES = ('52', '53', '57')          # banks, financial institutions, cash
CUSTOMER_PREFIX = '41'
CUSTOMER_ADVANCE_PREFIX = '419'                 # clients créditeurs (avances reçues)
SUPPLIER_PREFIX = '40'
SUPPLIER_ACCOUNT_PREFIX = '401'
SUPPLIER_ADVANCE_PREFIX = '409'                 # fournisseurs débiteurs (avances versées)
LOAN_PREFIX = '16'
UNPAID_BATCH_STATUSES = ('validated', 'sent', 'processing')

# Income statement families (SYSCOHADA), sign: +1 = credit balance counted positive (income)
PNL_FAMILIES = [
    ('ca', "Chiffre d'affaires", ('70',), 1),
    ('autres_produits', "Autres produits d'exploitation", ('71', '72', '73', '75'), 1),
    ('achats', 'Achats consommés', ('60',), -1),
    ('transports', 'Transports', ('61',), -1),
    ('services_exterieurs', 'Services extérieurs', ('62', '63'), -1),
    ('impots_taxes', 'Impôts et taxes', ('64',), -1),
    ('autres_charges', 'Autres charges', ('65',), -1),
    ('personnel', 'Charges de personnel', ('66',), -1),
    ('dotations', 'Dotations aux amortissements et provisions', ('68', '69'), -1),
    ('reprises', 'Reprises et transferts de charges', ('78', '79'), 1),
    ('frais_financiers', 'Frais financiers', ('67',), -1),
    ('produits_financiers', 'Produits financiers', ('77',), 1),
    ('hao', 'Résultat hors activités ordinaires', ('81', '82', '83', '84', '85', '86', '87', '88'), 1),
    ('impot_resultat', 'Impôt sur le résultat', ('89',), -1),
]


# ----------------------------------------------------------------------------- folders

def current_folder() -> Optional[HypersoftFolder]:
    return HypersoftFolder.objects.exclude(fiscal_year=None).order_by('-fiscal_year', '-imported_at').first()


def folder_for_year(year: int) -> Optional[HypersoftFolder]:
    return HypersoftFolder.objects.filter(fiscal_year=year).order_by('-imported_at').first()


def all_folders() -> List[HypersoftFolder]:
    return list(HypersoftFolder.objects.exclude(fiscal_year=None).order_by('fiscal_year', 'imported_at'))


def previous_folder(folder: HypersoftFolder) -> Optional[HypersoftFolder]:
    if folder is None or folder.fiscal_year is None:
        return None
    return HypersoftFolder.objects.filter(fiscal_year=folder.fiscal_year - 1).order_by('-imported_at').first()


def reference_date(folder: Optional[HypersoftFolder]) -> date:
    return (folder.last_entry_date if folder and folder.last_entry_date else timezone.localdate())


def data_as_of(folder: Optional[HypersoftFolder]) -> dict:
    if folder is None:
        return {'available': False}
    return {
        'available': True, 'folder': folder.name, 'fiscalYear': folder.fiscal_year,
        'lastEntryDate': folder.last_entry_date, 'importedAt': folder.imported_at,
        'hasOpeningEntries': folder.has_opening_entries,
    }


def _prefix_q(prefixes: Iterable[str], field: str = 'account_code') -> Q:
    query = Q()
    for prefix in prefixes:
        query |= Q(**{f'{field}__startswith': prefix})
    return query


def account_names(codes: Iterable[str]) -> Dict[str, str]:
    return dict(GLAccount.objects.filter(code__in=set(codes)).values_list('code', 'name'))


def num(value) -> float:
    return dm.as_number(value)


def balances_by_account(folder, prefixes, up_to: Optional[date] = None, exclude_prefixes=()) -> Dict[str, Decimal]:
    """Balance (debit - credit) per account in a folder, opening entries included."""
    queryset = HypersoftEntry.objects.filter(folder=folder).filter(_prefix_q(prefixes))
    if exclude_prefixes:
        queryset = queryset.exclude(_prefix_q(exclude_prefixes))
    if up_to:
        queryset = queryset.filter(entry_date__lte=up_to)
    rows = queryset.values('account_code').annotate(d=Sum('debit'), c=Sum('credit'))
    return {r['account_code']: (r['d'] or ZERO) - (r['c'] or ZERO) for r in rows}


# ----------------------------------------------------------------------------- open items (FIFO)

@dataclass
class OpenItem:
    entry_date: Optional[date]
    amount: Decimal
    opening: bool


def open_items(lines: List[dict], balance: Decimal) -> List[OpenItem]:
    """
    Items making up a debit balance: the most recent debit lines, oldest ones settled first.
    `lines`: dicts with entry_date, debit, journal.
    """
    items = []
    remaining = balance
    for line in sorted(lines, key=lambda l: (l['entry_date'] or date.min), reverse=True):
        if remaining <= 0:
            break
        if line['debit'] <= 0:
            continue
        amount = min(line['debit'], remaining)
        items.append(OpenItem(line['entry_date'], amount, line['journal'] == OPENING_JOURNAL))
        remaining -= amount
    if remaining > 0:   # balance not explained by debit lines of this folder
        items.append(OpenItem(None, remaining, True))
    return items


def _lines_by_account(folder, account_codes) -> Dict[str, List[dict]]:
    lines = defaultdict(list)
    for row in (HypersoftEntry.objects.filter(folder=folder, account_code__in=list(account_codes), is_closing=False)
                .values('account_code', 'entry_date', 'debit', 'credit', 'journal')):
        lines[row['account_code']].append(row)
    return lines


# ----------------------------------------------------------------------------- A. treasury

def treasury(folder, days_change: int = 30, days_chart: int = 90) -> dict:
    if folder is None:
        return {'asOf': data_as_of(None)}
    ref = reference_date(folder)
    accounts = HypersoftEntry.objects.filter(folder=folder).filter(_prefix_q(TREASURY_PREFIXES))
    now = balances_by_account(folder, TREASURY_PREFIXES)
    before = balances_by_account(folder, TREASURY_PREFIXES, up_to=ref - timedelta(days=days_change))
    names = account_names(now)
    linked = defaultdict(list)
    for bank in CompanyBankAccount.objects.filter(gl_account__in=list(now)).select_related('currency'):
        linked[bank.gl_account_id].append({'code': bank.code, 'name': bank.name, 'currency': bank.currency_id})
    rows = []
    for code, balance in sorted(now.items()):
        if balance == 0 and before.get(code, ZERO) == 0:
            continue
        rows.append({'code': code, 'name': names.get(code, code), 'kind': 'cash' if code.startswith('57') else 'bank',
                     'balance': num(balance), 'change': num(balance - before.get(code, ZERO)),
                     'companyAccounts': linked.get(code, [])})
    total = sum(now.values(), ZERO)

    start = ref - timedelta(days=days_chart - 1)
    opening = accounts.filter(Q(entry_date__lt=start) | Q(entry_date=None)).aggregate(
        d=Sum('debit'), c=Sum('credit'))
    running = (opening['d'] or ZERO) - (opening['c'] or ZERO)
    per_day = {r['entry_date']: (r['d'] or ZERO) - (r['c'] or ZERO) for r in
               accounts.filter(entry_date__gte=start, entry_date__lte=ref).values('entry_date')
               .annotate(d=Sum('debit'), c=Sum('credit'))}
    daily = []
    for offset in range(days_chart):
        day = start + timedelta(days=offset)
        running += per_day.get(day, ZERO)
        daily.append({'date': day, 'balance': num(running)})
    return {
        'asOf': data_as_of(folder), 'referenceDate': ref,
        'accounts': rows,
        'totals': {'bank': num(sum((v for k, v in now.items() if not k.startswith('57')), ZERO)),
                   'cash': num(sum((v for k, v in now.items() if k.startswith('57')), ZERO)),
                   'total': num(total), 'change': num(total - sum(before.values(), ZERO))},
        'daily': daily,
    }


# ----------------------------------------------------------------------------- C. customers

def _customer_names(codes) -> Dict[str, str]:
    names = account_names(codes)
    names.update(dict(Customer.objects.filter(code__in=list(codes)).values_list('code', 'name')))
    return names


def customer_receivables(folder) -> dict:
    """Per customer account (41 except 419): balance and aging of its open items."""
    ref = reference_date(folder)
    balances = balances_by_account(folder, (CUSTOMER_PREFIX,), exclude_prefixes=(CUSTOMER_ADVANCE_PREFIX,))
    debtors = {code: bal for code, bal in balances.items() if bal > 0}
    creditors = {code: bal for code, bal in balances.items() if bal < 0}
    advances = balances_by_account(folder, (CUSTOMER_ADVANCE_PREFIX,))
    terms = dict(Customer.objects.filter(code__in=list(debtors)).values_list('code', 'payment_terms'))
    lines = _lines_by_account(folder, debtors)
    names = _customer_names(list(debtors) + list(creditors))
    customers, totals = [], defaultdict(Decimal)
    for code, balance in debtors.items():
        buckets = {name: ZERO for name in dm.AGING_BUCKETS}
        overdue = ZERO
        for item in open_items(lines.get(code, []), balance):
            if item.opening or item.entry_date is None:
                bucket, days = dm.AGING_UNKNOWN, 0
            else:
                due = item.entry_date + timedelta(days=terms.get(code, 30))
                days = (ref - due).days if dm.is_overdue(due, ref) else 0
                bucket = dm.aging_bucket(days, False)
            buckets[bucket] += item.amount
            totals[bucket] += item.amount
            if bucket not in (dm.AGING_NOT_DUE, dm.AGING_UNKNOWN):
                overdue += item.amount
        customers.append({'code': code, 'name': names.get(code, code), 'balance': num(balance),
                          'overdue': num(overdue), 'buckets': {k: num(v) for k, v in buckets.items()}})
    customers.sort(key=lambda c: -c['balance'])
    late = sorted((c for c in customers if c['overdue'] > 0), key=lambda c: -c['overdue'])[:10]
    return {
        'referenceDate': ref,
        'customers': customers,
        'topLate': late,
        'buckets': [{'bucket': b, 'amount': num(totals[b])} for b in dm.AGING_BUCKETS],
        'total': num(sum(debtors.values(), ZERO)),
        'creditBalances': [{'code': c, 'name': names.get(c, c), 'amount': num(-v)} for c, v in sorted(creditors.items())],
        'advancesReceived': num(-sum(advances.values(), ZERO)),
    }


def _sales_between(folders, start: date, end: date) -> Decimal:
    """Amounts invoiced to customers (debits on 41 except 419), opening and closing entries excluded."""
    return (HypersoftEntry.objects.filter(folder__in=folders, entry_date__gte=start, entry_date__lte=end,
                                          is_closing=False)
            .filter(account_code__startswith=CUSTOMER_PREFIX).exclude(account_code__startswith=CUSTOMER_ADVANCE_PREFIX)
            .exclude(journal=OPENING_JOURNAL).aggregate(s=Sum('debit'))['s'] or ZERO)


def dso(folder, receivables: Decimal, window_days: int = 90) -> dict:
    """Days of sales outstanding: receivables / sales of the last `window_days` x `window_days`."""
    folders = [f for f in (folder, previous_folder(folder)) if f]
    ref = reference_date(folder)
    sales = _sales_between(folders, ref - timedelta(days=window_days - 1), ref)
    value = round(float(receivables) / float(sales) * window_days) if sales else None
    trend = []
    if folder.fiscal_year:
        month = date(folder.fiscal_year, 1, 1)
        while month <= ref:
            end = min(dm.end_of_month(month), ref)
            balance = sum((v for v in balances_by_account(
                folder, (CUSTOMER_PREFIX,), up_to=end, exclude_prefixes=(CUSTOMER_ADVANCE_PREFIX,)).values() if v > 0),
                ZERO)
            month_sales = _sales_between(folders, end - timedelta(days=window_days - 1), end)
            trend.append({'month': dm.month_label(month),
                          'dso': round(float(balance) / float(month_sales) * window_days) if month_sales else None})
            month = dm.add_months(month, 1)
    return {'value': value, 'windowDays': window_days, 'sales': num(sales), 'trend': trend}


def customers_kpi(folder) -> dict:
    if folder is None:
        return {'asOf': data_as_of(None)}
    data = customer_receivables(folder)
    data['dso'] = dso(folder, Decimal(str(data['total'])))
    data['asOf'] = data_as_of(folder)
    return data


# ----------------------------------------------------------------------------- E. supplier advances

def supplier_advances(folder) -> dict:
    if folder is None:
        return {'asOf': data_as_of(None)}
    ref = reference_date(folder)
    balances = balances_by_account(folder, (SUPPLIER_ADVANCE_PREFIX, SUPPLIER_ACCOUNT_PREFIX))
    debit = {code: bal for code, bal in balances.items() if bal > 0}
    lines = _lines_by_account(folder, debit)
    names = account_names(debit)
    suppliers = dict(Supplier.objects.filter(default_gl__in=list(debit)).values_list('default_gl', 'legal_name'))
    rows = []
    for code, balance in debit.items():
        items = open_items(lines.get(code, []), balance)
        dated = [i.entry_date for i in items if not i.opening and i.entry_date]
        oldest = min(dated) if dated else None
        rows.append({'code': code, 'name': suppliers.get(code) or names.get(code, code),
                     'kind': 'advance' if code.startswith(SUPPLIER_ADVANCE_PREFIX) else 'debit_balance',
                     'amount': num(balance), 'oldestDate': oldest,
                     'ageDays': (ref - oldest).days if oldest else None,
                     'unknownAge': any(i.opening for i in items)})
    rows.sort(key=lambda r: -r['amount'])
    return {'asOf': data_as_of(folder), 'referenceDate': ref, 'rows': rows,
            'total': num(sum(debit.values(), ZERO))}


# ----------------------------------------------------------------------------- F. taxes

def next_deadline(today: date, day: int) -> date:
    """Next date falling on `day` of a month (clamped to the month's last day), today included."""
    this_month = today.replace(day=min(day, dm.end_of_month(today).day))
    if this_month >= today:
        return this_month
    following = dm.add_months(today.replace(day=1), 1)
    return following.replace(day=min(day, dm.end_of_month(following).day))


def taxes(folder, today: Optional[date] = None) -> dict:
    if folder is None:
        return {'asOf': data_as_of(None)}
    today = today or timezone.localdate()
    result = []
    for obligation in TaxObligation.objects.filter(is_active=True):
        balances = balances_by_account(folder, obligation.prefixes)
        rows = [b for b in balances.items() if b[1] != 0]
        if not rows:
            continue
        names = account_names(balances)
        net = sum(balances.values(), ZERO)
        result.append({
            'code': obligation.code, 'label': obligation.label, 'legalReference': obligation.legal_reference,
            'deadlineDay': obligation.deadline_day, 'nextDeadline': next_deadline(today, obligation.deadline_day),
            'net': num(net), 'position': 'a_payer' if net < 0 else 'a_recuperer',
            'accounts': [{'code': c, 'name': names.get(c, c), 'balance': num(v)} for c, v in sorted(rows)],
        })
    return {'asOf': data_as_of(folder), 'obligations': result}


# ----------------------------------------------------------------------------- D. sites

def _pnl_by_site(folders):
    rows = (HypersoftAccountBalance.objects.filter(folder__in=folders, is_closing=False)
            .filter(Q(account_code__startswith='6') | Q(account_code__startswith='7'))
            .values('site_code', 'account_code').annotate(balance=Sum('balance')))
    return rows


def _site_folders(folder, all_years: bool):
    return all_folders() if all_years else [folder]


def sites(folder, all_years: bool = False) -> dict:
    """Income, costs and margin per site; `all_years`: added up over every folder."""
    if folder is None:
        return {'asOf': data_as_of(None)}
    names = dict(HypersoftSite.objects.values_list('code', 'name'))
    totals = defaultdict(lambda: {'costs': ZERO, 'revenue': ZERO})
    for row in _pnl_by_site(_site_folders(folder, all_years)):
        site = row['site_code'] or ''
        if row['account_code'].startswith('6'):
            totals[site]['costs'] += row['balance']
        else:
            totals[site]['revenue'] -= row['balance']
    result = []
    for code, t in totals.items():
        margin = t['revenue'] - t['costs']
        result.append({'code': code, 'name': names.get(code, 'Non affecté' if not code else code),
                       'revenue': num(t['revenue']), 'costs': num(t['costs']), 'margin': num(margin),
                       # no percentage without positive income (reversals can make it negative)
                       'marginPercent': dm.safe_percent(margin, t['revenue']) if t['revenue'] > 0 else None})
    result.sort(key=lambda r: -r['costs'])
    losses = sorted((r for r in result if r['margin'] < 0), key=lambda r: r['margin'])[:10]
    return {'asOf': data_as_of(folder), 'sites': result, 'topLosses': losses}


def site_detail(folder, site_code: str, all_years: bool = False) -> dict:
    rows = [r for r in _pnl_by_site(_site_folders(folder, all_years)) if (r['site_code'] or '') == site_code]
    names = account_names(r['account_code'] for r in rows)
    accounts = [{'code': r['account_code'], 'name': names.get(r['account_code'], r['account_code']),
                 'kind': 'charge' if r['account_code'].startswith('6') else 'produit',
                 'amount': num(r['balance'] if r['account_code'].startswith('6') else -r['balance'])}
                for r in rows if r['balance']]
    accounts.sort(key=lambda r: -abs(r['amount']))
    return {'site': site_code, 'accounts': accounts}


# ----------------------------------------------------------------------------- G. results

def _family_of(code: str):
    for key, _, prefixes, sign in PNL_FAMILIES:
        if code.startswith(prefixes):
            return key, sign
    return None, 0


def monthly_pnl(folder) -> Dict[date, Dict[str, Decimal]]:
    months = defaultdict(lambda: defaultdict(Decimal))
    rows = (HypersoftAccountBalance.objects.filter(folder=folder, is_closing=False)
            .filter(_prefix_q(('6', '7', '8'))).values('month', 'account_code').annotate(balance=Sum('balance')))
    for row in rows:
        family, sign = _family_of(row['account_code'])
        if family:
            months[row['month']][family] += -row['balance'] if sign > 0 else row['balance']
    return months


def intermediate_balances(f: Dict[str, Decimal]) -> Dict[str, Decimal]:
    """SYSCOHADA intermediate balances from family amounts (charges positive, income positive)."""
    g = lambda key: f.get(key, ZERO)  # noqa: E731
    gross_margin = g('ca') - g('achats')
    value_added = (g('ca') + g('autres_produits') - g('achats') - g('transports') - g('services_exterieurs')
                   - g('impots_taxes') - g('autres_charges'))
    ebitda = value_added - g('personnel')
    operating = ebitda + g('reprises') - g('dotations')
    financial = g('produits_financiers') - g('frais_financiers')
    net = operating + financial + g('hao') - g('impot_resultat')
    return {'marge_brute': gross_margin, 'valeur_ajoutee': value_added, 'ebe': ebitda,
            'resultat_exploitation': operating, 'resultat_financier': financial, 'resultat_net': net}


def results(folder) -> dict:
    if folder is None:
        return {'asOf': data_as_of(None)}
    ref = reference_date(folder)
    current = monthly_pnl(folder)
    months = sorted(m for m in current if m <= ref)
    used = {k for m in months for k, v in current[m].items() if v}
    families = [{'key': k, 'label': label} for k, label, _, _ in PNL_FAMILIES if k in used]
    rows = []
    ytd = defaultdict(Decimal)
    for month in months:
        values = current[month]
        for k, v in values.items():
            ytd[k] += v
        rows.append({'month': dm.month_label(month), **{k: num(values.get(k)) for k in used},
                     **{k: num(v) for k, v in intermediate_balances(values).items()}})
    comparison = None
    previous = previous_folder(folder)
    if previous and months:
        last = max(months)
        prev = monthly_pnl(previous)
        prev_ytd = defaultdict(Decimal)
        for month, values in prev.items():
            if month.month <= last.month and month.year == previous.fiscal_year:
                for k, v in values.items():
                    prev_ytd[k] += v
        comparison = {'folder': previous.name, 'fiscalYear': previous.fiscal_year, 'untilMonth': last.month,
                      'current': {**{k: num(ytd[k]) for k in used}, **{k: num(v) for k, v in intermediate_balances(ytd).items()}},
                      'previous': {**{k: num(prev_ytd[k]) for k in used},
                                   **{k: num(v) for k, v in intermediate_balances(prev_ytd).items()}}}
    return {'asOf': data_as_of(folder), 'families': families, 'months': rows,
            'ytd': {**{k: num(ytd[k]) for k in used}, **{k: num(v) for k, v in intermediate_balances(ytd).items()}},
            'comparison': comparison}


def results_by_year() -> dict:
    """Income statement of every folder, one row per fiscal year (closing entries excluded)."""
    folders = all_folders()
    if not folders:
        return {'asOf': data_as_of(None)}
    years = {}
    for folder in folders:
        total = years.setdefault(folder.fiscal_year, defaultdict(Decimal))
        for values in monthly_pnl(folder).values():
            for k, v in values.items():
                total[k] += v
    used = {k for values in years.values() for k, v in values.items() if v}
    families = [{'key': k, 'label': label} for k, label, _, _ in PNL_FAMILIES if k in used]
    overall = defaultdict(Decimal)
    rows = []
    for year, values in sorted(years.items()):
        for k, v in values.items():
            overall[k] += v
        rows.append({'month': str(year), **{k: num(values.get(k)) for k in used},
                     **{k: num(v) for k, v in intermediate_balances(values).items()}})
    return {'asOf': data_as_of(folders[-1]), 'byYear': True, 'families': families, 'months': rows,
            'ytd': {**{k: num(overall[k]) for k in used},
                    **{k: num(v) for k, v in intermediate_balances(overall).items()}},
            'comparison': None}


# ----------------------------------------------------------------------------- B. forecast

def forecast(folder, today: Optional[date] = None, weeks: int = 13) -> dict:
    today = today or timezone.localdate()
    cash = Decimal(str(treasury(folder)['totals']['total'])) if folder else ZERO
    in_batches = set(PaymentLine.objects.filter(batch__status__in=UNPAID_BATCH_STATUSES)
                     .values_list('invoice_id', flat=True))
    starts = [today + timedelta(days=7 * k) for k in range(weeks)]

    def week_of(day: Optional[date]) -> int:
        if day is None or day <= today:
            return 0
        index = (day - today).days // 7
        return index if index < weeks else -1

    outflows_invoices = defaultdict(Decimal)
    for item in dm.open_invoices(today):
        if item.invoice.pk in in_batches or item.carried_over:
            continue
        index = week_of(item.due)
        if index >= 0:
            outflows_invoices[index] += item.remaining_xof
    outflows_batches = defaultdict(Decimal)
    for batch in PaymentBatch.objects.filter(status__in=UNPAID_BATCH_STATUSES):
        index = week_of(batch.payment_date)
        if index >= 0:
            outflows_batches[index] += dm.xof(batch.total_amount, batch.fx_rate)
    inflows = defaultdict(Decimal)
    unknown_receipts = ZERO
    if folder:
        receivables = customer_receivables(folder)
        terms = dict(Customer.objects.values_list('code', 'payment_terms'))
        lines = _lines_by_account(folder, [c['code'] for c in receivables['customers']])
        for customer in receivables['customers']:
            for item in open_items(lines.get(customer['code'], []), Decimal(str(customer['balance']))):
                if item.opening or item.entry_date is None:
                    unknown_receipts += item.amount
                    continue
                index = week_of(item.entry_date + timedelta(days=terms.get(customer['code'], 30)))
                if index >= 0:
                    inflows[index] += item.amount
    balance = cash
    rows = []
    for index, start in enumerate(starts):
        out_i, out_b, inc = outflows_invoices[index], outflows_batches[index], inflows[index]
        balance = balance - out_i - out_b + inc
        rows.append({'weekStart': start, 'weekEnd': start + timedelta(days=6), 'supplierInvoices': num(out_i),
                     'batches': num(out_b), 'customerReceipts': num(inc), 'balance': num(balance),
                     'negative': balance < 0})
    return {'asOf': data_as_of(folder), 'today': today, 'cash': num(cash), 'weeks': rows,
            'firstNegativeWeek': next((r['weekStart'] for r in rows if r['negative']), None),
            'unknownDateReceipts': num(unknown_receipts)}


# ----------------------------------------------------------------------------- H. suppliers

def suppliers_kpi(folder, window_days: int = 365, all_years: bool = False) -> dict:
    """Payment delay (from `folder`), main suppliers, spending by type and by item;
    `all_years`: purchases added up over every folder."""
    if folder is None:
        return {'asOf': data_as_of(None)}
    ref = reference_date(folder)
    balances = balances_by_account(folder, (SUPPLIER_ACCOUNT_PREFIX,))
    payables = -sum((v for v in balances.values() if v < 0), ZERO)
    folders = [f for f in (folder, previous_folder(folder)) if f]
    start = ref - timedelta(days=window_days - 1)
    purchases_qs = (HypersoftEntry.objects.filter(folder__in=folders, entry_date__gte=start, entry_date__lte=ref,
                                                  is_closing=False, account_code__startswith=SUPPLIER_ACCOUNT_PREFIX)
                    .exclude(journal=OPENING_JOURNAL))
    purchases = purchases_qs.aggregate(s=Sum('credit'))['s'] or ZERO
    history_days = min(window_days, (ref - min(f.first_entry_date or ref for f in folders)).days + 1)
    dpo = round(float(payables) / float(purchases) * history_days) if purchases else None

    flow_folders = all_folders() if all_years else [folder]
    year_qs = (HypersoftEntry.objects.filter(folder__in=flow_folders, is_closing=False,
                                             account_code__startswith=SUPPLIER_ACCOUNT_PREFIX)
               .exclude(journal=OPENING_JOURNAL))
    per_supplier = list(year_qs.values('account_code').annotate(amount=Sum('credit')).order_by('-amount'))
    total_year = sum((r['amount'] or ZERO for r in per_supplier), ZERO)
    top = per_supplier[:10]
    names = account_names(r['account_code'] for r in top)
    suppliers = dict(Supplier.objects.filter(default_gl__in=[r['account_code'] for r in top])
                     .values_list('default_gl', 'legal_name'))
    top10 = sum((r['amount'] or ZERO for r in top), ZERO)

    categories = (HypersoftAccountBalance.objects.filter(folder__in=flow_folders, is_closing=False)
                  .filter(_prefix_q(('60', '61', '62', '63'))).values('account_code').annotate(amount=Sum('balance')))
    by_group = defaultdict(Decimal)
    for row in categories:
        by_group[row['account_code'][:3]] += row['amount']
    group_names = account_names(by_group)

    # the take-over article only carries imported balances: it is not a real purchase item
    lines = InvoiceLine.objects.exclude(invoice__status=dm.DRAFT_STATUS).exclude(code_art=IMPORT_ARTICLE_CODE)
    if not all_years:
        lines = lines.filter(invoice__invoice_date__year=folder.fiscal_year)
    articles = (lines
                .values('article__code', 'article__name')
                .annotate(amount=Sum(dm.xof_expression('amount_ht', 'invoice__fx_rate'))).order_by('-amount')[:15])
    return {
        'asOf': data_as_of(folder), 'referenceDate': ref,
        'dpo': {'value': dpo, 'payables': num(payables), 'purchases': num(purchases), 'days': history_days},
        'topSuppliers': [{'code': r['account_code'], 'name': suppliers.get(r['account_code']) or names.get(r['account_code'], r['account_code']),
                          'amount': num(r['amount']), 'share': dm.safe_percent(r['amount'] or 0, total_year)} for r in top],
        'top10Share': dm.safe_percent(top10, total_year),
        'totalPurchases': num(total_year),
        'categories': sorted(({'code': k, 'name': group_names.get(k, k), 'amount': num(v)}
                              for k, v in by_group.items() if v), key=lambda r: -r['amount']),
        'articles': [{'code': r['article__code'], 'name': r['article__name'], 'amount': num(r['amount'])}
                     for r in articles if r['amount']],
    }


# ----------------------------------------------------------------------------- I. debts

def debts(folder) -> dict:
    if folder is None:
        return {'asOf': data_as_of(None)}
    suppliers = balances_by_account(folder, (SUPPLIER_PREFIX,), exclude_prefixes=(SUPPLIER_ADVANCE_PREFIX,))
    customers = balances_by_account(folder, (CUSTOMER_PREFIX,), exclude_prefixes=(CUSTOMER_ADVANCE_PREFIX,))
    loans = balances_by_account(folder, (LOAN_PREFIX,))
    payables = -sum((v for v in suppliers.values() if v < 0), ZERO)
    receivables = sum((v for v in customers.values() if v > 0), ZERO)
    data = {'asOf': data_as_of(folder), 'supplierDebt': num(payables), 'customerReceivables': num(receivables),
            'net': num(receivables - payables)}
    loan_total = -sum(loans.values(), ZERO)
    if any(loans.values()):
        names = account_names(loans)
        data['loans'] = {'total': num(loan_total),
                         'accounts': [{'code': c, 'name': names.get(c, c), 'amount': num(-v)}
                                      for c, v in sorted(loans.items()) if v]}
    return data


# ----------------------------------------------------------------------------- J. data quality

MISSING_NUMBER_MARKER = 'numero de facture absent'


def data_quality() -> dict:
    last_import = HypersoftSync.objects.filter(kind='import', status='done').select_related('created_by').first()
    last_analysis = HypersoftSync.objects.filter(kind='analyse', status='done').first()
    open_invoices = Invoice.objects.filter(status__in=dm.OPEN_STATUSES, remaining_amount__gt=0)

    def listing(queryset, limit=50):
        rows = queryset.select_related('supplier').order_by('-remaining_amount')[:limit]
        return [{'id': str(i.pk), 'number': i.invoice_number, 'supplier': i.supplier.legal_name,
                 'date': i.invoice_date, 'remaining': num(dm.xof(i.remaining_amount, i.fx_rate))} for i in rows]

    def total(queryset):
        return num(queryset.aggregate(s=Sum(dm.xof_expression('remaining_amount', 'fx_rate')))['s'])

    missing = open_invoices.filter(notes__icontains=MISSING_NUMBER_MARKER)
    carried = open_invoices.filter(dm.carried_over_q())
    default_terms = (Supplier.objects.filter(category='Hypersoft', payment_terms=30, payment_terms_eom=False,
                                             invoice__status__in=dm.OPEN_STATUSES,
                                             invoice__remaining_amount__gt=0)
                     .annotate(open_count=Count('invoice'),
                               owed=Sum(dm.xof_expression('invoice__remaining_amount', 'invoice__fx_rate')))
                     .order_by('-owed'))
    summary = (last_import.summary if last_import else {}) or {}
    return {
        'lastSync': {'date': last_import.finished_at, 'folder': last_import.folder,
                     'by': getattr(last_import.created_by, 'name', '') or last_import.created_by.email,
                     'accountingOnly': last_import.accounting_only} if last_import else None,
        'gap': summary.get('controle'),
        'anomalies': ((last_analysis.summary or {}).get('anomalies', []) if last_analysis else [])[:100],
        'folders': [{'name': f.name, 'fiscalYear': f.fiscal_year, 'entries': f.entry_count,
                     'lastEntryDate': f.last_entry_date, 'hasOpeningEntries': f.has_opening_entries,
                     'importedAt': f.imported_at} for f in HypersoftFolder.objects.all()],
        'missingNumbers': {'count': missing.count(), 'amount': total(missing), 'invoices': listing(missing)},
        'carriedOver': {'count': carried.count(), 'amount': total(carried), 'invoices': listing(carried)},
        'defaultTerms': {'count': default_terms.count(),
                         'suppliers': [{'code': s.code, 'name': s.legal_name, 'openInvoices': s.open_count,
                                        'owed': num(s.owed)} for s in default_terms[:50]]},
    }


# ----------------------------------------------------------------------------- K. workflow

WORKFLOW_STEPS = [('validation', 'created_at', 'validated_at'), ('approbation', 'validated_at', 'approved_at'),
                  ('paiement', 'approved_at', 'paid_at')]
STUCK_AFTER_DAYS = 7


def _days(start, end) -> Optional[float]:
    if not start or not end:
        return None
    return max(0.0, (end - start).total_seconds() / 86400)


def workflow(year: Optional[int] = None) -> dict:
    """Processing times of invoices entered in the application; `year`: invoices dated that year."""
    now = timezone.now()
    invoices = Invoice.objects.exclude(lines__code_art=IMPORT_ARTICLE_CODE)
    if year:
        invoices = invoices.filter(invoice_date__year=year)
    invoices = (invoices.distinct()
                .values('id', 'status', 'created_at', 'validated_at', 'approved_at', 'paid_partial_at', 'paid_full_at',
                        'remaining_amount', 'fx_rate'))
    durations = defaultdict(list)
    stuck = defaultdict(lambda: {'count': 0, 'amount': ZERO, 'oldestDays': 0})
    last_change = {}
    ids = []
    for inv in invoices:
        ids.append(inv['id'])
        paid = min((d for d in (inv['paid_partial_at'], inv['paid_full_at']) if d), default=None)
        stamps = {'created_at': inv['created_at'], 'validated_at': inv['validated_at'],
                  'approved_at': inv['approved_at'], 'paid_at': paid}
        for step, start, end in WORKFLOW_STEPS:
            value = _days(stamps[start], stamps[end])
            if value is not None:
                durations[step].append(value)
        total = _days(inv['created_at'], paid)
        if total is not None:
            durations['total'].append(total)
        last_change[inv['id']] = (inv, max(d for d in stamps.values() if d))
    for inv, changed in last_change.values():
        if inv['status'] in ('draft', 'validated', 'approved', 'liability_posted', 'paid_partial'):
            age = (now - changed).days
            if age >= STUCK_AFTER_DAYS:
                row = stuck[inv['status']]
                row['count'] += 1
                row['amount'] += dm.xof(inv['remaining_amount'], inv['fx_rate'])
                row['oldestDays'] = max(row['oldestDays'], age)

    from django.contrib.contenttypes.models import ContentType
    history = (StatusHistory.objects.filter(content_type=ContentType.objects.get_for_model(Invoice),
                                            object_id__in=ids)
               .select_related('changed_by').order_by('object_id', 'changed_at'))
    per_person = defaultdict(lambda: {'actions': 0, 'days': []})
    previous = {}
    for entry in history:
        started = previous.get(entry.object_id) or last_change.get(entry.object_id, ({}, None))[0].get('created_at')
        user = entry.changed_by
        name = (getattr(user, 'name', '') or user.email) if user else 'Système'
        row = per_person[name]
        row['actions'] += 1
        if started:
            row['days'].append(_days(started, entry.changed_at))
        previous[entry.object_id] = entry.changed_at

    def average(values):
        values = [v for v in values if v is not None]
        return round(sum(values) / len(values), 1) if values else None

    return {
        'invoiceCount': len(ids),
        'averageDays': {step: average(values) for step, values in durations.items()},
        'counts': {step: len(values) for step, values in durations.items()},
        'stuckAfterDays': STUCK_AFTER_DAYS,
        'stuck': [{'status': status, 'count': v['count'], 'amount': num(v['amount']), 'oldestDays': v['oldestDays']}
                  for status, v in stuck.items()],
        'people': sorted(({'name': name, 'actions': v['actions'], 'averageDays': average(v['days'])}
                          for name, v in per_person.items()), key=lambda r: -r['actions']),
    }
