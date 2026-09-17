"""
Read-only reader for Hypersoft-Comptabilité data files (Hyper File 5.5 format).

Jet Contractors' accounting system (Hypersoft, a WinDev 5.5 application) stores each
company-year in a folder of ``*.FIC`` files. These files are NOT HFSQL Classic files:
they use the older Hyper File 5.5 layout (signature ``*101!``) which no current PC SOFT
driver, OLE DB provider or HFSQL server can open, and Hypersoft ships no analysis
(``.wdd``) describing them. This module reads the files directly.

File layout (verified on the CRJETC-25 folder against Hypersoft's own ledger exports,
6 029 of 6 044 ledger lines matched on journal/piece/account/debit/credit):

* header: ``*101!  NNNN`` where ``NNNN`` is the fixed record size, followed by one
  record-sized block filled with ``-``; records start right after it;
* byte 0 of a record is ``0x20`` (space) for an active record and ``0x2A`` (``*``) for a
  deleted one;
* text items are NUL-terminated, cp1252 encoded, at fixed offsets;
* dates are 16-bit little-endian day counts from 2000-01-01, ``0x8000`` meaning null;
* amounts are 64-bit little-endian IEEE doubles (XOF, no decimals in practice);
* links between files are 1-based record numbers (e.g. MV → CG for the account).

Field names are our own, chosen from the meaning observed in the data; Hypersoft's
internal item names are unknown.

Nothing here writes to the Hypersoft folder. Open Hypersoft files with sharing enabled
so the reader can run while Hypersoft is in use.
"""

from __future__ import annotations

import csv
import logging
import math
import os
import struct
from dataclasses import asdict, dataclass, field, fields
from datetime import date, timedelta
from decimal import Decimal, InvalidOperation
from typing import Dict, Iterable, Iterator, List, Optional

logger = logging.getLogger(__name__)

HF55_SIGNATURE = b"*101!"
DATE_EPOCH = date(2000, 1, 1)
NULL_DATE = 0x8000
ACTIVE_FLAG = 0x20
DELETED_FLAG = 0x2A
HEADER_LINE_NO = 32767  # line number of the "piece header" record in MV
TEXT_ENCODING = "cp1252"


# --------------------------------------------------------------------------- layouts
#
# Hypersoft record layouts are not identical across versions: a later version
# widened the GL account code field from 12 to 15 bytes, which shifts every field
# stored after it by 3 bytes and grows the record by 3. The record size declared
# in each file header identifies the layout, so it is used as the key here.
#
# Value = number of bytes by which the fields after the code field are shifted.
# Add an entry only from an actual byte dump of a file, never by guessing: a name
# or an amount read at the wrong offset yields plausible rubbish, not an error.
KNOWN_LAYOUTS = {
    "JO":  {281: 0},
    "CG":  {491: 0, 494: 3},   # 494 = Jet Contractors' live folders (2025, 2026)
    "CEN": {1673: 0},
    "TI":  {167: 0},
    "FA":  {180: 0},
    # 708 = Jet Contractors CRJETC-26 (piece field 4 bytes wider), validated 16/09/2026:
    # 100 % of 1 068 pieces balanced, 100 % of 4 367 lines on a known account
    "MV":  {704: 0, 708: 4},
}

# Tables whose layout must be known: the chart of accounts and the third parties
# feed the import into the application, where wrong offsets would load rubbish.
REQUIRED_LAYOUTS = ("CG", "TI")


def layout_shift(table, record_size):
    """
    Byte shift to apply to the fields of ``table`` for this record size.

    Returns None when the layout is unknown, so the caller can refuse to decode
    instead of returning values read at the wrong offsets.
    """
    return KNOWN_LAYOUTS.get(table, {}).get(record_size)


def _shift_or_fail(table, record_size):
    shift = layout_shift(table, record_size)
    if shift is None:
        known = ", ".join(str(size) for size in sorted(KNOWN_LAYOUTS.get(table, {})))
        raise HF55Error(
            f"{table}.FIC : taille d'enregistrement {record_size} inconnue de ce lecteur "
            f"(connues : {known}). Cette version d'Hypersoft range les champs ailleurs ; "
            "fournir un releve d'octets du fichier pour ajouter la disposition."
        )
    return shift


class HF55Error(Exception):
    """Raised when a file is not a readable Hyper File 5.5 data file."""


# --------------------------------------------------------------------------- primitives

def decode_text(raw: bytes) -> str:
    """Decode a NUL-terminated cp1252 text item and strip padding."""
    return raw.split(b"\x00", 1)[0].decode(TEXT_ENCODING, "replace").strip()


