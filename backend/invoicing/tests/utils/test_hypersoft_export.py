import os
import tempfile
from datetime import date
from decimal import Decimal

from django.test import SimpleTestCase

from invoicing.utils.accounting import DoubleEntryTransaction
from invoicing.utils import hypersoft_export as hx


class FormattingTests(SimpleTestCase):

    def test_amounts_use_comma_and_drop_useless_decimals(self):
        self.assertEqual(hx.format_amount(Decimal('1234567.00')), '1234567')
        self.assertEqual(hx.format_amount(Decimal('12.50')), '12,5')
        self.assertEqual(hx.format_amount(Decimal('-186669')), '-186669')
        self.assertEqual(hx.format_amount(None), '')

    def test_dates_are_french(self):
        self.assertEqual(hx.format_date(date(2025, 1, 22)), '22/01/2025')
        self.assertEqual(hx.format_date('2025-03-13'), '13/03/2025')
        self.assertEqual(hx.format_date(None), '')

    def test_text_is_single_line_and_cp1252_safe(self):
        self.assertEqual(hx.clean_text("EMACO FAC N°112537\tPOLY\r\nCIRENE"), "EMACO FAC N°112537 POLY CIRENE")
        self.assertEqual(hx.clean_text("x" * 100, 80), "x" * 80)
        self.assertEqual(hx.clean_text("Prix 5 €"), "Prix 5 €")  # € exists in cp1252
        self.assertEqual(hx.clean_text("Ω"), "?")  # unrepresentable characters are replaced


class RowsAndFileTests(SimpleTestCase):

    def _invoice_piece(self):
        tx = DoubleEntryTransaction(date(2025, 1, 22), "EMACO FAC N°112537", "112537", 'invoice')
        tx.add_line('605600', debit=Decimal('158194'), description="EMACO FAC N°112537 POLYCIRENE")
        tx.add_line('445200', debit=Decimal('28475'), description="TVA EMACO FAC N°112537")
        tx.add_line('4011000001', credit=Decimal('186669'))
        return tx

    def test_rows_are_balanced_and_signed(self):
        rows = hx.transaction_rows(self._invoice_piece(), 'ACH', '112537', {'445200': 'TVA recupérable sur achat'})
        self.assertEqual(len(rows), 3)
        self.assertEqual([r['COMPTE'] for r in rows], ['605600', '445200', '4011000001'])
        self.assertEqual(rows[0]['DEBIT'], '158194')
        self.assertEqual(rows[0]['CREDIT'], '0')
        self.assertEqual(rows[2]['MONTANT'], '-186669')
        self.assertEqual(rows[1]['INTITULE'], 'TVA recupérable sur achat')
        self.assertEqual(rows[2]['LIBELLE'], "EMACO FAC N°112537")  # falls back to the piece description
        self.assertEqual({r['JOURNAL'] for r in rows}, {'ACH'})
        self.assertEqual({r['DATE'] for r in rows}, {'22/01/2025'})
        self.assertEqual({r['DEVISE'] for r in rows}, {'XOF'})
        self.assertEqual(sum(Decimal(r['MONTANT']) for r in rows), Decimal('0'))

    def test_foreign_currency_columns(self):
        tx = DoubleEntryTransaction(date(2025, 2, 1), "KNAUF FAC 77", "77", 'invoice')
        tx.add_line('605700', debit=Decimal('655957'), currency='EUR', amount_currency=Decimal('1000'), exchange_rate=Decimal('655.957'))
        tx.add_line('4011010049', credit=Decimal('655957'), currency='EUR', amount_currency=Decimal('1000'), exchange_rate=Decimal('655.957'))
        rows = hx.transaction_rows(tx, 'ACH', '77')
        self.assertEqual((rows[0]['DEVISE'], rows[0]['TAUX'], rows[0]['MONTANT_DEVISE']), ('EUR', '655,957', '1000'))
        # debit/credit stay in XOF, the euro amount only appears in MONTANT_DEVISE
        self.assertEqual((rows[0]['DEBIT'], rows[1]['CREDIT']), ('655957', '655957'))
        self.assertEqual(sum(Decimal(r['MONTANT']) for r in rows), Decimal('0'))

    def test_base_amount_conversion(self):
        from invoicing.utils.accounting import _base

        class Cur:
            def __init__(self, code):
                self.code = code

        self.assertEqual(_base(Cur('XOF'), Decimal('1000'), Decimal('1')), Decimal('1000'))
        self.assertEqual(_base(Cur('EUR'), Decimal('1000'), Decimal('655.957')), Decimal('655957.00'))
        self.assertEqual(_base(Cur('EUR'), Decimal('2500'), Decimal('655.957')), Decimal('1639892.50'))
        self.assertEqual(_base(None, Decimal('10'), None), Decimal('10'))

    def test_file_is_tab_separated_cp1252_crlf_with_header(self):
        rows = hx.transaction_rows(self._invoice_piece(), 'ACH', '112537')
        with tempfile.TemporaryDirectory() as tmp:
            path = hx.write_entries_file(rows, 'ACH_112537', export_dir=tmp)
            self.assertTrue(os.path.basename(path).startswith('ACH_112537_'))
            self.assertTrue(path.endswith('.txt'))
            raw = open(path, 'rb').read()
        lines = raw.split(b'\r\n')
        self.assertEqual(lines[0].decode('cp1252'), '\t'.join(hx.COLUMNS))
        self.assertEqual(len(lines), 5)  # header + 3 rows + trailing empty
        first = lines[1].decode('cp1252').split('\t')
        self.assertEqual(first[:4], ['ACH', '22/01/2025', '112537', '605600'])
        self.assertIn('N\xb0112537'.encode('cp1252'), raw)  # degree sign encoded as a single cp1252 byte
        self.assertNotIn(b'\xef\xbb\xbf', raw)  # no UTF-8 BOM
