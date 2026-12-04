#!/usr/bin/env python3
"""Print the held mãs the read-only shop gates must see as 404, space separated.

The one source is data/held.json (heldIncomplete + neverList), loaded through
held_policy. A missing, empty, or invalid list exits 1 instead of printing
nothing. Q02 is a normal mã (Boss, 2026-10-12): it is held only when
data/held.json lists it. HELD_MAS overrides the list for a test or a one-off
check; entries are canonicalised with held_policy.norm_ma, the same key every
other reader uses, and de-duplicated in the order given. An override entry
that is not a mã (e.g. "S14,A24") is refused, exit 1. An override that yields
no mã exits 1.

Read-only: this prints a list and never writes a file, a price or a held row.
Exit 0 with the list, 1 when the list cannot be built.
"""

from __future__ import annotations

import json
import os
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
if str(HERE) not in sys.path:
    sys.path.insert(0, str(HERE))

from held_policy import MA_RE, load_held_policy, norm_ma  # noqa: E402


def held_mas(override: str | None = None, path: Path | None = None) -> list[str]:
    """Canonical held mãs: the gate override, else the shared held list."""
    raw = (override or "").split()
    if raw:
        codes: list[str] = []
        for item in raw:
            code = norm_ma(item)
            if not MA_RE.fullmatch(code):
                raise ValueError(f"HELD_MAS has an invalid mã {item!r} (separate mãs with spaces)")
            if code and code not in codes:
                codes.append(code)
        if not codes:
            raise ValueError("HELD_MAS override is empty")
        return codes
    policy = load_held_policy(path)
    return list(policy.held) + [code for code in policy.never_list if code not in policy.held]


def main(argv: list[str] | None = None) -> int:
    args = sys.argv[1:] if argv is None else argv
    path = Path(args[0]) if args else None
    try:
        codes = held_mas(os.environ.get("HELD_MAS"), path)
    except (OSError, ValueError, json.JSONDecodeError) as error:
        print(f"held_mas: {error}", file=sys.stderr)
        return 1
    print(" ".join(codes))
    return 0


if __name__ == "__main__":
    sys.exit(main())