def decode_u16(raw: bytes, offset: int) -> int:
    return struct.unpack_from("<H", raw, offset)[0]


def decode_i32(raw: bytes, offset: int) -> int:
    return struct.unpack_from("<i", raw, offset)[0]


# Amounts that could not be decoded (see decode_amount). Read with
# invalid_amount_count() after an extraction to tell a few unwritten records
# apart from a record layout that does not match this reader.
_invalid_amounts = 0

# No real accounting amount reaches this magnitude; beyond it the bytes are not
# an amount (unwritten record slot, or wrong offset).
MAX_PLAUSIBLE_AMOUNT = Decimal("1e15")


def invalid_amount_count() -> int:
    """Number of amounts rejected since the module was imported."""
    return _invalid_amounts


def decode_amount(raw: bytes, offset: int) -> Decimal:
    """
    Decode an 8-byte double as a Decimal rounded to 2 places.

    Record slots that Hypersoft allocated but never wrote hold arbitrary bytes,
    which decode to NaN, infinity or an astronomically large number. Those are not
    amounts: count them and return 0 rather than letting Decimal raise
    InvalidOperation and abort the whole extraction.
    """
    global _invalid_amounts
    value = struct.unpack_from("<d", raw, offset)[0]
    if not math.isfinite(value) or abs(value) >= MAX_PLAUSIBLE_AMOUNT:
        _invalid_amounts += 1
        return Decimal("0.00")
    try:
        return Decimal(repr(value)).quantize(Decimal("0.01"))
    except (InvalidOperation, ValueError):
        _invalid_amounts += 1
        return Decimal("0.00")


def decode_date(raw: bytes, offset: int) -> Optional[date]:
    """Decode a 16-bit day count from 2000-01-01; 0 and 0x8000 are null."""
    days = decode_u16(raw, offset)
    if days in (0, NULL_DATE):
        return None
    return DATE_EPOCH + timedelta(days=days)


class HF55File:
    """A Hyper File 5.5 data file: fixed-size records after a one-record header."""

    def __init__(self, path: str):
        self.path = path
        with open(path, "rb") as handle:
            data = handle.read()
        if not data.startswith(HF55_SIGNATURE):
            raise HF55Error(f"{path}: not a Hyper File 5.5 file (signature {data[:5]!r})")
        try:
            self.record_size = int(data[7:11])
        except ValueError as exc:
            raise HF55Error(f"{path}: unreadable record size in header") from exc
        if self.record_size <= 0:
            raise HF55Error(f"{path}: invalid record size {self.record_size}")
        body = data[self.record_size:]
        self.record_count = len(body) // self.record_size
        self._records = [
            body[i * self.record_size:(i + 1) * self.record_size]
            for i in range(self.record_count)
        ]

    def record(self, number: int) -> Optional[bytes]:
        """Return the raw record for a 1-based record number, or None."""
        if 1 <= number <= self.record_count:
            return self._records[number - 1]
        return None

    def records(self, include_deleted: bool = False) -> Iterator[tuple]:
        """Yield ``(record_number, raw)`` for each record (1-based numbers)."""
        for number, raw in enumerate(self._records, start=1):
            if raw[0] == DELETED_FLAG and not include_deleted:
                continue
            yield number, raw


# --------------------------------------------------------------------------- row types

@dataclass
class Journal:
    record_no: int
    code: str
    name: str
    kind: int
    piece_counter: int


@dataclass
class Account:
    record_no: int
    code: str
    name: str
    search_key: str
    tag: str  # e.g. 'AP', 'IM', 'AL' as used by Hypersoft


@dataclass
class Site:
    """Analytic centre / chantier (CEN file)."""
    record_no: int
    code: str
    name: str


@dataclass
class ThirdParty:
    record_no: int
    kind: str  # 'F' = fournisseur
    code: str
    name: str
    search_key: str
    phone: str


@dataclass
class SupplierAccount:
    """FA file: one row per supplier sub-account (4011xxxxxx)."""
    record_no: int
    account_code: str
    account_record_no: int
    last_date: Optional[date]


@dataclass
class Entry:
    """One line of a journal entry (MV file), header records excluded."""
    record_no: int
    journal: str
    piece: str
    entry_date: Optional[date]
    line_no: int
    account: str
    account_name: str
    site: str
    debit: Decimal
    credit: Decimal
    label: str
    # Date the line was keyed into Hypersoft (offset 324). Filtering on it reproduces
    # a ledger printed on a given day: 100 of 109 supplier balances of a 13/03/2025
    # export matched once lines captured later were excluded.
    capture_date: Optional[date] = None
    # Two more dates present on every line (offsets 293 and 698); meaning not confirmed.
    date_293: Optional[date] = None
    date_698: Optional[date] = None


