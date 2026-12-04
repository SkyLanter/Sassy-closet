import copy
import json
from decimal import Decimal

import pytest

import daily_shop_check as dsc
import intake_gaps as ig

BASE = {
    "ma": "A01",
    "kind": "A",
    "size": "S M L",
    "link": "",
    "cost_cny": "",
    "cost_usd": "",
    "cost_currency": "USD",
    "sell_usd": "25",
    "photo_paths": ["A01/001.jpg"],
}


def make_row(**over):
    row = copy.deepcopy(BASE)
    row.update(over)
    return row


def write_held(tmp_path):
    p = tmp_path / "held.json"
    p.write_text(json.dumps({"heldIncomplete": ["S14"], "neverList": []}), encoding="utf-8")
    return p


# Synthetic placeholder values only — not real intake or cost data.
def write_daily_inputs(tmp_path):
    live = tmp_path / "live.json"
    live.write_text(
        json.dumps({
            "products": [
                {"ma": "A01", "priceUsd": 10, "status": "available"},
                {"ma": "A02", "priceUsd": 20, "status": "available"},
            ]
        }),
        encoding="utf-8",
    )
    costs = tmp_path / "costs.csv"
    costs.write_text("ma,intake_cny,kg\nA01,1,0.1\nA02,2,0.2\n", encoding="utf-8")
    return ["--live", str(live), "--costs", str(costs)]


def run_daily(tmp_path, args):
    out = tmp_path / "daily.json"
    rc = dsc.main(args + ["--out-json", str(out), "--out-md", str(tmp_path / "daily.md")])
    return rc, json.loads(out.read_text(encoding="utf-8"))


# ---- #1 load_intake shape guard (main only; build stays lenient) ----

@pytest.mark.parametrize("payload", [{"rows": [BASE]}, {}, {"submissions": {}}, "bad"])
def test_main_raises_value_error_on_bad_intake_shape(tmp_path, payload):
    intake = tmp_path / "intake.json"
    intake.write_text(json.dumps(payload), encoding="utf-8")
    held = write_held(tmp_path)
    out = tmp_path / "out.json"
    with pytest.raises(ValueError, match="intake must be a list or an object with submissions/items"):
        ig.main(["--intake", str(intake), "--held", str(held), "--out-json", str(out)])
    assert not out.exists()


@pytest.mark.parametrize(
    "payload,want_mas",
    [
        ({"submissions": []}, 0),
        ({"items": []}, 0),
        ([], 0),
        ([BASE], 1),
        ({"items": [BASE]}, 1),
        ({"submissions": [BASE], "catalog": {"kinds": []}}, 1),
    ],
)
def test_main_accepts_valid_and_empty_intake_shapes(tmp_path, payload, want_mas):
    intake = tmp_path / "intake.json"
    intake.write_text(json.dumps(payload), encoding="utf-8")
    held = write_held(tmp_path)
    out = tmp_path / "out.json"
    assert ig.main(["--intake", str(intake), "--held", str(held), "--out-json", str(out)]) == 0
    rep = json.loads(out.read_text(encoding="utf-8"))
    assert rep["intake_mas"] == want_mas
    assert rep["skipped_rows"] == 0


# ---- #2 load_live shape guard ----

@pytest.mark.parametrize(
    "payload",
    [
        {},
        [],
        {"items": [{"ma": "A01", "priceUsd": 25}]},
        {"products": ["not-a-dict"]},
        {"products": [None]},
    ],
)
def test_main_raises_value_error_on_bad_live_catalog_shape(tmp_path, payload):
    intake = tmp_path / "intake.json"
    intake.write_text(json.dumps({"submissions": [BASE]}), encoding="utf-8")
    live = tmp_path / "live.json"
    live.write_text(json.dumps(payload), encoding="utf-8")
    held = write_held(tmp_path)
    with pytest.raises(ValueError):
        ig.main(["--intake", str(intake), "--live-catalog", str(live), "--held", str(held)])


def test_load_live_none_and_prices_map(tmp_path):
    assert ig.load_live(None) == {}
    prices = tmp_path / "prices.json"
    prices.write_text(json.dumps({"prices": {"A01": 25}}), encoding="utf-8")
    live = ig.load_live(prices)
    assert "A01" in live and live["A01"]["price"] == Decimal("25")


# ---- #3 live grouping by status ----

