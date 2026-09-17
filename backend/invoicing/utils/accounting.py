"""
Double-entry generation for invoices, payments and advances (SYSCOHADA révisé).

The transactions built here feed two consumers:
* the "double entry" screen of the frontend (``double_entry_transactions`` view);
* the Hypersoft export files (``hypersoft_export``), which are imported into
  Jet Contractors' accounting software.

Default accounts (supplier 401100, VAT 445200, bank 521100, cash 571100, advances
409100, exchange differences 656000/756000) come from ``settings.HYPERSOFT_ACCOUNTS``
and match the client's Hypersoft chart of accounts.
"""

from decimal import Decimal, ROUND_HALF_UP

from django.conf import settings
from django.db.models import Q

from ..models import Invoice, PaymentBatch, Advance, PaymentLine


def default_account(key):
    """Return the default GL account configured for ``key`` (see HYPERSOFT_ACCOUNTS)."""
    return settings.HYPERSOFT_ACCOUNTS[key]


def supplier_account(supplier):
    """GL account of a supplier: its own default GL account, else the default 401 account."""
    if supplier is not None and getattr(supplier, 'default_gl', None):
        return supplier.default_gl.code
    return default_account('supplier')


def bank_account_for(company_bank_account):
    """
    GL account (52x) for a company bank account: the account chosen in Settings, else
    HYPERSOFT_BANK_GL_ACCOUNTS (bank account code -> GL code), else the default bank account.
    """
    if company_bank_account is not None:
        if company_bank_account.gl_account_id:
            return company_bank_account.gl_account_id
        mapped = settings.HYPERSOFT_BANK_GL_ACCOUNTS.get(company_bank_account.code)
        if mapped:
            return mapped
    return default_account('bank')


def _fx(currency, amount, rate):
    """Foreign-currency details for a line (None for the local currency XOF)."""
    if currency is None or currency.code == 'XOF':
        return {'currency': None, 'amount_currency': None, 'exchange_rate': None}
    return {'currency': currency.code, 'amount_currency': amount, 'exchange_rate': rate}


def _base(currency, amount, rate):
    """
    Amount booked in the ledger (XOF, the base currency): ``amount`` for XOF, else
    ``amount x rate``. Debit/credit of every line are in XOF; the foreign-currency amount
    and the rate travel in the DEVISE / TAUX / MONTANT_DEVISE columns of the export.
    """
    amount = Decimal(amount or 0)
    if currency is None or currency.code == 'XOF' or not rate:
        return amount
    return (amount * Decimal(rate)).quantize(Decimal('0.01'), rounding=ROUND_HALF_UP)


class DoubleEntryTransaction:
    """Represent a double entry accounting transaction (one balanced piece)."""

    def __init__(self, date, description, reference, transaction_type=None):
        self.date = date
        self.description = description
        self.reference = reference
        self.transaction_type = transaction_type
        self.lines = []

    def add_line(self, gl_account, debit=Decimal('0.00'), credit=Decimal('0.00'),
                 description=None, currency=None, amount_currency=None,
                 exchange_rate=None):
        """Add a transaction line"""
        self.lines.append({
            'gl_account': gl_account,
            'debit': debit,
            'credit': credit,
            'description': description or self.description,
            'currency': currency,
            'amount_currency': amount_currency,
            'exchange_rate': exchange_rate
        })

    @property
    def total_debit(self):
        return sum((line['debit'] for line in self.lines), Decimal('0.00'))

    @property
    def total_credit(self):
        return sum((line['credit'] for line in self.lines), Decimal('0.00'))

    @property
    def is_balanced(self):
        return abs(self.total_debit - self.total_credit) < Decimal('0.01')


