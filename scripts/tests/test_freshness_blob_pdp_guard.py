"""Blob catalog must be readable, and an S06 price must be that product's own offer."""

from __future__ import annotations

import json
from decimal import Decimal

from freshness_check import evaluate, parse_pdp_price, snapshot_from_json
from midnight_qc import HttpResult, _pdp_cell_from_http
from test_freshness_check import _passing_payload


def _ld(payload: object) -> str:
    return '<script type="application/ld+json">' + json.dumps(payload) + "</script>"


def _offer_then_product() -> str:
    stray = {"@type": "Offer", "offers": {"price": "25"}}
    own = {"@type": "Product", "sku": "S06", "offers": {"price": "24"}}
    return _ld(stray) + _ld(own)


def test_unreadable_blob_fails_even_when_s06_pdp_is_25() -> None:
    payload = _passing_payload()
    payload["blob"] = {"state": "skip", "detail": "HTTP 500"}
    report = evaluate(snapshot_from_json(payload))
    assert report.guards_pass is False
    guard = next(item for item in report.guards if item.name == "blob-source")
    assert guard.ok is False
    assert guard.detail == "HTTP 500"


def test_unreadable_blob_without_detail_names_the_catalog() -> None:
    payload = _passing_payload()
    payload["blob"] = {"state": "skip", "detail": ""}
    report = evaluate(snapshot_from_json(payload))
    guard = next(item for item in report.guards if item.name == "blob-source")
    assert guard.ok is False
    assert guard.detail == "Blob catalog unreadable"
    assert report.guards_pass is False


def test_readable_blob_still_passes() -> None:
    report = evaluate(snapshot_from_json(_passing_payload()))
    assert report.guards_pass is True
    assert not any(item.name == "blob-source" for item in report.guards)


def test_hub_skip_still_passes_when_blob_is_readable() -> None:
    payload = _passing_payload()
    payload["hub"] = {"state": "skip", "detail": "no hub"}
    report = evaluate(snapshot_from_json(payload))
    assert report.guards_pass is True
    assert report.sources["hub"].state == "skip"
    assert not any(item.name == "blob-source" for item in report.guards)


def test_s06_ignores_a_leading_non_product_offer() -> None:
    html = _offer_then_product()
    assert parse_pdp_price(html, "S06") == Decimal("24")


def test_other_product_offer_does_not_price_s06() -> None:
    html = _ld({"@type": "Product", "sku": "A01", "offers": {"price": "25"}})
    assert parse_pdp_price(html, "S06") is None


def test_graph_product_matches_sku_ignoring_case() -> None:
    html = _ld({"@graph": [{"@type": "Product", "sku": "s06", "offers": {"price": "25"}}]})
    assert parse_pdp_price(html, "S06") == Decimal("25")


def test_product_type_list_matches_sku() -> None:
    html = _ld(
        {
            "@type": ["Product", "IndividualProduct"],
            "sku": "S06",
            "offers": {"price": "25"},
        }
    )
    assert parse_pdp_price(html, "S06") == Decimal("25")


def test_parse_without_ma_still_returns_the_first_offer() -> None:
    assert parse_pdp_price(_offer_then_product()) == Decimal("25")


def test_pdp_cell_from_http_uses_the_sku_matched_price() -> None:
    result = HttpResult(200, _offer_then_product().encode(), {}, None)
    cell = _pdp_cell_from_http(result, "S06")
    assert cell["status"] == 200
    assert cell["price_usd"] == "24"
