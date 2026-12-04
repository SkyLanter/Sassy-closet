import json
from pathlib import Path

import pytest

import export_daily_inputs as x


def _write_live(tmp_path: Path) -> Path:
    live = tmp_path / "live.json"
    live.write_text(
        json.dumps({"products": [{"ma": "A01", "priceUsd": 30, "status": "available"}]}),
        encoding="utf-8",
    )
    return live


@pytest.mark.parametrize(
    "payload",
    [
        pytest.param({}, id="empty-object"),
        pytest.param({"heldIncomplete": []}, id="empty-held-list"),
        pytest.param({"heldIncomplete": ["bad!"]}, id="invalid-ma"),
        pytest.param({"heldIncomplete": ["Z90"]}, id="missing-never-list"),
        pytest.param({"heldIncomplete": ["Z90"], "neverList": ["Z90"]}, id="overlap"),
    ],
)
def test_invalid_held_file_exits_2_without_writing_snapshot(tmp_path, capsys, payload):
    live = _write_live(tmp_path)
    held = tmp_path / "held.json"
    held.write_text(json.dumps(payload), encoding="utf-8")
    out = tmp_path / "daily-inputs"

    rc = x.main([
        "--live", str(live),
        "--held", str(held),
        "--date", "2026-01-02",
        "--out-dir", str(out),
    ])

    assert rc == 2
    assert not (out / "snapshot.json").exists()
    assert not out.exists()
    assert "export_daily_inputs:" in capsys.readouterr().err


def test_valid_held_file_with_both_lists_marks_both_held_and_exits_0(tmp_path):
    live = _write_live(tmp_path)
    held = tmp_path / "held.json"
    held.write_text(
        json.dumps({"heldIncomplete": ["S14", "k03"], "neverList": ["N01", "n002"]}),
        encoding="utf-8",
    )
    out = tmp_path / "daily-inputs"

    rc = x.main([
        "--live", str(live),
        "--held", str(held),
        "--date", "2026-01-02",
        "--out-dir", str(out),
    ])

    assert rc == 0
    snap_path = out / "snapshot.json"
    assert snap_path.exists()
    snap = json.loads(snap_path.read_text(encoding="utf-8"))
    by_ma = {item["ma"]: item for item in snap["items"]}
    for ma in ("S14", "K03", "N01", "N02"):
        assert by_ma[ma]["held"] is True
    assert by_ma["A01"]["held"] is False
    assert snap["counts"]["held"] == 4
