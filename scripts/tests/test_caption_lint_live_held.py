"""Lane N2: caption_lint --live keeps only live rows with a real price; --held goes through load_held_policy."""
import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "scripts"))
import caption_gia_check  # noqa: E402
import caption_lint as cl  # noqa: E402
import daily_shop_check as dsc  # noqa: E402

CATALOG = {"products": [
    {"ma": "A01", "priceUsd": 25, "status": "available"},
    {"ma": "A02", "priceUsd": None, "status": "hold"},
    {"ma": "A03", "priceUsd": 30, "status": "sold"},
    {"ma": "A04", "priceUsd": True, "status": "available"},
    {"ma": "A05", "status": "available"},
]}


def _w(path, obj):
    path.write_text(json.dumps(obj), encoding="utf-8")
    return path


def _inputs(tmp_path):
    live = _w(tmp_path / "live.json", CATALOG)
    held = _w(tmp_path / "held.json", {"heldIncomplete": ["S15"], "neverList": []})
    appr = _w(tmp_path / "approved.json", {"approvedGia": {}})
    cap = tmp_path / "cap.txt"
    cap.write_text("Mã A01\nGiá $25\n", encoding="utf-8")
    return live, held, appr, cap


def test_load_live_keeps_only_live_priced_rows(tmp_path):
    assert cl.load_live(_w(tmp_path / "live.json", CATALOG)) == {"A01": 25.0}


def test_load_live_null_status_counts_available_and_blank_ma_skipped(tmp_path):
    prods = [{"ma": "A01", "priceUsd": 25, "status": None},
             {"ma": "A06", "priceUsd": 27, "status": " Available "},
             {"priceUsd": 40, "status": "available"},
             {"ma": "", "priceUsd": 41}]
    assert cl.load_live(_w(tmp_path / "live.json", {"products": prods})) == {"A01": 25.0, "A06": 27.0}


def test_caption_lint_main_passes_on_catalog(tmp_path, capsys):
    live, held, appr, cap = _inputs(tmp_path)
    assert cl.main([str(cap), "--live", str(live), "--held", str(held), "--approved", str(appr)]) == 0


def test_caption_gia_check_main_passes_on_catalog(tmp_path, capsys):
    live, held, appr, cap = _inputs(tmp_path)
    out = tmp_path / "o.json"
    rc = caption_gia_check.main([str(cap), "--live", str(live), "--held", str(held), "--approved", str(appr),
                                 "--out-json", str(out)])
    s = json.loads(out.read_text(encoding="utf-8"))
    assert rc == 0 and s["counts"] == {"PASS": 1, "WARN": 0, "FAIL": 0}


def test_daily_shop_check_captions_section_passes_on_catalog(tmp_path, capsys):
    live, _, _, cap = _inputs(tmp_path)
    costs = tmp_path / "costs.csv"
    costs.write_text("ma,intake_cny,kg\nA01,100,0.5\n", encoding="utf-8")
    out = tmp_path / "r.json"
    dsc.main(["--live", str(live), "--costs", str(costs), "--captions", str(cap),
              "--out-json", str(out), "--out-md", str(tmp_path / "r.md")])
    s = json.loads(out.read_text(encoding="utf-8"))
    [sec] = [x for x in s["sections"] if x["name"] == "captions"]
    assert sec["status"] == "PASS", sec


def test_empty_held_object_exits_2(tmp_path, capsys):
    live, _, appr, cap = _inputs(tmp_path)
    bad = _w(tmp_path / "bad-held.json", {})
    assert cl.main([str(cap), "--live", str(live), "--held", str(bad), "--approved", str(appr)]) == 2
    assert "heldIncomplete" in capsys.readouterr().err
