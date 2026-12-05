"""Offline tests for host_health_check (all network mocked)."""
import http.client
import json
import socket
import ssl
from types import SimpleNamespace

import pytest

import daily_shop_check as dsc
import host_health_check as hh
import pdp_own_offer


def ld(price, sku="S06"):
    """One Product JSON-LD offer. The visible page text is added by the caller."""
    return (
        '<script type="application/ld+json">'
        '{"@type":"Product","sku":"' + sku + '","offers":{"@type":"Offer",'
        '"priceCurrency":"USD","price":"' + price + '"}}</script>'
    )


S06_PAGE = ld("25.00") + "<h1>S06</h1><span>$25</span>"


# body, lock should pass. Nine rows are red on the bare `$25` regex: it
# passes a neighbour `$25` or `$25.99`, and it fails a page whose only
# 25.00 is the sku-S06 offer. `$250` was already rejected.
GRID = [
    pytest.param(ld("25.00") + "<h1>S06</h1><span>$25</span>", True, id="own_25"),
    pytest.param("<h1>S06</h1><span>$25</span>", False, id="text_25_only"),
    pytest.param("<span>$25.99</span>", False, id="text_25_99"),
    pytest.param("<span>$250</span>", False, id="text_250"),
    pytest.param(ld("30.00") + "<span>$25</span>", False, id="own_30_text_sibling_25_no_ld"),
    pytest.param(ld("25.00", "A05") + "<span>$25</span>", False, id="sibling_ld_25_own_missing"),
    pytest.param(ld("30.00") + ld("25.00", "A05") + "<span>$25</span>", False, id="own_30_sibling_25"),
    pytest.param(ld("25.00") + ld("30.00") + "<span>$25</span>", False, id="own_disagree"),
    pytest.param(ld("25") + "<span>$25</span>", False, id="own_25_unpadded"),
    pytest.param(ld("25.00"), True, id="own_25_no_text"),
    pytest.param(ld("25.00") + ld("30.00", "A05") + "<span>$30</span>", True, id="own_25_sibling_30"),
    pytest.param(ld("250.00") + "<span>$250</span>", False, id="own_250"),
]


@pytest.fixture(autouse=True)
def no_network(monkeypatch):
    def boom(*a, **k):
        raise AssertionError("live network call in test")
    monkeypatch.setattr(socket, "create_connection", boom)
    monkeypatch.setattr(socket, "getaddrinfo", boom)
    monkeypatch.setattr(hh.urllib.request, "urlopen", boom)


def fake(monkeypatch, dns=None, tls=None, pages=None):
    dns, tls, pages = dns or {}, tls or {}, pages or {}
    monkeypatch.setattr(hh, "check_dns", lambda h: dns.get(h, (True, "ok")))
    monkeypatch.setattr(hh, "check_tls", lambda h, timeout=0: tls.get(h, (True, "ok (TLSv1.3)")))

    def f(url, timeout=0):
        path = "/" + url.split("/", 3)[3] if url.count("/") >= 3 else "/"
        return pages.get(url, {"/": (200, "home", ""), "/m/S19": (404, "", ""),
                               "/m/S06": (200, S06_PAGE, "")}.get(path, (404, "", "")))
    monkeypatch.setattr(hh, "fetch", f)


EOF_TLS = (False, "SSLError: [SSL: UNEXPECTED_EOF_WHILE_READING] unexpected eof while reading")


def test_all_healthy_pass(monkeypatch):
    fake(monkeypatch)
    s = hh.run()
    assert s["overall"] == "PASS" and len(s["hosts"]) == 2 and not s["warn"]
    assert {r["host"] for r in s["hosts"]} == set(hh.VERCEL_HOSTS)
    assert all(r["s06_pdp"]["shows_25"] for r in s["hosts"])
    assert all(r["held_share"]["status"] == 404 and r["held_cover"]["status"] == 404 for r in s["hosts"])


def test_no_custom_domain_hosts():
    assert not hasattr(hh, "CUSTOM_HOSTS")
    assert all(h.endswith(".vercel.app") for h in hh.VERCEL_HOSTS)


def test_vercel_tls_failure_is_fail(monkeypatch):
    fake(monkeypatch, tls={"sassycloset.vercel.app": EOF_TLS})
    assert hh.run()["overall"] == "FAIL"


def test_vercel_dns_failure_is_fail(monkeypatch):
    fake(monkeypatch, dns={"sassy-closet-shop.vercel.app": (False, "gaierror: no host")})
    s = hh.run()
    assert s["overall"] == "FAIL" and "DNS" in s["fail"][0]


