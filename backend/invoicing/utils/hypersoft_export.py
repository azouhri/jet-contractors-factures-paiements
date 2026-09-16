"""
Export of accounting entries to Hypersoft-Comptabilité (Jet Contractors' accounting software).

Hypersoft has no API and no automatic import folder. Its "Fichier / Importation" wizard
reads a **tab-separated text file** (one line per debit or credit), lets the accountant
map each column to a field of the target file (the journal entries file), then imports.
After importing, "Réparation des fichiers" must be run in Hypersoft to rebuild totals.

This module writes such files. Conventions (Hypersoft is a Windows 5.5-era application):

* encoding Windows-1252, CRLF line endings, tab separator, header row;
* dates as DD/MM/YYYY;
* amounts without thousands separator, comma as decimal separator, no decimals for
  whole amounts (XOF has none);
* one balanced piece per document (invoice, payment, advance); DEBIT and CREDIT columns
  plus a signed MONTANT column (credit negative) for Hypersoft's single-amount import;
* DEBIT / CREDIT / MONTANT are always in XOF (the ledger currency). For a foreign-currency
  document the DEVISE, TAUX and MONTANT_DEVISE columns carry the currency, the rate and
  the amount in that currency (DEBIT = MONTANT_DEVISE x TAUX).

Every export also creates a ``Document`` record so the file can be downloaded from the
Documents page. The previous FACTURE_HDR/LIG and REGLEMENT_HDR/LIG CSV format was
invented and could not be imported by Hypersoft; it has been removed.
"""

import logging
import os
import re
from datetime import date, datetime
from decimal import Decimal, ROUND_HALF_UP

from django.conf import settings
from django.core.files import File

from .accounting import (
    DoubleEntryTransaction, generate_advance_entry, generate_invoice_entry,
    generate_payment_entry, supplier_account, default_account,
    generate_advance_application_entry, _base, _fx,
)

logger = logging.getLogger(__name__)

ENCODING = 'cp1252'
COLUMNS = ['JOURNAL', 'DATE', 'PIECE', 'COMPTE', 'INTITULE', 'LIBELLE',
           'DEBIT', 'CREDIT', 'MONTANT', 'DEVISE', 'TAUX', 'MONTANT_DEVISE', 'REFERENCE']


# --------------------------------------------------------------------------- formatting

def format_amount(value):
    """1234567.00 -> '1234567'; 12.5 -> '12,5'; None -> ''."""
    if value is None:
        return ''
    value = Decimal(value).quantize(Decimal('0.01'), rounding=ROUND_HALF_UP)
    if value == value.to_integral_value():
        return str(int(value))
    return f"{value:.2f}".replace('.', ',').rstrip('0')


def format_rate(value):
    """Exchange rate with up to 6 decimals: 655.957 -> '655,957'; None -> ''."""
    if value is None:
        return ''
    value = Decimal(value).quantize(Decimal('0.000001'), rounding=ROUND_HALF_UP)
    text = f"{value:.6f}".rstrip('0').rstrip('.')
    return text.replace('.', ',')


def format_date(value):
    """date/datetime/ISO string -> DD/MM/YYYY."""
    if value is None or value == '':
        return ''
    if isinstance(value, str):
        value = datetime.strptime(value[:10], '%Y-%m-%d').date()
    if isinstance(value, datetime):
        value = value.date()
    return value.strftime('%d/%m/%Y')


def clean_text(value, max_length=80):
    """Single-line text safe for a tab-separated cp1252 file."""
    if value is None:
        return ''
    text = re.sub(r'[\t\r\n]+', ' ', str(value)).strip()
    text = text.encode(ENCODING, 'replace').decode(ENCODING)
    return text[:max_length]


def safe_filename_part(value):
    return re.sub(r'[^A-Za-z0-9_-]+', '-', str(value)).strip('-')[:40] or 'EXPORT'


# --------------------------------------------------------------------------- rows

