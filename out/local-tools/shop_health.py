#!/usr/bin/env python3
"""shop_health.py - read-only local shop health report (plain text).

Reads only local snapshot files (no network):
  <root>/auto-list/state/live-catalog-latest.json  copy of the live Blob catalog (live count, prices)
  <root>/data/held.json                            preferred held source (heldIncomplete + neverList)
  <root>/auto-list/state/held.json                 legacy held list, only when data/held.json is missing
  <root>/auto-list/state/last_check.json           last auto-list check (optional)

Usage: python3 shop_health.py [--root /workspace/sassy-closet] [--s06-price 25]
Exit 1 if S06 != expected price, a held mã is in the live catalog, or a file is missing.
"""
import argparse
import json
import sys
from pathlib import Path

_REPO_SCRIPTS = Path(__file__).resolve().parents[2] / "scripts"
if (_REPO_SCRIPTS / "held_policy.py").is_file() and str(_REPO_SCRIPTS) not in sys.path:
    sys.path.insert(0, str(_REPO_SCRIPTS))

try:  # same spelling rules the sell site uses (ma.ts canonicalMaSpelling)
    from held_policy import norm_ma as _norm_ma
except ImportError:  # standalone copy of this file: collapse padding the same way
    import re as _re

    _SPELLING = _re.compile(r"^([A-Z])(\d+)$", _re.ASCII)

    def _norm_ma(value):
        code = "" if value is None else str(value).strip().upper()
        m = _SPELLING.match(code)
        return f"{m.group(1)}{int(m.group(2)):02d}" if m else code


def norm_legacy(value):
    return _norm_ma(value)


REL = {
    "catalog": "auto-list/state/live-catalog-latest.json",
    "held": "auto-list/state/held.json",
    "last_check": "auto-list/state/last_check.json",
}


def load(path):
    try:
        with open(path, encoding="utf-8") as f:
            return json.load(f), None
    except (OSError, ValueError) as e:
        return None, str(e)


def held_codes(root):
    """Prefer data/held.json. Legacy auto-list keys only when that file is missing.

    Returns (codes, source, error, norm). norm is set only for the policy source.
    """
    root = Path(root)
    data_path = root / "data" / "held.json"
    if data_path.is_file():
        from held_policy import norm_ma, policy_from_mapping
        try:
            policy = policy_from_mapping(json.loads(data_path.read_text(encoding="utf-8")), source=data_path.name)
        except (OSError, ValueError) as e:
            return None, None, str(e), None
        codes = list(policy.held) + [c for c in policy.never_list if c not in policy.held]
        return codes, "policy", None, norm_ma
    held, herr = load(root / REL["held"])
    if held is None:
        return None, None, herr, None
    if not isinstance(held, (dict, list)):
        return None, None, f"legacy held list is {type(held).__name__}, not a list or object", None
    keys = list(held.keys()) if isinstance(held, dict) else list(held)
    # The legacy file stores mãs as typed; normalise so " s14 " / "K006" still
    # match live "S14" / "K06" instead of reporting a held leak as clean.
    return keys, "legacy", None, norm_legacy


def build_report(root, s06_expected=25):
    root = Path(root)
    lines, problems = [], []
    cat, err = load(root / REL["catalog"])
    codes, source, herr, norm = held_codes(root)
    last, _ = load(root / REL["last_check"])
    lines.append("SHOP HEALTH (local snapshot, read-only, no network)")
    lines.append(f"root: {root}")
    live = {}
    if cat is None:
        problems.append(f"catalog unreadable: {err}")
    elif not isinstance(cat, dict) or not isinstance(cat.get("products"), list):
        problems.append("catalog unreadable: no products list")
    else:
        malformed = 0
        for p in cat["products"]:
            if isinstance(p, dict) and isinstance(p.get("ma"), str) and p["ma"].strip():
                live[p["ma"]] = p
            else:
                malformed += 1
        if malformed:
            problems.append(f"catalog has {malformed} malformed product entr{'y' if malformed == 1 else 'ies'}")
        lines.append(f"live count: {len(live)} (catalog updatedAt {cat.get('updatedAt', '?')})")
        s06 = live.get("S06")
        if s06 is None:
            problems.append("S06 not in live catalog")
            lines.append("S06 price: MISSING")
        else:
            price = s06.get("priceUsd")
            ok = price == s06_expected
            lines.append(f"S06 price: ${price} ({'OK' if ok else 'EXPECTED $%s' % s06_expected})")
            if not ok:
                problems.append(f"S06 is ${price}, expected ${s06_expected}")
    if codes is None:
        problems.append(f"held list unreadable: {herr}")
    else:
        if source == "legacy":
            lines.append("held source: legacy auto-list/state/held.json")
        lines.append(f"held count: {len(codes)}")
        lines.append("held list: " + " ".join(str(k) for k in codes))
        if norm is not None:
            live_norm = {norm(k) for k in live}
            leaked = [c for c in codes if norm(c) in live_norm]
        else:
            leaked = [k for k in codes if k in live]
        if leaked:
            problems.append("held mã in live catalog: " + " ".join(str(k) for k in leaked))
        else:
            lines.append("held in live catalog: none (OK)")
    if isinstance(last, dict):
        lines.append(f"last auto-list check: {last.get('at', '?')} {last.get('result', '?')} - {last.get('detail', '')}")
    elif last is not None:
        problems.append(f"last_check.json is {type(last).__name__}, not an object")
    lines.append("")
    if problems:
        lines.append("PROBLEMS:")
        lines += [f"- {p}" for p in problems]
    else:
        lines.append("STATUS: OK")
    return "\n".join(lines), problems


def main(argv=None):
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--root", default=str(Path(__file__).resolve().parent.parent.parent))
    ap.add_argument("--s06-price", type=int, default=25)
    a = ap.parse_args(argv)
    text, problems = build_report(a.root, a.s06_price)
    print(text)
    return 1 if problems else 0


if __name__ == "__main__":
    sys.exit(main())