def test_held_pdp_live_is_fail(monkeypatch):
    fake(monkeypatch, pages={"https://sassycloset.vercel.app/m/S19": (200, "S19", "")})
    s = hh.run()
    assert s["overall"] == "FAIL" and "held S19" in s["fail"][0]


def test_default_checks_every_held_ma_not_only_s19(monkeypatch):
    # /m/S19 404 (fake default) but held S14 is live -> FAIL. Main gives PASS.
    fake(monkeypatch, pages={"https://sassycloset.vercel.app/m/S14": (200, "S14", "")})
    s = hh.run()
    assert s["overall"] == "FAIL" and any("held S14" in x for x in s["fail"])
    held = hh.default_held_mas()
    assert "S19" in held and "S14" in held and "Q02" not in held


def test_unheld_q02_404_or_200_passes_other_status_fails(monkeypatch):
    fake(monkeypatch)
    absent = hh.run()
    assert absent["overall"] == "PASS", absent["fail"]
    assert not any("Q02" in item for item in absent["fail"])
    fake(
        monkeypatch,
        pages={
            "https://sassycloset.vercel.app/m/Q02": (200, "listed", ""),
            "https://sassy-closet-shop.vercel.app/m/Q02": (200, "listed", ""),
        },
    )
    listed = hh.run()
    assert listed["overall"] == "PASS", listed["fail"]
    assert not any("held Q02" in item for item in listed["fail"])
    fake(monkeypatch, pages={"https://sassycloset.vercel.app/m/Q02": (500, "", "")})
    broken = hh.run()
    assert broken["overall"] == "FAIL"
    assert any("Q02 PDP -> 500 (want 404 absent or 200 listed)" in item for item in broken["fail"])


def test_held_q02_404_passes_and_200_is_the_normal_held_fail(monkeypatch):
    real = hh.default_held_mas()
    assert "Q02" not in real
    monkeypatch.setattr(hh, "default_held_mas", lambda: [*real, "Q02"])
    fake(monkeypatch)
    absent = hh.run()
    assert absent["overall"] == "PASS", absent["fail"]
    fake(monkeypatch, pages={"https://sassycloset.vercel.app/m/Q02": (200, "live", "")})
    live = hh.run()
    assert live["overall"] == "FAIL"
    assert any("held Q02 PDP -> 200 (want 404)" in item for item in live["fail"])
    assert not any("absent or 200 listed" in item for item in live["fail"])


def test_held_ma_override_checks_only_that_ma(monkeypatch):
    fake(monkeypatch, pages={"https://sassycloset.vercel.app/m/S14": (200, "S14", "")})
    assert hh.run(held_ma="S19")["overall"] == "PASS"
    assert hh.main(["--held-ma", "S19"]) == 0
    assert hh.main([]) == 2


@pytest.mark.parametrize("path,label", [("/share/m/S19", "share card"), ("/products/S19/cover.jpg", "cover photo")])
def test_held_share_card_or_photo_live_is_fail(monkeypatch, path, label):
    fake(monkeypatch, pages={"https://sassycloset.vercel.app" + path: (200, "S19", "")})
    s = hh.run()
    assert s["overall"] == "FAIL"
    assert s["fail"] == [f"sassycloset.vercel.app: held S19 {label} {path} -> 200 (want 404)"]


@pytest.mark.parametrize("path,key", [("/share/m/S14", "held_share"), ("/products/S14/cover.jpg", "held_cover")])
def test_share_card_or_photo_checked_for_every_held_ma(monkeypatch, path, key):
    # S14 is in the default list but is not the last mã checked; its live share
    # card / cover must still FAIL and stay in the host record.
    fake(monkeypatch, pages={"https://sassycloset.vercel.app" + path: (200, "S14", "")})
    s = hh.run()
    assert s["overall"] == "FAIL" and len(s["fail"]) == 1 and "held S14" in s["fail"][0]
    host = next(r for r in s["hosts"] if r["host"] == "sassycloset.vercel.app")
    assert host[key]["status"] == "S14 200" and "Q02" not in host[key]["mas"]
    # --held-ma S19 checks only S19, so S14's live share card / cover is not seen.
    assert hh.run(held_ma="S19")["overall"] == "PASS"


def test_s06_off_25_is_fail(monkeypatch):
    fake(monkeypatch, pages={"https://sassycloset.vercel.app/m/S06": (200, "$26 $250", "")})
    s = hh.run()
    assert s["overall"] == "FAIL" and "S06" in s["fail"][0]