# --------------------------------------------------------------------------- table readers

def _path(folder: str, name: str) -> str:
    for candidate in (name + ".FIC", name + ".fic", name.lower() + ".fic"):
        full = os.path.join(folder, candidate)
        if os.path.exists(full):
            return full
    raise HF55Error(f"{name}.FIC not found in {folder}")


def read_journals(folder: str) -> List[Journal]:
    handle = HF55File(_path(folder, "JO"))
    shift = layout_shift("JO", handle.record_size)
    if shift is None:
        logger.warning("JO.FIC: record size %d unknown, journals skipped", handle.record_size)
        return []
    out = []
    for number, raw in handle.records():
        out.append(Journal(
            record_no=number,
            code=decode_text(raw[5:17 + shift]),
            name=decode_text(raw[17 + shift:57 + shift]),
            kind=decode_u16(raw, 3),
            piece_counter=decode_u16(raw, 147 + shift),
        ))
    return out


def read_accounts(folder: str) -> List[Account]:
    handle = HF55File(_path(folder, "CG"))
    shift = _shift_or_fail("CG", handle.record_size)
    out = []
    for number, raw in handle.records():
        out.append(Account(
            record_no=number,
            code=decode_text(raw[1:13 + shift]),
            name=decode_text(raw[13 + shift:94 + shift]),
            search_key=decode_text(raw[94 + shift:175 + shift]),
            tag=decode_text(raw[175 + shift:181 + shift]),
        ))
    return out


def read_sites(folder: str) -> List[Site]:
    handle = HF55File(_path(folder, "CEN"))
    shift = layout_shift("CEN", handle.record_size)
    if shift is None:
        logger.warning("CEN.FIC: record size %d unknown, sites skipped", handle.record_size)
        return []
    out = []
    for number, raw in handle.records():
        out.append(Site(
            record_no=number,
            code=decode_text(raw[1:13 + shift]),
            name=decode_text(raw[13 + shift:114 + shift]),
        ))
    return out


def read_third_parties(folder: str) -> List[ThirdParty]:
    handle = HF55File(_path(folder, "TI"))
    _shift_or_fail("TI", handle.record_size)
    out = []
    for number, raw in handle.records():
        out.append(ThirdParty(
            record_no=number,
            kind=decode_text(raw[1:3]),
            code=decode_text(raw[3:15]),
            name=decode_text(raw[15:55]),
            search_key=decode_text(raw[55:103]),
            phone=decode_text(raw[111:132]),
        ))
    return out


def read_supplier_accounts(folder: str) -> List[SupplierAccount]:
    handle = HF55File(_path(folder, "FA"))
    shift = layout_shift("FA", handle.record_size)
    if shift is None:
        logger.warning("FA.FIC: record size %d unknown, supplier accounts skipped", handle.record_size)
        return []
    out = []
    for number, raw in handle.records():
        out.append(SupplierAccount(
            record_no=number,
            account_code=decode_text(raw[54:70 + shift]),
            account_record_no=decode_u16(raw, 1),
            last_date=decode_date(raw, 5),
        ))
    return out


# Result of the last automatic layout detection of MV.FIC (empty when the size was known).
LAST_ENTRIES_DETECTION: Dict[str, object] = {}
MIN_BALANCED_SHARE = 0.95
MIN_RESOLVED_SHARE = 0.95


def _raw_amount(raw: bytes, offset: int) -> Optional[Decimal]:
    value = struct.unpack_from("<d", raw, offset)[0]
    if not math.isfinite(value) or abs(value) >= 1e15:
        return None
    return Decimal(repr(value)).quantize(Decimal("0.01"))


