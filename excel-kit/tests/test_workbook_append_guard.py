"""Append must not shrink an Official table, and guest "=" text must stay text.

Official's header row is 4 (schema.SOT_DATA_SHEETS). The plan's A1:C6 gap
(blank row 4 under a row-1 header) is the same shape as A4:C9 with blank row 7.
Temp workbooks only. Never opens the live SoT file.
"""

from __future__ import annotations

import sys
import zipfile
from pathlib import Path

from openpyxl import Workbook, load_workbook
from openpyxl.worksheet.table import Table
from openpyxl.worksheet.worksheet import Worksheet

KIT = Path(__file__).resolve().parents[1]
if str(KIT) not in sys.path:
    sys.path.insert(0, str(KIT))

from sot.workbook import append_mapped_row, write_cell  # noqa: E402

HEADER_ROW = 4
HEADERS = ("ma", "notes", "qty")
FORMULA_TEXT = '=HYPERLINK("x","y")'


def _official_sheet() -> tuple[Workbook, Worksheet]:
    wb = Workbook()
    ws = wb.active
    ws.title = "Official"
    for col, name in enumerate(HEADERS, start=1):
        ws.cell(HEADER_ROW, col, name)
    return wb, ws


def _fill(ws: Worksheet, row: int, ma: str, notes: str, qty: int) -> None:
    ws.cell(row, 1, ma)
    ws.cell(row, 2, notes)
    ws.cell(row, 3, qty)


def _add_table(ws: Worksheet, last_row: int) -> None:
    ref = f"A{HEADER_ROW}:C{last_row}"
    ws.add_table(Table(displayName="Official", ref=ref))
    ws.auto_filter.ref = ref


def test_gap_row_append_keeps_table_end(tmp_path: Path) -> None:
    wb, ws = _official_sheet()
    _fill(ws, 5, "A01", "one", 1)
    _fill(ws, 6, "A02", "two", 1)
    _fill(ws, 8, "A04", "four", 1)
    _fill(ws, 9, "A05", "five", 1)
    _add_table(ws, 9)

    dest, _written = append_mapped_row(ws, {"ma": "A03", "notes": "gap"})

    assert dest == 7
    assert ws.cell(7, 1).value == "A03"
    assert ws.cell(7, 2).value == "gap"
    assert ws.cell(8, 1).value == "A04"
    assert ws.cell(9, 1).value == "A05"
    assert ws.tables["Official"].ref == "A4:C9"
    assert ws.auto_filter.ref == "A4:C9"

    path = tmp_path / "gap.xlsx"
    wb.save(path)
    loaded = load_workbook(path)
    assert loaded["Official"].tables["Official"].ref == "A4:C9"
    loaded.close()
    wb.close()


def test_dense_append_grows_table() -> None:
    wb, ws = _official_sheet()
    _fill(ws, 5, "A01", "one", 1)
    _fill(ws, 6, "A02", "two", 1)
    _add_table(ws, 6)

    dest, _written = append_mapped_row(ws, {"ma": "A03", "notes": "three"})

    assert dest == 7
    assert ws.cell(7, 1).value == "A03"
    assert ws.tables["Official"].ref == "A4:C7"
    assert ws.auto_filter.ref == "A4:C7"
    wb.close()


def test_equals_string_round_trips_as_text(tmp_path: Path) -> None:
    wb = Workbook()
    ws = wb.active
    ws.title = "Scratch"
    write_cell(ws, 1, 1, "notes", FORMULA_TEXT)
    write_cell(ws, 2, 1, "notes", "plain")
    write_cell(ws, 3, 1, "qty", 25)
    write_cell(ws, 4, 1, "photo_link", FORMULA_TEXT)
    write_cell(ws, 5, 1, "photo_link", "https://example.com/a.jpg")

    path = tmp_path / "text.xlsx"
    wb.save(path)
    wb.close()

    loaded = load_workbook(path)
    ws = loaded.active
    formula = ws.cell(1, 1)
    assert formula.value == FORMULA_TEXT
    assert formula.data_type == "s"
    plain = ws.cell(2, 1)
    assert plain.value == "plain"
    assert plain.data_type == "s"
    number = ws.cell(3, 1)
    assert number.value == 25
    assert number.data_type == "n"
    photo_formula = ws.cell(4, 1)
    assert photo_formula.value == FORMULA_TEXT
    assert photo_formula.data_type == "s"
    photo_url = ws.cell(5, 1)
    assert photo_url.value == "https://example.com/a.jpg"
    assert photo_url.hyperlink is not None
    assert photo_url.hyperlink.target == "https://example.com/a.jpg"
    loaded.close()

    with zipfile.ZipFile(path) as zf:
        xml = zf.read("xl/worksheets/sheet1.xml").decode("utf-8")
    assert "<f" not in xml
