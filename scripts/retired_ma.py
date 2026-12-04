"""Retired mã map at data/retired-ma.json.

The shop and the hub read the same file. A retired source is never chosen as
the next free mã. The target stays free until a row already uses it.

This module only reads that JSON. It does not write intake, Blob, held.json,
or a sell price.
"""

from __future__ import annotations

import json
from pathlib import Path

from held_policy import norm_ma

_PATH = Path(__file__).resolve().parents[1] / "data" / "retired-ma.json"
_CACHE: dict[str, str] | None = None


def _map() -> dict[str, str]:
    global _CACHE
    if _CACHE is None:
        payload = json.loads(_PATH.read_text(encoding="utf-8"))
        if not isinstance(payload, dict):
            raise ValueError("retired-ma.json must be an object of old mã to new mã")
        mapped: dict[str, str] = {}
        for key, value in payload.items():
            if not isinstance(value, str) or not value.strip():
                raise ValueError(f"retired target for {key!r} must be a mã")
            mapped[norm_ma(key)] = norm_ma(value)
        _CACHE = mapped
    return _CACHE


def retired_sources() -> tuple[str, ...]:
    """Canonical retired sources. Targets are not included."""
    return tuple(_map().keys())


def retired_ma_target(ma: str) -> str | None:
    return _map().get(norm_ma(ma))


def is_retired_ma(ma: str) -> bool:
    return retired_ma_target(ma) is not None