def transaction_rows(transaction, journal, piece, account_names=None):
    """
    Turn one balanced DoubleEntryTransaction into export rows (dicts keyed by COLUMNS).
    ``account_names`` maps GL codes to their label (INTITULE column).
    """
    account_names = account_names or {}
    rows = []
    for line in transaction.lines:
        debit = Decimal(line['debit'] or 0)
        credit = Decimal(line['credit'] or 0)
        if debit == 0 and credit == 0:
            continue
        rows.append({
            'JOURNAL': journal,
            'DATE': format_date(transaction.date),
            'PIECE': clean_text(piece, 20),
            'COMPTE': clean_text(line['gl_account'], 20),
            'INTITULE': clean_text(account_names.get(line['gl_account'], ''), 80),
            'LIBELLE': clean_text(line['description'] or transaction.description, 80),
            'DEBIT': format_amount(debit),
            'CREDIT': format_amount(credit),
            'MONTANT': format_amount(debit - credit),
            'DEVISE': line.get('currency') or 'XOF',
            'TAUX': format_rate(line.get('exchange_rate')) if line.get('currency') else '',
            'MONTANT_DEVISE': format_amount(line.get('amount_currency')) if line.get('currency') else '',
            'REFERENCE': clean_text(transaction.reference, 40),
        })
    return rows


def write_entries_file(rows, prefix, export_dir=None):
    """Write rows to <export_dir>/<prefix>_<timestamp>.txt; returns the path."""
    export_dir = export_dir or settings.HYPERSOFT_EXPORT_DIR
    os.makedirs(export_dir, exist_ok=True)
    stamp = datetime.now().strftime('%Y%m%d%H%M%S')
    path = os.path.join(export_dir, f"{safe_filename_part(prefix)}_{stamp}.txt")
    with open(path, 'w', encoding=ENCODING, errors='replace', newline='') as handle:
        handle.write('\t'.join(COLUMNS) + '\r\n')
        for row in rows:
            handle.write('\t'.join(str(row.get(col, '')) for col in COLUMNS) + '\r\n')
    logger.info("Hypersoft export written: %s (%d lines)", path, len(rows))
    return path


# --------------------------------------------------------------------------- Django glue

# Labels used for the INTITULE column when the account only exists in settings
# (HYPERSOFT_ACCOUNTS) and not in the GLAccount table.
DEFAULT_ACCOUNT_LABELS = {
    'supplier': 'Fournisseurs',
    'vat': 'TVA récupérable sur achats',
    'bank': 'Banque',
    'cash': 'Caisse',
    'advance': 'Avances versées aux fournisseurs',
    'fx_loss': 'Pertes de change',
    'fx_gain': 'Gains de change',
}


def _account_names(codes):
    from django.conf import settings
    from ..models import GLAccount
    names = {}
    for key, code in getattr(settings, 'HYPERSOFT_ACCOUNTS', {}).items():
        if code and key in DEFAULT_ACCOUNT_LABELS:
            names[code] = DEFAULT_ACCOUNT_LABELS[key]
    for key, code in getattr(settings, 'HYPERSOFT_BANK_GL_ACCOUNTS', {}).items():
        if code:
            names.setdefault(code, f'Banque {key}')
    names.update(GLAccount.objects.filter(code__in=set(codes)).values_list('code', 'name'))
    return names


def _create_document(path, title, description, user):
    """Register the exported file in the Documents module (best effort)."""
    try:
        from documents.models import Document
    except ImportError:  # pragma: no cover
        return None
    if user is None:
        return None
    try:
        document = Document(title=title, description=description, document_type='report', uploaded_by=user)
        with open(path, 'rb') as handle:
            document.file.save(os.path.basename(path), File(handle), save=False)
        document.save()
        return document
    except Exception as exc:  # the export itself succeeded; do not fail the posting
        logger.error("Could not create Document for %s: %s", path, exc)
        return None


def _export(transactions, journal, piece, prefix, title, description, user):
    """Write the file for a list of transactions; returns (success, [path], [documents])."""
    transactions = [t for t in transactions if t is not None]
    if not transactions:
        logger.error("Hypersoft export %s: nothing to export", prefix)
        return False, [], []
    for transaction in transactions:
        if not transaction.is_balanced:
            logger.error("Hypersoft export %s: unbalanced piece %s (D=%s C=%s)", prefix,
                         transaction.reference, transaction.total_debit, transaction.total_credit)
            return False, [], []
    codes = [line['gl_account'] for t in transactions for line in t.lines]
    names = _account_names(codes)
    rows = []
    for transaction in transactions:
        rows.extend(transaction_rows(transaction, journal, piece, names))
    path = write_entries_file(rows, prefix)
    document = _create_document(path, title, description, user)
    return True, [path], [document] if document else []


