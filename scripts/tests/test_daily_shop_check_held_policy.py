import json

import daily_shop_check as d


def write_snap(tmp_path, items, name="snap.json"):
    p = tmp_path / name
    p.write_text(
        json.dumps({"schema": "daily-inputs/v1", "date": "2026-01-02", "items": items, "counts": {}}),
        encoding="utf-8",
    )
    return p


def run(tmp_path, snap, *extra):
    out = tmp_path / "out.json"
    rc = d.main(["--reduced", "--snapshot", str(snap), "--out-json", str(out), *extra])
    return rc, json.loads(out.read_text(encoding="utf-8"))


def section(rep, name):
    return next(s for s in rep["sections"] if s["name"] == name)


def test_snapshot_held_ma_live_fails_even_when_item_says_not_held(tmp_path):
    snap = write_snap(tmp_path, [
        {"ma": "S06", "live": True, "hold": False, "sellUsd": 25, "held": False},
        {"ma": "S14", "live": True, "hold": False, "sellUsd": 35, "held": False},
    ])
    rc, rep = run(tmp_path, snap)
    assert rc == 2
    sec = section(rep, "snapshot_rules")
    assert sec["status"] == "FAIL"
    assert any("S14" in f for f in sec["fail"])


def test_snapshot_padded_held_ma_without_held_key_fails(tmp_path):
    snap = write_snap(tmp_path, [
        {"ma": "S06", "live": True, "hold": False, "sellUsd": 25},
        {"ma": "s014", "live": True, "hold": False, "sellUsd": 35},
    ])
    rc, rep = run(tmp_path, snap)
    assert rc == 2
    sec = section(rep, "snapshot_rules")
    assert sec["status"] == "FAIL"
    assert any("S14" in f for f in sec["fail"])


def test_held_policy_override_replaces_default_list(tmp_path):
    held = tmp_path / "held.json"
    held.write_text(json.dumps({"heldIncomplete": ["Z01"], "neverList": []}), encoding="utf-8")
    snap = write_snap(tmp_path, [
        {"ma": "S06", "live": True, "hold": False, "sellUsd": 25},
        {"ma": "S14", "live": True, "hold": False, "sellUsd": 35},
        {"ma": "Z01", "live": True, "hold": False, "sellUsd": 30},
    ])
    rc, rep = run(tmp_path, snap, "--held-policy", str(held))
    assert rc == 2
    sec = section(rep, "snapshot_rules")
    assert sec["status"] == "FAIL"
    fails = " ".join(sec["fail"])
    assert "Z01" in fails
    assert "S14" not in fails


def test_snapshot_without_held_ma_still_passes(tmp_path):
    snap = write_snap(tmp_path, [
        {"ma": "S06", "live": True, "hold": False, "sellUsd": 25},
        {"ma": "Z01", "live": True, "hold": False, "sellUsd": 30},
    ])
    rc, rep = run(tmp_path, snap)
    assert rc == 0
    assert section(rep, "snapshot_rules")["status"] == "PASS"