def test_vercel_home_500_is_fail(monkeypatch):
    fake(monkeypatch, pages={"https://sassy-closet-shop.vercel.app/": (500, "", "")})
    assert hh.run()["overall"] == "FAIL"


def _both_s06(body):
    return {f"https://{host}/m/S06": (200, body, "") for host in hh.VERCEL_HOSTS}


@pytest.mark.parametrize("body,passes", GRID)
def test_s06_lock_reads_own_offer(monkeypatch, body, passes):
    """The lock is S06's own offer 25.00 at HTTP 200, checked on both hosts."""
    fake(monkeypatch, pages=_both_s06(body))
    report = hh.run()
    assert (report["overall"] == "PASS") is passes
    assert [row["s06_pdp"]["shows_25"] for row in report["hosts"]] == [passes, passes]
    if not passes:
        assert report["fail"] and all("S06" in item for item in report["fail"])


def test_shows_price_is_gone():
    assert not hasattr(hh, "shows_price")
    text = open(hh.__file__, encoding="utf-8").read()
    assert "shows_price" not in text
    assert not any(line == "import re" for line in text.splitlines())


def test_s06_check_reuses_pdp_own_offer(monkeypatch):
    assert getattr(hh, "own_offer_price", None) is pdp_own_offer.own_offer_price
    seen = []
    real = pdp_own_offer.own_offer_price

    def spy(html, ma):
        seen.append(ma)
        return real(html, ma)

    monkeypatch.setattr(hh, "own_offer_price", spy)
    fake(monkeypatch)
    report = hh.run()
    assert report["overall"] == "PASS"
    assert seen == ["S06", "S06"]


def test_s06_fail_does_not_echo_body(monkeypatch):
    sentinel = "NEIGHBOUR-TOKEN"
    body = ld("30.00") + "<p>$25</p><div>" + sentinel + "</div>"
    fake(monkeypatch, pages=_both_s06(body))
    report = hh.run()
    dumped = json.dumps(report)
    rendered = hh.markdown(report)
    assert report["overall"] == "FAIL"
    assert report["fail"] == [
        f"{host}: S06 PDP -> 200, ${hh.S06_LOCK} shown=False" for host in hh.VERCEL_HOSTS
    ]
    assert sentinel not in dumped and sentinel not in rendered
    assert body not in dumped and body not in rendered


def test_check_tls_reports_error_text(monkeypatch):
    def conn(*a, **k):
        raise ssl.SSLError("unexpected eof while reading")
    monkeypatch.setattr(socket, "create_connection", conn)
    ok, txt = hh.check_tls("sassycloset.vercel.app")
    assert not ok and "unexpected eof" in txt


def test_check_dns_error(monkeypatch):
    def gai(*a, **k):
        raise socket.gaierror("Name or service not known")
    monkeypatch.setattr(socket, "getaddrinfo", gai)
    assert hh.check_dns("nope.invalid")[0] is False


def test_fetch_http_error_returns_code(monkeypatch):
    def uo(*a, **k):
        raise hh.urllib.error.HTTPError("u", 404, "nf", {}, None)
    monkeypatch.setattr(hh.urllib.request, "urlopen", uo)
    assert hh.fetch("https://x/m/S19")[0] == 404


def test_fetch_http_exception_returns_error(monkeypatch):
    def bad_status(*a, **k):
        raise http.client.BadStatusLine("BAD")
    monkeypatch.setattr(hh.urllib.request, "urlopen", bad_status)
    st, body, err = hh.fetch("https://x/")
    assert st is None and body == "" and err.startswith("BadStatusLine:")

    class TruncatedResp:
        status = 200
        def __enter__(self):
            return self
        def __exit__(self, *a):
            return False
        def read(self, n):
            raise http.client.IncompleteRead(b"partial", 10)

    monkeypatch.setattr(hh.urllib.request, "urlopen", lambda *a, **k: TruncatedResp())
    st, body, err = hh.fetch("https://x/")
    assert st is None and body == "" and err.startswith("IncompleteRead:")


