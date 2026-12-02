"""Taobao fetch stays on https hosts this checker already reads. No live network."""

from __future__ import annotations

import urllib.error
import urllib.request
from decimal import Decimal
from email.message import Message
from pathlib import Path

import pytest

from freshness_check import (
    INTAKE_URL,
    _SameHostHttpsRedirect,
    _TAOBAO_FETCH_HOSTS,
    _canonical_taobao_url,
    _fetch_intake,
    _fetch_taobao,
)
from intake_flags import IntakeRow

ROOT = Path(__file__).resolve().parents[2]
_PAD = b" " * 2100


class _Body:
    def __init__(self, status: int, body: bytes) -> None:
        self.status = status
        self._body = body

    def read(self) -> bytes:
        return self._body

    def __enter__(self) -> _Body:
        return self

    def __exit__(self, *_args: object) -> bool:
        return False


def _row(link: str | None) -> IntakeRow:
    return IntakeRow("A01", None, None, link)


def _block_urlopen(monkeypatch: pytest.MonkeyPatch) -> None:
    def blocked(*_args: object, **_kwargs: object) -> None:
        raise AssertionError("unrestricted urlopen")

    monkeypatch.setattr(urllib.request, "urlopen", blocked)


def _record_opener(monkeypatch: pytest.MonkeyPatch, seen: list[str]) -> None:
    def opened(self: object, req: urllib.request.Request, data: object = None, timeout: object = None) -> _Body:
        del self, data, timeout
        seen.append(req.full_url)
        return _Body(200, b'{"priceText":"59.9"}' + _PAD)

    monkeypatch.setattr(urllib.request.OpenerDirector, "open", opened)


def test_allowlist_is_only_hosts_already_named_in_the_checker() -> None:
    source = (ROOT / "scripts" / "freshness_check.py").read_text(encoding="utf-8")
    assert _TAOBAO_FETCH_HOSTS == frozenset(
        {
            "e.tb.cn",
            "item.taobao.com",
            "detail.tmall.com",
            "h5.m.taobao.com",
        }
    )
    prefix = source.split("_TAOBAO_FETCH_HOSTS", 1)[0]
    for host in _TAOBAO_FETCH_HOSTS:
        assert host in prefix or host.replace(".", r"\.") in prefix


@pytest.mark.parametrize(
    ("link", "fetched"),
    [
        ("https://e.tb.cn/h.abc?tk=1", "https://e.tb.cn/h.abc?tk=1"),
        ("  https://E.TB.CN/h.AbC  ", "https://e.tb.cn/h.AbC"),
        ("https://e.tb.cn:443/h.abc", "https://e.tb.cn/h.abc"),
        ("https://item.taobao.com/item.htm?id=1", "https://item.taobao.com/item.htm?id=1"),
        (
            "https://detail.tmall.com/item.htm?id=1&price=41.5",
            "https://detail.tmall.com/item.htm?id=1&price=41.5",
        ),
        (
            "https://h5.m.taobao.com/awp/core/detail.htm?id=1",
            "https://h5.m.taobao.com/awp/core/detail.htm?id=1",
        ),
    ],
)
def test_allowed_https_link_is_fetched_on_that_host(
    monkeypatch: pytest.MonkeyPatch, link: str, fetched: str
) -> None:
    seen: list[str] = []
    _block_urlopen(monkeypatch)
    _record_opener(monkeypatch, seen)
    view = _fetch_taobao(_row(link))
    assert seen == [fetched]
    assert view.ma == "A01"
    assert view.state == "ok"
    assert view.public_cny == Decimal("59.9")


@pytest.mark.parametrize(
    "link",
    [
        "http://e.tb.cn/h.abc",
        "HTTP://item.taobao.com/item.htm?id=1",
        "file:///etc/passwd",
        "https://169.254.169.254/latest/meta-data",
        "http://169.254.169.254/",
        "https://127.0.0.1/",
        "https://localhost/",
        "https://e.tb.cn.evil.com/h.abc",
        "https://evil.com/",
        "https://user:pass@" + "e.tb.cn/h.abc",
        "https://e.tb.cn\\@127.0.0.1/",
        "https://e.tb.cn:8443/h.abc",
        "https://login.taobao.com/",
        "https://passport.taobao.com/",
        "https://detail.taobao.com/item.htm?id=1",
        "https://world.taobao.com/item/1.htm",
        "ftp://e.tb.cn/h.abc",
        "https://sassycloset.vercel.app/m/A01",
        "https://sassy-closet.vercel.app/api/submissions",
    ],
)
def test_disallowed_link_is_not_fetched(monkeypatch: pytest.MonkeyPatch, link: str) -> None:
    def opened(*_args: object, **_kwargs: object) -> None:
        raise AssertionError("disallowed link was fetched")

    _block_urlopen(monkeypatch)
    monkeypatch.setattr(urllib.request.OpenerDirector, "open", opened)
    assert _canonical_taobao_url(link.strip()) is None
    view = _fetch_taobao(_row(link))
    assert view.state == "skip"
    assert view.public_cny is None
    assert view.detail == "login-walled or unreachable"


def test_blank_link_skips_without_a_fetch(monkeypatch: pytest.MonkeyPatch) -> None:
    def opened(*_args: object, **_kwargs: object) -> None:
        raise AssertionError("blank link was fetched")

    _block_urlopen(monkeypatch)
    monkeypatch.setattr(urllib.request.OpenerDirector, "open", opened)
    view = _fetch_taobao(_row("  "))
    assert view.state == "skip"
    assert view.detail == "no source link"


def test_redirect_to_another_host_is_not_followed() -> None:
    handler = _SameHostHttpsRedirect()
    req = urllib.request.Request("https://e.tb.cn/h.start")
    headers = Message()
    for target in (
        "https://169.254.169.254/latest/meta-data",
        "https://item.taobao.com/item.htm?id=1",
        "http://e.tb.cn/h.next",
        "file:///etc/passwd",
        "https://user:pass@" + "e.tb.cn/h.next",
        "https://e.tb.cn.evil.com/h.next",
    ):
        with pytest.raises(urllib.error.HTTPError) as raised:
            handler.redirect_request(req, None, 302, "Found", headers, target)
        assert raised.value.code == 302
        assert raised.value.url == "https://e.tb.cn/h.start"


def test_redirect_on_the_same_https_host_is_kept() -> None:
    handler = _SameHostHttpsRedirect()
    req = urllib.request.Request("https://item.taobao.com/item.htm?id=1")
    new = handler.redirect_request(
        req,
        None,
        302,
        "Found",
        Message(),
        "https://item.taobao.com/item.htm?id=1&price=59.9",
    )
    assert new is not None
    assert new.full_url == "https://item.taobao.com/item.htm?id=1&price=59.9"


def test_other_fetches_still_use_urlopen(monkeypatch: pytest.MonkeyPatch) -> None:
    seen: list[str] = []

    def urlopen(req: urllib.request.Request, timeout: object = None) -> _Body:
        del timeout
        seen.append(req.full_url)
        return _Body(200, b'{"submissions":[]}')

    def opened(*_args: object, **_kwargs: object) -> None:
        raise AssertionError("restricted opener used outside the Taobao fetch")

    monkeypatch.setattr(urllib.request, "urlopen", urlopen)
    monkeypatch.setattr(urllib.request.OpenerDirector, "open", opened)
    rows, state = _fetch_intake()
    assert seen == [INTAKE_URL]
    assert rows == []
    assert state.state == "ok"
