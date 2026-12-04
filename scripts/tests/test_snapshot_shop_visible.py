"""Hold pieces are shop-visible on the daily snapshot; a missing live S06 is WARN."""
import json

import daily_shop_check as d
import export_daily_inputs as x

DATE = "2026-11-29"
ALLOWED_ITEM_KEYS = {"ma", "live", "hold", "sellUsd", "held"}


def _write(path, data):
    path.write_text(json.dumps(data), encoding="utf-8")
    return path


def export_snapshot(tmp_path, products, held=(), intake=None):
    cat = _write(tmp_path / "catalog.json", {"products": products})
    held_path = _write(tmp_path / "held.json", {"heldIncomplete": list(held) or ["Z99"], "neverList": []})
    out = tmp_path / "daily-inputs"
    argv = ["--live", str(cat), "--held", str(held_path), "--date", DATE, "--out-dir", str(out)]
    if intake is not None:
        intake_path = _write(tmp_path / "intake.json", {"submissions": intake})
        argv += ["--intake", str(intake_path)]
    assert x.main(argv) == 0
    snap = json.loads((out / "snapshot.json").read_text(encoding="utf-8"))
    return snap, cat


def _item(snap, ma):
    rows = [i for i in snap["items"] if i["ma"] == ma]
    assert len(rows) == 1
    return rows[0]


S06_OK = {"ma": "S06", "status": "available", "priceUsd": 25}


def test_hold_held_ma_is_not_live_and_does_not_fail(tmp_path):
    # SP-1: shop hides a held.json mã even at status hold (shopVisibleProducts / hold_off_list).
    snap, _ = export_snapshot(tmp_path, [{"ma": "K03", "status": "hold", "priceUsd": 30}, S06_OK], held=["K03"])
    item = _item(snap, "K03")
    assert item["live"] is False and item["hold"] is False and item["held"] is True
    sec = d.judge_snapshot(snap)
    assert sec["status"] == "PASS" and sec["fail"] == [] and sec["warn"] == []


def test_hold_row_not_held_has_no_price_warn(tmp_path):
    snap, _ = export_snapshot(tmp_path, [{"ma": "K03", "status": "hold", "priceUsd": 30}, S06_OK])
    assert _item(snap, "K03") == {"ma": "K03", "live": True, "hold": True, "sellUsd": None, "held": False}
    sec = d.judge_snapshot(snap)
    assert sec["status"] == "PASS" and sec["warn"] == []


def test_available_row_without_price_still_warns(tmp_path):
    snap, _ = export_snapshot(tmp_path, [{"ma": "Z93", "status": "available"}, S06_OK])
    assert _item(snap, "Z93")["hold"] is False
    assert "live mã without $ price: Z93" in d.judge_snapshot(snap)["warn"]


def test_available_held_ma_still_fails(tmp_path):
    snap, _ = export_snapshot(tmp_path, [{"ma": "K03", "status": "available", "priceUsd": 30}, S06_OK],
                              held=["K03"])
    item = _item(snap, "K03")
    assert item["live"] is True and item["hold"] is False
    assert "held mã live: K03" in d.judge_snapshot(snap)["fail"]


def test_old_snapshot_without_hold_key_behaves_as_before():
    snap = {"schema": "daily-inputs/v1", "date": DATE, "items": [
        {"ma": "K03", "live": True, "sellUsd": None, "held": True},
        {"ma": "S06", "live": True, "sellUsd": 25, "held": False}]}
    sec = d.judge_snapshot(snap)
    assert "held mã live: K03" in sec["fail"]
    assert "live mã without $ price: K03" in sec["warn"]


def test_hold_s06_is_live_and_fails_lock(tmp_path):
    snap, _ = export_snapshot(tmp_path, [{"ma": "S06", "status": "hold", "priceUsd": 25}])
    item = _item(snap, "S06")
    assert item["live"] is True and item["hold"] is True and item["sellUsd"] is None
    assert d.S06_LOCK == 25
    sec = d.judge_snapshot(snap)
    assert sec["status"] == "FAIL"
    assert f"S06 off ${d.S06_LOCK} lock: None" in sec["fail"]


def test_hold_price_not_exported(tmp_path):
    snap, cat = export_snapshot(tmp_path, [{"ma": "K03", "status": "hold", "priceUsd": 30}], held=["K03"])
    assert "K03" not in x.load_live(cat)
    assert _item(snap, "K03")["sellUsd"] is None


def test_sold_stays_not_live(tmp_path):
    snap, _ = export_snapshot(tmp_path, [
        {"ma": "Z93", "status": "sold", "priceUsd": 30},
        {"ma": "S06", "status": "available", "priceUsd": 25},
    ])
    assert all(i["ma"] != "Z93" for i in snap["items"])


def test_available_s06_25_passes_clean(tmp_path):
    snap, _ = export_snapshot(tmp_path, [{"ma": "S06", "status": "available", "priceUsd": 25}])
    sec = d.judge_snapshot(snap)
    assert sec["status"] == "PASS" and sec["warn"] == []


def test_no_s06_row_warns(tmp_path):
    snap, _ = export_snapshot(tmp_path, [{"ma": "Z93", "status": "available", "priceUsd": 30}])
    sec = d.judge_snapshot(snap)
    assert sec["status"] == "WARN" and sec["fail"] == []
    assert any(w.startswith("no live S06 row") for w in sec["warn"])


def test_s06_not_live_warns(tmp_path):
    snap, _ = export_snapshot(
        tmp_path,
        [{"ma": "S06", "status": "sold", "priceUsd": 25}],
        intake=[{"ma": "S06"}],
    )
    assert _item(snap, "S06")["live"] is False
    sec = d.judge_snapshot(snap)
    assert sec["status"] == "WARN" and sec["fail"] == []
    assert any(w.startswith("no live S06 row") for w in sec["warn"])


def test_s06_live_30_still_fails(tmp_path):
    snap, _ = export_snapshot(tmp_path, [{"ma": "S06", "status": "available", "priceUsd": 30}])
    sec = d.judge_snapshot(snap)
    assert sec["status"] == "FAIL"
    assert not any(w.startswith("no live S06 row") for w in sec["warn"])


def test_cli_writes_hold_as_live(tmp_path):
    cat = _write(tmp_path / "catalog.json", {"products": [{"ma": "K03", "status": "hold", "priceUsd": 30}]})
    held = _write(tmp_path / "held.json", {"heldIncomplete": ["Z99"], "neverList": []})
    out = tmp_path / "daily-inputs"
    rc = x.main(["--live", str(cat), "--held", str(held), "--date", DATE,
                 "--out-dir", str(out)])
    assert rc == 0
    snap = json.loads((out / "snapshot.json").read_text(encoding="utf-8"))
    item = _item(snap, "K03")
    assert item["live"] is True and item["sellUsd"] is None
    assert item["hold"] is True
    assert set(item) == ALLOWED_ITEM_KEYS