def test_live_grouping_only_available_and_missing_or_null_status(tmp_path):
    intake = tmp_path / "intake.json"
    intake.write_text(
        json.dumps({
            "submissions": [
                make_row(ma="A01"),
                make_row(ma="A02"),
                make_row(ma="A03"),
                make_row(ma="A04"),
                make_row(ma="A05"),
                make_row(ma="A06"),
                make_row(ma="A07"),
            ]
        }),
        encoding="utf-8",
    )
    live = tmp_path / "live.json"
    live.write_text(
        json.dumps({
            "products": [
                {"ma": "A01", "priceUsd": 25, "status": "available"},
                {"ma": "A02", "priceUsd": 25},
                {"ma": "A03", "priceUsd": 25, "status": None},
                {"ma": "A04", "priceUsd": 25, "status": "hold"},
                {"ma": "A05", "priceUsd": 25, "status": "sold"},
                {"ma": "A06", "priceUsd": 25, "status": "hidden"},
                {"ma": "A07", "priceUsd": 25, "status": "draft"},
            ]
        }),
        encoding="utf-8",
    )
    held = write_held(tmp_path)
    out = tmp_path / "out.json"
    assert ig.main([
        "--intake", str(intake),
        "--live-catalog", str(live),
        "--held", str(held),
        "--out-json", str(out),
    ]) == 0
    rep = json.loads(out.read_text(encoding="utf-8"))
    groups = {r["ma"]: r["group"] for r in rep["rows"]}
    assert groups == {
        "A01": "live",
        "A02": "live",
        "A03": "live",
        "A04": "not live",
        "A05": "not live",
        "A06": "not live",
        "A07": "not live",
    }


# ---- #4 kg > 0 and weights CSV guard ----

def test_non_positive_kg_and_zero_weights_csv_raise_kg_gap(tmp_path):
    rows = [
        make_row(ma="A01", kg="0"),
        make_row(ma="A02", kg=-1),
        make_row(ma="A03", kg=0, weight_kg=0.4),
        make_row(ma="A04", kg="0", weight_kg="0.4"),
        make_row(ma="A05", kg=None, weight_kg="0.4"),
        make_row(ma="A06", kg="0.3"),
        make_row(ma="A07"),
        make_row(ma="A08"),
        make_row(ma="A09"),
    ]
    weights_csv = tmp_path / "weights.csv"
    weights_csv.write_text(
        "ma,weight_kg,kg_type\n"
        "A07,0,real\n"
        "A08,-0.5,real\n"
        "A09,0.25,real\n",
        encoding="utf-8",
    )
    weights = ig.load_weights([weights_csv])
    assert "A07" not in weights and "A08" not in weights
    assert weights["A09"] == (Decimal("0.25"), "real")

    rep = ig.build({"submissions": rows}, {}, set(), weights)
    gap_types = {r["ma"]: [g["type"] for g in r["gaps"]] for r in rep["rows"]}
    assert "kg" in gap_types["A01"]
    assert "kg" in gap_types["A02"]
    assert "kg" in gap_types["A03"]
    assert "kg" in gap_types["A04"]
    assert "kg" not in gap_types["A05"]
    assert "kg" not in gap_types["A06"]
    assert "kg" in gap_types["A07"]
    assert "kg" in gap_types["A08"]
    assert "kg" not in gap_types["A09"]


# ---- #5 null / blank / non-string ma skipped ----

def test_null_ma_skips_without_fake_none_row_and_markdown_note():
    rep = ig.build({"submissions": [make_row(ma="A01"), make_row(ma=None)]}, {}, set())
    assert rep["intake_mas"] == 1
    assert rep["skipped_rows"] == 1
    assert [r["ma"] for r in rep["rows"]] == ["A01"]
    assert "NONE" not in [r["ma"] for r in rep["rows"]]
    md = ig.markdown(rep)
    assert "(1 skipped_rows without a valid mã)" in md

    clean = ig.build({"submissions": [make_row(ma="A01")]}, {}, set())
    assert clean["skipped_rows"] == 0
    assert "skipped_rows" not in ig.markdown(clean)


def test_blank_and_non_string_ma_counted_in_skipped_rows():
    rep = ig.build(
        {"submissions": [make_row(ma="A01"), make_row(ma=""), make_row(ma="   "), make_row(ma=123), {}]},
        {},
        set(),
    )
    assert rep["intake_mas"] == 1
    assert rep["skipped_rows"] == 4
    assert [r["ma"] for r in rep["rows"]] == ["A01"]


# ---- daily_shop_check surfaces bad intake shape as WARN, not PASS ----

@pytest.mark.parametrize("flag", ["--gaps-intake", "--intake"])
@pytest.mark.parametrize("bad_payload", [{}, {"rows": [BASE]}])
def test_daily_shop_check_bad_intake_shape_warns_not_pass(tmp_path, flag, bad_payload):
    bad = tmp_path / "bad_intake.json"
    bad.write_text(json.dumps(bad_payload), encoding="utf-8")
    held = write_held(tmp_path)
    args = write_daily_inputs(tmp_path) + [flag, str(bad), "--held-policy", str(held)]
    _, summary = run_daily(tmp_path, args)
    sec = [s for s in summary["sections"] if s["name"] == "intake_gaps"][0]
    assert sec["status"] == "WARN"
    assert sec["fail"] == []
    assert any("could not run" in w and "ValueError" in w for w in sec["warn"])
