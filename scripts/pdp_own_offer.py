#!/usr/bin/env python3
"""Print one mã's own Product JSON-LD offer price from a saved PDP body.

Usage: pdp_own_offer.py BODY_FILE MA

The shop PDP (/m/<mã>) writes one Product JSON-LD block for its own piece
(sassy-closet-shop/lib/seo.ts productJsonLd: sku = mã, offers.price =
priceUsd.toFixed(2), e.g. "25.00"). The "You may also like" grid prints other
pieces' prices as text, not JSON-LD, so a "$25" there is never read.

Prints the offers.price string when every Product node whose sku is MA
(held_policy.norm_ma) agrees on one price. Prints "?" and exits 1 when there
is none, they disagree, or the body cannot be read. Read-only; no network.
"""
from __future__ import annotations

import json
import re
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
if str(HERE) not in sys.path:
    sys.path.insert(0, str(HERE))

from held_policy import norm_ma  # noqa: E402

_LD = re.compile(r'<script[^>]*type=["\']application/ld\+json["\'][^>]*>(.*?)</script>', re.I | re.S)


def _nodes(value):
    if isinstance(value, list):
        for item in value:
            yield from _nodes(item)
    elif isinstance(value, dict):
        yield value
        for child in value.values():
            if isinstance(child, (dict, list)):
                yield from _nodes(child)


def _is_product(node: dict) -> bool:
    kind = node.get("@type")
    return kind == "Product" or (isinstance(kind, list) and "Product" in kind)


def own_offer_prices(html: str, ma: str) -> set[str]:
    want = norm_ma(ma)
    prices: set[str] = set()
    for block in _LD.findall(html):
        try:
            data = json.loads(block)
        except ValueError:
            continue
        for node in _nodes(data):
            if not _is_product(node) or norm_ma(node.get("sku")) != want:
                continue
            offers = node.get("offers")
            for offer in offers if isinstance(offers, list) else [offers]:
                if isinstance(offer, dict) and offer.get("price") is not None:
                    prices.add(str(offer["price"]).strip())
    return prices


def own_offer_price(html: str, ma: str) -> str | None:
    prices = own_offer_prices(html, ma)
    return prices.pop() if len(prices) == 1 else None


def main(argv: list[str] | None = None) -> int:
    args = sys.argv[1:] if argv is None else argv
    if len(args) != 2:
        print("usage: pdp_own_offer.py BODY_FILE MA", file=sys.stderr)
        print("?")
        return 1
    try:
        html = Path(args[0]).read_text(encoding="utf-8", errors="replace")
    except OSError as error:
        print(f"pdp_own_offer: {error}", file=sys.stderr)
        print("?")
        return 1
    price = own_offer_price(html, args[1])
    print("?" if price is None else price)
    return 0 if price is not None else 1


if __name__ == "__main__":
    sys.exit(main())