def generate_invoice_entry(invoice):
    """Generate the liability posting of a supplier invoice (debit charges/VAT, credit supplier)."""

    if invoice.status not in ('liability_posted', 'paid_partial', 'paid_full', 'payment_posted'):
        return None

    transaction = DoubleEntryTransaction(
        date=invoice.invoice_date,
        description=f"{invoice.supplier.legal_name} FAC N°{invoice.invoice_number}",
        reference=invoice.invoice_number,
        transaction_type='invoice'
    )

    total_debit = Decimal('0.00')
    total_debit_base = Decimal('0.00')
    for line in invoice.lines.all():
        transaction.add_line(
            gl_account=line.gl_account.code,
            debit=_base(invoice.currency, line.amount_ht, invoice.fx_rate),
            description=f"{invoice.supplier.legal_name} FAC N°{invoice.invoice_number} {line.code_art}".strip(),
            **_fx(invoice.currency, line.amount_ht, invoice.fx_rate)
        )
        total_debit += line.amount_ht
        total_debit_base += _base(invoice.currency, line.amount_ht, invoice.fx_rate)

        vat_amount = (line.amount_ht * (line.tva / Decimal('100.00'))).quantize(Decimal('0.01'))
        if vat_amount > Decimal('0.00'):
            vat_account = line.vat_rate.gl_account.code if line.vat_rate and line.vat_rate.gl_account else default_account('vat')
            transaction.add_line(
                gl_account=vat_account,
                debit=_base(invoice.currency, vat_amount, invoice.fx_rate),
                description=f"TVA {invoice.supplier.legal_name} FAC N°{invoice.invoice_number}",
                **_fx(invoice.currency, vat_amount, invoice.fx_rate)
            )
            total_debit += vat_amount
            total_debit_base += _base(invoice.currency, vat_amount, invoice.fx_rate)

    transaction.add_line(
        gl_account=supplier_account(invoice.supplier),
        credit=total_debit_base,
        **_fx(invoice.currency, total_debit, invoice.fx_rate)
    )
    return transaction


def generate_payment_entry(payment_batch):
    """Generate the bank payment of a batch (debit supplier, credit bank) plus FX differences."""

    if payment_batch.status != 'posted':
        return None

    short_id = str(payment_batch.id).split('-')[0].upper()
    reference = payment_batch.batch_number or f"REG-{short_id}"
    invoice_numbers = ", ".join(line.invoice.invoice_number for line in payment_batch.lines.all())
    description = f"RGLT {payment_batch.supplier.legal_name} FAC N°{invoice_numbers}" if invoice_numbers else f"RGLT {payment_batch.supplier.legal_name}"

    transaction = DoubleEntryTransaction(
        date=payment_batch.payment_date,
        description=description,
        reference=reference,
        transaction_type='payment'
    )

    total_payment = payment_batch.total_amount
    transaction.add_line(
        gl_account=supplier_account(payment_batch.supplier),
        debit=_base(payment_batch.currency, total_payment, payment_batch.fx_rate),
        **_fx(payment_batch.currency, total_payment, payment_batch.fx_rate)
    )
    transaction.add_line(
        gl_account=bank_account_for(payment_batch.company_bank_account),
        credit=_base(payment_batch.currency, total_payment, payment_batch.fx_rate),
        **_fx(payment_batch.currency, total_payment, payment_batch.fx_rate)
    )

    exchange_diff_transactions = []
    for payment_line in payment_batch.lines.all():
        invoice = payment_line.invoice
        if payment_batch.currency.code == 'XOF' or abs(invoice.fx_rate - payment_batch.fx_rate) <= Decimal('0.00001'):
            continue

        # Difference between the XOF value at invoice rate and at payment rate
        amount_invoice_currency = payment_line.amount_applied
        amount_invoice_xof = amount_invoice_currency * invoice.fx_rate
        amount_payment_xof = amount_invoice_currency * payment_batch.fx_rate
        exchange_difference = (amount_payment_xof - amount_invoice_xof).quantize(Decimal('0.01'))
        if abs(exchange_difference) <= Decimal('0.01'):
            continue

        exchange_transaction = DoubleEntryTransaction(
            date=payment_batch.payment_date,
            description=f"Différence de change {reference} FAC N°{invoice.invoice_number}",
            reference=f"{reference}-FX-{invoice.invoice_number}",
            transaction_type='exchange_difference'
        )
        if exchange_difference > 0:
            # Paying more XOF than booked: exchange loss (656), supplier credited
            exchange_transaction.add_line(gl_account=default_account('fx_loss'), debit=exchange_difference)
            exchange_transaction.add_line(gl_account=supplier_account(payment_batch.supplier), credit=exchange_difference)
        else:
            # Paying less XOF than booked: exchange gain (756), supplier debited
            exchange_transaction.add_line(gl_account=supplier_account(payment_batch.supplier), debit=abs(exchange_difference))
            exchange_transaction.add_line(gl_account=default_account('fx_gain'), credit=abs(exchange_difference))
        exchange_diff_transactions.append(exchange_transaction)

    return [transaction] + exchange_diff_transactions


def generate_advance_entry(advance):
    """Generate the payment of a supplier advance (debit 4091, credit bank)."""

    if advance.status not in ('posted', 'applied', 'cleared'):
        return None

    transaction = DoubleEntryTransaction(
        date=advance.payment_date,
        description=f"AVANCE {advance.supplier.legal_name} {advance.reference}",
        reference=advance.reference,
        transaction_type='advance'
    )
    transaction.add_line(
        gl_account=default_account('advance'),
        debit=_base(advance.currency, advance.amount, advance.fx_rate),
        **_fx(advance.currency, advance.amount, advance.fx_rate)
    )
    transaction.add_line(
        gl_account=default_account('bank'),
        credit=_base(advance.currency, advance.amount, advance.fx_rate),
        **_fx(advance.currency, advance.amount, advance.fx_rate)
    )
    return transaction