def evaluate_entries_shift(handle: "HF55File", account_by_no: Dict[int, "Account"], shift: int) -> Dict[str, object]:
    """Coherence figures of MV.FIC decoded with a given field shift (see detect_entries_shift)."""
    pieces: Dict[tuple, list] = {}
    lines = resolved = unreadable = labelled = 0
    for _, raw in handle.records():
        if decode_i32(raw, 17 + shift) == HEADER_LINE_NO:
            continue
        debit, credit = _raw_amount(raw, 69 + shift), _raw_amount(raw, 77 + shift)
        if debit is None or credit is None:
            unreadable += 1
            continue
        lines += 1
        if decode_u16(raw, 21 + shift) in account_by_no:
            resolved += 1
        label = decode_text(raw[95 + shift:175 + shift])
        if len(label) >= 3 and label.isprintable():
            labelled += 1
        if raw[1] == 255:
            # opening entries ("a nouveau") are grouped by account, not by piece: they do not
            # balance piece by piece and would hide a correct layout
            continue
        totals = pieces.setdefault((raw[1], raw[5:17 + shift], raw[3:5]), [Decimal("0"), Decimal("0")])
        totals[0] += debit
        totals[1] += credit
    meaningful = [t for t in pieces.values() if t[0] >= 1 or t[1] >= 1]
    return {
        "shift": shift,
        "lines": lines,
        "pieces": len(pieces),
        "balanced": round(sum(abs(d - c) < 1 for d, c in meaningful) / len(meaningful), 4) if meaningful else 0.0,
        "non_zero": round(len(meaningful) / len(pieces), 4) if pieces else 0.0,
        "resolved": round(resolved / lines, 4) if lines else 0.0,
        "labelled": round(labelled / lines, 4) if lines else 0.0,
        "unreadable": round(unreadable / (lines + unreadable), 4) if lines + unreadable else 1.0,
    }


def _coherent(stats: Dict[str, object]) -> bool:
    return (stats["lines"] > 0 and stats["balanced"] >= MIN_BALANCED_SHARE
            and stats["resolved"] >= MIN_RESOLVED_SHARE and stats["non_zero"] >= 0.9
            and stats["labelled"] >= 0.5 and stats["unreadable"] <= 0.05)


def detect_entries_shift(handle: "HF55File", account_by_no: Dict[int, "Account"]) -> Dict[str, object]:
    """
    Find the field offset of an MV.FIC whose record size is not in KNOWN_LAYOUTS.

    Hypersoft widens a code field in newer versions, which shifts every following field by the
    same number of bytes as the record grows. A candidate shift is accepted only if the data
    decoded with it is coherent: at least 95 % of the pieces with amounts balance (opening
    entries excluded), at least 95 % of the lines point to an existing account, at most 5 % of
    the amounts are unreadable and most lines carry a readable label. Anything less is refused
    rather than guessed.
    """
    growth = handle.record_size - min(KNOWN_LAYOUTS["MV"])
    candidates = [growth] + [c for c in range(0, max(growth, 0) + 1) if c != growth]
    tried = []
    for shift in candidates:
        if 175 + shift > handle.record_size or 700 + shift > handle.record_size or 5 + shift < 5:
            continue
        stats = evaluate_entries_shift(handle, account_by_no, shift)
        tried.append(stats)
        if _coherent(stats):
            return dict(stats, record_size=handle.record_size, tried=tried)
    return {"record_size": handle.record_size, "shift": None, "tried": tried}


def read_entries(folder: str,
                 journals: Optional[List[Journal]] = None,
                 accounts: Optional[List[Account]] = None,
                 sites: Optional[List[Site]] = None) -> List[Entry]:
    """Read all active journal-entry lines, resolving journal, account and site codes."""
    journals = journals if journals is not None else read_journals(folder)
    accounts = accounts if accounts is not None else read_accounts(folder)
    sites = sites if sites is not None else read_sites(folder)
    journal_by_no = {j.record_no: j for j in journals}
    account_by_no = {a.record_no: a for a in accounts}
    site_by_no = {s.record_no: s for s in sites}

    handle = HF55File(_path(folder, "MV"))
    shift = layout_shift("MV", handle.record_size)
    if shift is None:
        detection = detect_entries_shift(handle, account_by_no)
        LAST_ENTRIES_DETECTION.clear()
        LAST_ENTRIES_DETECTION.update(detection)
        shift = detection.get("shift")
        if shift is None:
            logger.warning("MV.FIC: record size %d unknown and no offset validated (%s), entries skipped",
                           handle.record_size, detection)
            return []
        logger.info("MV.FIC: record size %d, offset +%d validated: %s", handle.record_size, shift, detection)
    out = []
    for number, raw in handle.records():
        line_no = decode_i32(raw, 17 + shift)
        if line_no == HEADER_LINE_NO:
            continue
        journal = journal_by_no.get(raw[1])
        account = account_by_no.get(decode_u16(raw, 21 + shift))
        site = site_by_no.get(raw[47 + shift])
        out.append(Entry(
            record_no=number,
            # Journal 255 is not in JO.FIC: Hypersoft uses it for the opening entries
            # ("a nouveau"), carrying each unsettled item of the previous year forward.
            journal=journal.code if journal else ("AN" if raw[1] == 255 else f"?{raw[1]}"),
            piece=decode_text(raw[5:17 + shift]),
            entry_date=decode_date(raw, 3),
            line_no=line_no,
            account=account.code if account else f"?{decode_u16(raw, 21 + shift)}",
            account_name=account.name if account else "",
            site=site.code if site else "",
            debit=decode_amount(raw, 69 + shift),
            credit=decode_amount(raw, 77 + shift),
            label=decode_text(raw[95 + shift:175 + shift]),
            capture_date=decode_date(raw, 324 + shift),
            date_293=decode_date(raw, 293 + shift),
            date_698=decode_date(raw, 698 + shift),
        ))
    return out