def test_main_http_exception_reports_fail_and_checks_other_host(monkeypatch, tmp_path, capsys):
    monkeypatch.setattr(hh, "check_dns", lambda h: (True, "ok"))
    monkeypatch.setattr(hh, "check_tls", lambda h, timeout=0: (True, "ok (TLSv1.3)"))

    class Resp:
        def __init__(self, status, body):
            self.status = status
            self._body = body
        def __enter__(self):
            return self
        def __exit__(self, *a):
            return False
        def read(self, n):
            return self._body

    def uo(req, timeout=0):
        url = req.full_url
        if url == "https://sassycloset.vercel.app/":
            raise http.client.BadStatusLine("HTTP/0.9")
        if ("/m/" in url and not url.endswith("/m/S06")) or url.endswith("/cover.jpg"):
            raise hh.urllib.error.HTTPError(url, 404, "nf", {}, None)
        if url.endswith("/m/S06"):
            return Resp(200, S06_PAGE.encode())
        return Resp(200, b"home")

    monkeypatch.setattr(hh.urllib.request, "urlopen", uo)
    out_json = tmp_path / "h.json"
    out_md = tmp_path / "h.md"
    rc = hh.main(["--out-json", str(out_json), "--out-md", str(out_md)])
    assert rc == 2 and "Host health: FAIL" in capsys.readouterr().out
    assert out_json.exists() and out_md.exists()
    data = json.loads(out_json.read_text())
    by_host = {h["host"]: h for h in data["hosts"]}
    assert by_host["sassycloset.vercel.app"]["status"].startswith("BadStatusLine:")
    assert by_host["sassy-closet-shop.vercel.app"]["problems"] == []


def test_main_exit_and_markdown(monkeypatch, tmp_path, capsys):
    fake(monkeypatch, tls={"sassycloset.vercel.app": EOF_TLS})
    rc = hh.main(["--out-json", str(tmp_path / "h.json")])
    assert rc == 2 and "Host health: FAIL" in capsys.readouterr().out
    assert (tmp_path / "h.json").exists()


def test_daily_hosts_section_mapping(monkeypatch):
    fake(monkeypatch)
    sec = dsc.hosts_section(True)
    assert sec["name"] == "hosts" and sec["status"] == "PASS"
    fake(monkeypatch, tls={"sassycloset.vercel.app": EOF_TLS})
    assert dsc.hosts_section(True)["status"] == "FAIL"
    assert dsc.hosts_section(False)["status"] == "SKIP"


def test_daily_hosts_runner_error_is_fail():
    def bad():
        raise RuntimeError("x")
    assert dsc.hosts_section(True, runner=bad)["status"] == "FAIL"


def test_daily_reduced_with_hosts_flag(monkeypatch, tmp_path, capsys):
    fake(monkeypatch, tls={"sassycloset.vercel.app": EOF_TLS})
    snap = tmp_path / "s.json"
    snap.write_text('{"schema":"daily-inputs/v1","date":"x","items":[{"ma":"S06","live":true,"sellUsd":25}]}')
    rc = dsc.main(["--reduced", "--snapshot", str(snap), "--hosts"])
    out = capsys.readouterr().out
    assert rc == 2 and "| hosts | FAIL |" in out
    fake(monkeypatch)
    rc = dsc.main(["--reduced", "--snapshot", str(snap), "--hosts"])
    assert rc == 0 and "| hosts | PASS |" in capsys.readouterr().out


def test_daily_without_hosts_has_no_hosts_section(tmp_path, capsys):
    snap = tmp_path / "s.json"
    snap.write_text('{"schema":"daily-inputs/v1","date":"x","items":[{"ma":"S06","live":true,"sellUsd":25}]}')
    assert dsc.main(["--reduced", "--snapshot", str(snap)]) == 0
    assert "hosts" not in capsys.readouterr().out


@pytest.mark.parametrize("ma,alias", [("S19", "s019"), ("G01", "g001"), ("a024", "a024"), ("K3", "k003"), (" S19 ", "s019")])
def test_held_alias_spelling(ma, alias):
    from held_policy import norm_ma
    assert hh.held_alias(ma) == alias and norm_ma(alias) == norm_ma(ma)


def test_held_alias_checked_and_404_pass(monkeypatch):
    fake(monkeypatch)
    s = hh.run()
    assert s["overall"] == "PASS"
    assert all(r["held_alias_pdp"] == {"mas": hh.default_held_mas(), "status": 404} for r in s["hosts"])


def test_held_alias_served_is_fail(monkeypatch):
    # Canonical /m/S19 is 404 but the alias spelling serves the held piece.
    fake(monkeypatch, pages={"https://sassycloset.vercel.app/m/s019": (200, "S19", "")})
    s = hh.run()
    assert s["overall"] == "FAIL" and s["fail"] == ["sassycloset.vercel.app: held S19 alias /m/s019 -> 200 (want 404)"]


def test_held_alias_network_error_is_fail(monkeypatch):
    fake(monkeypatch, pages={"https://sassy-closet-shop.vercel.app/m/s019": (None, "", "URLError: timed out")})
    s = hh.run()
    assert s["overall"] == "FAIL" and "alias /m/s019 -> URLError" in s["fail"][0]