def generate_advance_application_entry(advance, invoice, amount):
    """Generate the offset of an advance against an invoice (debit supplier, credit 4091)."""

    transaction = DoubleEntryTransaction(
        date=invoice.invoice_date,
        description=f"IMPUTATION AVANCE {advance.reference} FAC N°{invoice.invoice_number}",
        reference=f"ADV-{advance.reference}-INV-{invoice.invoice_number}",
        transaction_type='advance_application'
    )
    transaction.add_line(
        gl_account=supplier_account(invoice.supplier),
        debit=_base(invoice.currency, amount, invoice.fx_rate),
        **_fx(invoice.currency, amount, invoice.fx_rate)
    )
    transaction.add_line(
        gl_account=default_account('advance'),
        credit=_base(invoice.currency, amount, invoice.fx_rate),
        **_fx(invoice.currency, amount, invoice.fx_rate)
    )
    return transaction


def generate_all_double_entry_transactions(filter_criteria=None):
    """Generate all double entry transactions based on filter criteria"""
    transactions = []
    filter_criteria = filter_criteria or {}

    invoice_filter = Q(status__in=['liability_posted', 'paid_partial', 'paid_full', 'payment_posted'])
    if 'invoice_date_from' in filter_criteria:
        invoice_filter &= Q(invoice_date__gte=filter_criteria['invoice_date_from'])
    if 'invoice_date_to' in filter_criteria:
        invoice_filter &= Q(invoice_date__lte=filter_criteria['invoice_date_to'])
    if 'supplier_code' in filter_criteria:
        invoice_filter &= Q(code_tiers=filter_criteria['supplier_code'])
    for invoice in Invoice.objects.filter(invoice_filter):
        transaction = generate_invoice_entry(invoice)
        if transaction:
            transactions.append(transaction)

    payment_filter = Q(status='posted')
    if 'payment_date_from' in filter_criteria:
        payment_filter &= Q(payment_date__gte=filter_criteria['payment_date_from'])
    if 'payment_date_to' in filter_criteria:
        payment_filter &= Q(payment_date__lte=filter_criteria['payment_date_to'])
    if 'supplier_code' in filter_criteria:
        payment_filter &= Q(code_tiers=filter_criteria['supplier_code'])
    for payment in PaymentBatch.objects.filter(payment_filter):
        payment_transactions = generate_payment_entry(payment)
        if payment_transactions:
            transactions.extend(payment_transactions)

    advance_filter = Q(status__in=['posted', 'applied', 'cleared'])
    if 'payment_date_from' in filter_criteria:
        advance_filter &= Q(payment_date__gte=filter_criteria['payment_date_from'])
    if 'payment_date_to' in filter_criteria:
        advance_filter &= Q(payment_date__lte=filter_criteria['payment_date_to'])
    if 'supplier_code' in filter_criteria:
        advance_filter &= Q(code_tiers=filter_criteria['supplier_code'])
    advances = Advance.objects.filter(advance_filter)
    for advance in advances:
        transaction = generate_advance_entry(advance)
        if transaction:
            transactions.append(transaction)
    for advance in advances:
        for line in PaymentLine.objects.filter(advance=advance):
            transaction = generate_advance_application_entry(advance, line.invoice, line.amount_applied)
            if transaction:
                transactions.append(transaction)

    transactions.sort(key=lambda x: x.date)
    return transactions


def serialize_transaction(transaction):
    """Convert a transaction object to serializable dict"""
    serialized = {
        'date': transaction.date.isoformat() if hasattr(transaction.date, 'isoformat') else transaction.date,
        'description': transaction.description,
        'reference': transaction.reference,
        'transaction_type': transaction.transaction_type,
        'lines': [],
        'total_debit': float(transaction.total_debit),
        'total_credit': float(transaction.total_credit),
        'is_balanced': transaction.is_balanced,
    }
    for line in transaction.lines:
        serialized_line = {
            'gl_account': line['gl_account'],
            'debit': float(line['debit']),
            'credit': float(line['credit']),
            'description': line['description']
        }
        if line['currency']:
            serialized_line['currency'] = line['currency']
            serialized_line['amount_currency'] = float(line['amount_currency']) if line['amount_currency'] else None
            serialized_line['exchange_rate'] = float(line['exchange_rate']) if line['exchange_rate'] else None
        serialized['lines'].append(serialized_line)
    return serialized