# --------------------------------------------------------------------------- aggregates

@dataclass
class AccountBalance:
    account: str
    name: str
    debit: Decimal = Decimal("0.00")
    credit: Decimal = Decimal("0.00")
    lines: int = 0

    @property
    def balance(self) -> Decimal:
        """Positive = debit balance, negative = credit balance (amount owed)."""
        return self.debit - self.credit


def account_balances(entries: Iterable[Entry], prefix: str = "",
                     up_to: Optional[date] = None) -> Dict[str, AccountBalance]:
    """Sum debits and credits per account, optionally filtered by code prefix and date."""
    balances: Dict[str, AccountBalance] = {}
    for entry in entries:
        if prefix and not entry.account.startswith(prefix):
            continue
        if up_to and entry.entry_date and entry.entry_date > up_to:
            continue
        bal = balances.setdefault(entry.account, AccountBalance(entry.account, entry.account_name))
        bal.debit += entry.debit
        bal.credit += entry.credit
        bal.lines += 1
    return balances


def supplier_balances(entries: Iterable[Entry], up_to: Optional[date] = None) -> Dict[str, AccountBalance]:
    """Balances of supplier accounts (SYSCOHADA class 401)."""
    return account_balances(entries, prefix="401", up_to=up_to)


# --------------------------------------------------------------------------- export

def _row(obj) -> dict:
    row = {}
    for item in fields(obj):
        value = getattr(obj, item.name)
        if isinstance(value, date):
            value = value.isoformat()
        elif isinstance(value, Decimal):
            value = f"{value:.2f}"
        row[item.name] = value
    return row


def write_csv(path: str, rows: Iterable, encoding: str = "utf-8-sig") -> int:
    """Write dataclass rows to a CSV file (Excel-friendly UTF-8 with BOM); returns row count."""
    rows = list(rows)
    count = 0
    with open(path, "w", newline="", encoding=encoding) as handle:
        writer = None
        for obj in rows:
            row = _row(obj)
            if writer is None:
                writer = csv.DictWriter(handle, fieldnames=list(row.keys()), delimiter=";")
                writer.writeheader()
            writer.writerow(row)
            count += 1
    return count


def extract_company(folder: str, out_dir: str) -> Dict[str, int]:
    """Dump every table of a Hypersoft company folder to CSV files; returns row counts."""
    os.makedirs(out_dir, exist_ok=True)
    journals = read_journals(folder)
    accounts = read_accounts(folder)
    sites = read_sites(folder)
    third_parties = read_third_parties(folder)
    supplier_accounts = read_supplier_accounts(folder)
    entries = read_entries(folder, journals, accounts, sites)
    balances = sorted(supplier_balances(entries).values(), key=lambda b: b.account)

    counts = {
        "journals": write_csv(os.path.join(out_dir, "journals.csv"), journals),
        "accounts": write_csv(os.path.join(out_dir, "accounts.csv"), accounts),
        "sites": write_csv(os.path.join(out_dir, "sites.csv"), sites),
        "third_parties": write_csv(os.path.join(out_dir, "third_parties.csv"), third_parties),
        "supplier_accounts": write_csv(os.path.join(out_dir, "supplier_accounts.csv"), supplier_accounts),
        "entries": write_csv(os.path.join(out_dir, "entries.csv"), entries),
    }
    with open(os.path.join(out_dir, "supplier_balances.csv"), "w", newline="", encoding="utf-8-sig") as handle:
        writer = csv.writer(handle, delimiter=";")
        writer.writerow(["account", "name", "debit", "credit", "balance", "lines"])
        for bal in balances:
            writer.writerow([bal.account, bal.name, f"{bal.debit:.2f}", f"{bal.credit:.2f}",
                             f"{bal.balance:.2f}", bal.lines])
    counts["supplier_balances"] = len(balances)
    return counts
