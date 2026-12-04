"""SC-22: daily summary reads the midnight QC summary shape.

The legacy path is snapshotted from origin/main 4b830e1f for the same inputs.
"""
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import daily_summary_draft as d  # noqa: E402

LEGACY_QC = {
    "overall": "WARN",
    "fails": [],
    "warns": ["X99_CODE placeholder free text"],
    "counts": {"live": 3, "held": 1, "intake": 4, "new_since_oct21": 0},
    "s06": {"blob": 25},
    "pass2": {"agrees": True},
}
LEGACY_COST = {
    "counts": {"unreachable": 1},
    "unreachable_mas": ["Z01"],
    "persistent_new_unreachable": ["Z01"],
    "live_price_changed": [],
    "new_under_or_loss": [],
    "wake_reason": "Z01 FREE_TEXT_MUST_NOT_COPY",
}
LEGACY_DIG = "- [hold_call] Z01  first_seen=2000-01-01  source=x\nTOTAL 1"
LEGACY_GAPS = {"snapshot_posts": 2, "no_ma": [{"id": "1"}], "no_gia": []}
LEGACY_PROP = {"verdicts": {"Z02": "$30", "Z03": "NEEDS_INPUT"}}

# Byte-identical build() output on origin/main 4b830e1f for the legacy inputs above.
LEGACY_SNAPSHOT = """\
Sassy Closet daily summary 2000-01-01 (DRAFT, not sent)

Midnight QC: WARN, 0 fail(s), 1 warning(s); second pass agreed.
Shop: 3 items live, 1 held, intake 4 rows, 0 new, S06 $25.
Taobao cost recheck: 1 listings unreachable (Z01); 0 live price change(s); 0 new under-price/loss.
Newly gone on Taobao and still live: Z01.

Meta status (from single-source override):
- Instagram: UNCHECKED (override pass needs Luxubu + Mini Boss record)
- Facebook: UNCHECKED (override pass needs Luxubu + Mini Boss record)
Meta verdict: NOT CLEAR (both sides must PASS)
Caption gaps from Meta snapshot: 1 post(s) with no mã, 0 with no Giá.
- No mã: ? post 1

Waiting on you:
- Should Z01 go on hold? Newly gone on Taobao and still live.
- Hold call: Z01
- Suggested sell prices to approve: Z02 $30
- No price suggestion possible yet (missing input): Z03
- Meta sign-in/recheck for the side not at PASS

Boss decisions: MISSING
- Full list: None (MISSING)

Nothing was posted, edited or deleted on Facebook or Instagram.
- Mini Boss
"""


def _build(qc, cost=None, gaps=None, proposal=None):
    return d.build(qc, cost, d.parse_digest(LEGACY_DIG) if cost else {}, gaps, proposal,
                   "pass", "pass", "2000-01-01")


def test_midnight_fail_shows_recorded_counts_not_zero_fails():
    qc = {
        "overall": "FAIL",
        "sellCount": 42,
        "blobCount": 40,
        "heldCount": 21,
        "intakeCount": 60,
        "s06Usd": 25,
        "notes": "BOSS_PRIVATE_NOTE",
        "a02TitleEn": "Secret Title Should Not Copy",
    }
    text = _build(qc)
    assert "Midnight QC: FAIL; fail details in summary.json notes; second pass not recorded." in text
    assert "Shop: 42 items live, 21 held, intake 60 rows, S06 $25." in text
    assert "0 fail(s)" not in text
    assert "BOSS_PRIVATE_NOTE" not in text
    assert "Secret Title Should Not Copy" not in text


def test_midnight_fail_adds_waiting_on_you_line():
    text = d.build(
        {
            "overall": "FAIL",
            "sellCount": 42,
            "blobCount": 40,
            "heldCount": 21,
            "intakeCount": 60,
            "s06Usd": 25,
            "notes": "BOSS_PRIVATE_NOTE",
        },
        None, {}, None, None, "pass", "pass", "2000-01-01",
        meta_status={"ig": ("pass", ""), "fb": ("pass", "")},
        decisions=False,
    )
    waiting = text.split("Waiting on you:", 1)[1].split("\n\n", 1)[0]
    assert waiting.strip() == "- Midnight QC failed."
    assert "BOSS_PRIVATE_NOTE" not in text
    assert "Midnight QC: FAIL; fail details in summary.json notes; second pass not recorded." in text


def test_midnight_pass_has_no_fail_details():
    qc = {"overall": "PASS", "sellCount": 42, "heldCount": 21, "blobCount": 40, "s06Usd": 25}
    text = _build(qc)
    assert "Midnight QC: PASS; second pass not recorded." in text
    assert "fail details" not in text
    assert "0 fail(s)" not in text
    assert "- Midnight QC failed." not in text


def test_midnight_omits_counts_that_were_not_recorded():
    qc = {
        "overall": "FAIL",
        "sellCount": None,
        "blobCount": 7,
        "heldCount": 21,
        "intakeCount": None,
        "s06Usd": "not a number",
        "notes": "BOSS_PRIVATE_NOTE",
    }
    text = _build(qc)
    assert "Midnight QC: FAIL; fail details in summary.json notes; second pass not recorded." in text
    assert "Shop: 21 held." in text
    assert "items live" not in text
    assert "intake" not in text.split("Shop:")[1].split("\n", 1)[0]
    assert "S06" not in text
    assert "BOSS_PRIVATE_NOTE" not in text
    assert "not a number" not in text


def test_midnight_bool_is_not_a_count():
    text = _build({"overall": "PASS", "sellCount": True, "heldCount": 2, "blobCount": 1})
    assert "Shop: 2 held." in text
    assert "True" not in text
    assert "items live" not in text


def test_legacy_output_matches_origin_main_snapshot():
    text = d.build(LEGACY_QC, LEGACY_COST, d.parse_digest(LEGACY_DIG), LEGACY_GAPS, LEGACY_PROP,
                   "pass", "pass", "2000-01-01")
    assert text == LEGACY_SNAPSHOT


def test_unknown_shape():
    text = _build({"foo": 1})
    assert "Midnight QC: UNKNOWN (summary.json shape not recognized)." in text
    assert "0 fail(s)" not in text
    shop = [line for line in text.splitlines() if line.startswith("Shop:")]
    assert shop == []
