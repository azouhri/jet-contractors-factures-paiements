import os
import struct
import tempfile
from datetime import date
from decimal import Decimal

from django.test import SimpleTestCase

from invoicing.utils import hypersoft_hf55 as hf


def _record(size, fields):
    """Build a raw record of ``size`` bytes from ``(offset, bytes)`` pairs."""
    raw = bytearray(b"\x00" * size)
    raw[0] = hf.ACTIVE_FLAG
    for offset, data in fields:
        raw[offset:offset + len(data)] = data
    return bytes(raw)


def _write_file(path, size, records):
    header = b"*101!  " + str(size).zfill(4).encode() + b"\x00" * (size - 11)
    with open(path, "wb") as handle:
        handle.write(header)
        for rec in records:
            handle.write(rec)


class PrimitiveDecoderTests(SimpleTestCase):

    def test_text_is_nul_terminated_cp1252(self):
        self.assertEqual(hf.decode_text("Fournisseurs local\x00xx".encode("cp1252")), "Fournisseurs local")
        self.assertEqual(hf.decode_text("Opérations\x00".encode("cp1252")), "Opérations")

    def test_date_is_days_since_2000(self):
        raw = struct.pack("<H", 9133)  # 2025-01-02
        self.assertEqual(hf.decode_date(raw, 0), date(2025, 1, 2))
        self.assertIsNone(hf.decode_date(struct.pack("<H", hf.NULL_DATE), 0))
        self.assertIsNone(hf.decode_date(b"\x00\x00", 0))

    def test_amount_is_little_endian_double(self):
        raw = struct.pack("<d", 76504.0)
        self.assertEqual(hf.decode_amount(raw, 0), Decimal("76504.00"))


class FileReaderTests(SimpleTestCase):

    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.folder = self.tmp.name

    def tearDown(self):
        self.tmp.cleanup()

    def test_rejects_non_hf55_signature(self):
        path = os.path.join(self.folder, "X.FIC")
        with open(path, "wb") as handle:
            handle.write(b"PCS\x00" + b"\x00" * 100)
        with self.assertRaises(hf.HF55Error):
            hf.HF55File(path)

    def test_reads_records_and_skips_deleted(self):
        size = 32
        active = _record(size, [(1, b"A\x00")])
        deleted = bytearray(_record(size, [(1, b"B\x00")]))
        deleted[0] = hf.DELETED_FLAG
        path = os.path.join(self.folder, "T.FIC")
        _write_file(path, size, [active, bytes(deleted)])
        table = hf.HF55File(path)
        self.assertEqual(table.record_size, size)
        self.assertEqual(table.record_count, 2)
        self.assertEqual([n for n, _ in table.records()], [1])
        self.assertEqual([n for n, _ in table.records(include_deleted=True)], [1, 2])
        self.assertEqual(table.record(2)[1:2], b"B")
        self.assertIsNone(table.record(3))

    def test_entries_resolve_journal_account_site_and_skip_headers(self):
        # JO: one journal "ACH" at record 1
        _write_file(os.path.join(self.folder, "JO.FIC"), 281,
                    [_record(281, [(5, b"ACH\x00"), (17, b"Achats\x00")])])
        # CG: record 1 = 605600, record 2 = 4011000001
        _write_file(os.path.join(self.folder, "CG.FIC"), 491, [
            _record(491, [(1, b"605600\x00"), (13, b"Achats petit materiel\x00")]),
            _record(491, [(1, b"4011000001\x00"), (13, b"EMACO\x00")]),
        ])
        # CEN: record 1 = CAM
        _write_file(os.path.join(self.folder, "CEN.FIC"), 1673,
                    [_record(1673, [(1, b"CAM\x00"), (13, b"Centre maritime\x00")])])
        day = struct.pack("<H", 9153)  # 2025-01-22
        header = _record(704, [(1, b"\x01"), (3, day), (5, b"000081\x00"),
                               (17, struct.pack("<i", hf.HEADER_LINE_NO)), (95, b"@\x00")])
        line1 = _record(704, [(1, b"\x01"), (3, day), (5, b"000081\x00"),
                              (17, struct.pack("<i", 1)), (21, struct.pack("<H", 1)), (47, b"\x01"),
                              (69, struct.pack("<d", 156864.0)), (77, struct.pack("<d", 0.0)),
                              (95, "EMACO FAC N°112537\x00".encode("cp1252"))])
        line2 = _record(704, [(1, b"\x01"), (3, day), (5, b"000081\x00"),
                              (17, struct.pack("<i", 2)), (21, struct.pack("<H", 2)), (47, b"\x01"),
                              (69, struct.pack("<d", 0.0)), (77, struct.pack("<d", 156864.0)),
                              (95, "EMACO FAC N°112537\x00".encode("cp1252"))])
        _write_file(os.path.join(self.folder, "MV.FIC"), 704, [line1, header, line2])

        entries = hf.read_entries(self.folder)
        self.assertEqual(len(entries), 2)
        first = entries[0]
        self.assertEqual((first.journal, first.piece, first.entry_date, first.line_no),
                         ("ACH", "000081", date(2025, 1, 22), 1))
        self.assertEqual((first.account, first.account_name, first.site), ("605600", "Achats petit materiel", "CAM"))
        self.assertEqual((first.debit, first.credit), (Decimal("156864.00"), Decimal("0.00")))
        self.assertEqual(first.label, "EMACO FAC N°112537")

        balances = hf.supplier_balances(entries)
        self.assertEqual(list(balances), ["4011000001"])
        self.assertEqual(balances["4011000001"].balance, Decimal("-156864.00"))
