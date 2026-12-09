"""locate_sot must honour an explicit --workbook: the answer or an error.

The mutating CLIs (append_official_row, append_order_row, append_wishlist_row,
append_bot_activity, gf_intake_apply) all call locate_sot(args.workbook). The
default candidate list also holds the live SoT book ($SASSY_SOT, OneDrive), so a
typo'd --workbook used to be skipped and the live workbook was opened instead.

Temp workbooks only. Never opens the live SoT file.
"""

from __future__ import annotations

import sys
from pathlib import Path

import pytest
from openpyxl import Workbook

KIT = Path(__file__).resolve().parents[1]
if str(KIT) not in sys.path:
    sys.path.insert(0, str(KIT))

from sot.workbook import WorkbookError, locate_sot  # noqa: E402


@pytest.fixture
def live_book(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> Path:
    """A live-looking SoT book reachable only through the default places."""
    live = tmp_path / "live.xlsx"
    Workbook().save(live)
    monkeypatch.setenv("SASSY_SOT", str(live))
    monkeypatch.delenv("SASSY_SOT_DIR", raising=False)
    monkeypatch.chdir(tmp_path)
    return live


def test_missing_explicit_workbook_raises_instead_of_using_live_book(
    tmp_path: Path, live_book: Path
) -> None:
    missing = tmp_path / "typo.xlsx"
    with pytest.raises(WorkbookError) as err:
        locate_sot(missing)
    assert "workbook not found" in str(err.value)
    assert str(missing) in str(err.value)


def test_explicit_workbook_wins_over_the_env_default(tmp_path: Path, live_book: Path) -> None:
    mine = tmp_path / "mine.xlsx"
    Workbook().save(mine)
    assert locate_sot(mine) == mine
    assert locate_sot(mine) != live_book


def test_no_explicit_workbook_still_finds_the_env_default(live_book: Path) -> None:
    assert locate_sot() == live_book


def test_missing_explicit_workbook_with_must_exist_false_returns_that_path(
    tmp_path: Path, live_book: Path
) -> None:
    missing = tmp_path / "typo.xlsx"
    assert locate_sot(missing, must_exist=False) == missing