def bank_journal_for(company_bank_account):
    """Hypersoft bank journal for a company bank account (HYPERSOFT_BANK_JOURNALS), else default."""
    if company_bank_account is not None:
        mapped = settings.HYPERSOFT_BANK_JOURNALS.get(company_bank_account.code)
        if mapped:
            return mapped
    return settings.HYPERSOFT_JOURNALS['bank']


def export_invoice_liability(invoice, user=None):
    """First posting of a supplier invoice (status liability_posted or later)."""
    transaction = generate_invoice_entry(invoice)
    return _export(
        [transaction], settings.HYPERSOFT_JOURNALS['purchase'], invoice.invoice_number,
        f"ACH_{invoice.invoice_number}",
        f"Hypersoft écritures facture {invoice.invoice_number}",
        f"Comptabilisation de la facture {invoice.invoice_number} ({invoice.code_tiers})",
        user or invoice.created_by,
    )


def export_invoice_payment(invoice, user=None):
    """
    Second posting of an invoice settled outside a payment batch: manual payment
    records (``Invoice.mark_paid_partial`` / ``mark_paid_full``) and/or advance
    applications. One piece per payment record (debit supplier, credit cash or bank)
    and one piece per advance application (debit supplier, credit advances account).
    """
    payments = list(invoice.manual_payments.all().order_by('payment_date', 'created_at'))
    applications = list(
        invoice.payments.filter(advance__isnull=False, batch__isnull=True)
        .select_related('advance').order_by('id')
    )
    if not payments and not applications:
        logger.error("Invoice %s has no payment records to export", invoice.invoice_number)
        return False, [], []
    transactions = []
    cash_methods = ('cash',)
    for index, payment in enumerate(payments, start=1):
        is_cash = payment.payment_method in cash_methods
        transaction = DoubleEntryTransaction(
            date=payment.payment_date,
            description=f"RGLT {invoice.supplier.legal_name} FAC N°{invoice.invoice_number}"
                        + (f" {payment.reference_number}" if payment.reference_number else ''),
            reference=f"{invoice.invoice_number}-P{index}",
            transaction_type='payment',
        )
        base_amount = _base(invoice.currency, payment.amount, invoice.fx_rate)
        fx = _fx(invoice.currency, payment.amount, invoice.fx_rate)
        transaction.add_line(gl_account=supplier_account(invoice.supplier), debit=base_amount, **fx)
        transaction.add_line(gl_account=default_account('cash' if is_cash else 'bank'), credit=base_amount, **fx)
        transactions.append(transaction)
    for line in applications:
        transactions.append(generate_advance_application_entry(line.advance, invoice, line.amount_applied))
    if payments and all(p.payment_method in cash_methods for p in payments):
        journal = settings.HYPERSOFT_JOURNALS['cash']
    elif payments:
        journal = settings.HYPERSOFT_JOURNALS['bank']
    else:
        journal = settings.HYPERSOFT_JOURNALS.get('misc', 'OD')
    return _export(
        transactions, journal, invoice.invoice_number,
        f"RGLT_{invoice.invoice_number}",
        f"Hypersoft écritures règlement facture {invoice.invoice_number}",
        f"Règlement de la facture {invoice.invoice_number} ({invoice.code_tiers})",
        user or invoice.created_by,
    )


def export_payment_batch(payment_batch, user=None):
    """Bank payment of a batch (status posted), including exchange-difference pieces."""
    transactions = generate_payment_entry(payment_batch) or []
    reference = payment_batch.batch_number or f"REG-{str(payment_batch.id).split('-')[0].upper()}"
    return _export(
        transactions, bank_journal_for(payment_batch.company_bank_account), reference,
        f"RGLT_{reference}",
        f"Hypersoft écritures règlement {reference}",
        f"Règlement {reference} fournisseur {payment_batch.code_tiers}",
        user or payment_batch.created_by,
    )


def export_advance(advance, user=None):
    """Payment of a supplier advance (status posted)."""
    transaction = generate_advance_entry(advance)
    return _export(
        [transaction], settings.HYPERSOFT_JOURNALS['bank'], advance.reference,
        f"AVANCE_{advance.reference}",
        f"Hypersoft écritures avance {advance.reference}",
        f"Avance {advance.reference} fournisseur {advance.code_tiers}",
        user or advance.created_by,
    )
