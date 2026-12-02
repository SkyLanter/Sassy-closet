"""A16 is retired to V06. It is not in held.json. Next A stays A30."""

from __future__ import annotations

import json
import subprocess
from pathlib import Path

from held_policy import load_held_policy
from next_free_ma import next_code as free_next
from next_ma_skip_intake import next_code as skip_next
from retired_ma import is_retired_ma, retired_ma_target, retired_sources

ROOT = Path(__file__).resolve().parents[2]
HELD_PATH = ROOT / "data" / "held.json"
COVER = ROOT / "sassy-closet-shop" / "public" / "products" / "A16" / "cover.jpg"


def _committed(rel: str) -> bytes:
    return subprocess.check_output(["git", "show", f"HEAD:{rel}"], cwd=ROOT)


def test_retired_map_and_held_bytes() -> None:
    payload = json.loads((ROOT / "data" / "retired-ma.json").read_text(encoding="utf-8"))
    assert payload == {"A16": "V06"}
    assert retired_sources() == ("A16",)
    assert retired_ma_target("a16") == "V06"
    assert is_retired_ma("A016") is True
    assert is_retired_ma("V06") is False
    policy = load_held_policy()
    assert "A16" not in policy.held
    assert "V04" in policy.held
    assert "V05" in policy.held
    assert HELD_PATH.read_bytes() == _committed("data/held.json")
    assert COVER.read_bytes() == _committed("sassy-closet-shop/public/products/A16/cover.jpg")
    assert "S06" not in policy.held


def test_next_a_stays_a30_and_a16_is_not_chosen() -> None:
    policy = load_held_policy()
    assert free_next("A", ["A15"], []) == "A17"
    assert skip_next("A", ["A15"], [], []) == "A17"
    assert free_next("A", ["A23"], policy.held) == "A30"
    assert skip_next("A", ["A23"], policy.held, []) == "A30"
    assert free_next("V", ["V03"], policy.held) == "V06"
    assert free_next("V", ["V03", "V06"], policy.held) == "V07"
    assert skip_next("V", ["V03"], policy.held, []) == "V06"
    assert skip_next("V", ["V03", "V06"], policy.held, []) == "V07"
    assert "A16" not in policy.held
