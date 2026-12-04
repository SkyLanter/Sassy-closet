"""Post-deploy and post-unblock gates read S06's own JSON-LD offer, and post-unblock checks every held mã.

The shop PDP prints one Product JSON-LD block for its own piece. A "$25" in the
"You may also like" grid, or inside "$250", must not satisfy the S06 lock.
post_blob_unblock_check.sh must 404-check every mã from scripts/held_mas.py.
Local stub only: no real network.
"""
from __future__ import annotations

import subprocess
import threading
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

import pdp_own_offer

ROOT = Path(__file__).resolve().parents[2]
SCRIPTS = ROOT / "scripts"
POST_DEPLOY = SCRIPTS / "post_deploy_privacy_check.sh"
POST_BLOB = SCRIPTS / "post_blob_unblock_check.sh"
GATES = (POST_DEPLOY, POST_BLOB)
ROBOTS = {"X-Robots-Tag": "noindex, nofollow, nosnippet"}


def pdp(own: str, grid: str = "") -> str:
    return (
        '<script type="application/ld+json">'
        '{"@type":"Product","sku":"S06","offers":{"@type":"Offer",'
        '"priceCurrency":"USD","price":"' + own + '"}}</script>'
        "<p>$" + own + "</p>" + grid
    )


def _serve(routes, seen):
    class H(BaseHTTPRequestHandler):
        def do_GET(self):
            seen.append(self.command)
            spec = routes.get(self.path, (404, "nf"))
            headers = {}
            if len(spec) == 3:
                code, body, headers = spec
            else:
                code, body = spec
            self.send_response(code)
            for key, value in headers.items():
                self.send_header(key, value)
            self.end_headers()
            self.wfile.write(body.encode())

        def do_POST(self):
            seen.append(self.command)
            self.send_response(405)
            self.end_headers()

        def do_PATCH(self):
            seen.append(self.command)
            self.send_response(405)
            self.end_headers()

        def log_message(self, *a):
            pass

    srv = ThreadingHTTPServer(("127.0.0.1", 0), H)
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    return srv


def _healthy(s06: str | None = None):
    body = pdp("25.00") if s06 is None else s06
    routes = {
        "/": (200, "<html>Tỷ giá: 1 USD</html>"),
        "/api/submissions": (200, '{"submissions":[]}', ROBOTS),
        "/api/fx": (200, '{"usd_cny":6.71}'),
        "/api/submissions/S06": (200, "{}", ROBOTS),
        "/api/ma/S06": (200, '{"code":"S06"}', ROBOTS),
        "/api/export": (200, "ma\n", ROBOTS),
        "/api/health": (200, '{"reading":"blob","blob":{"readable":true}}'),
        "/admin/shop": (200, '{"ok":true}', ROBOTS),
        "/m/S06": (200, body),
    }
    for ma in ("A01", "A02", "S01", "P01"):
        routes[f"/m/{ma}"] = (200, "ok")
    return routes


def _run(script: Path, routes, held: str | None = "K03"):
    seen: list[str] = []
    srv = _serve(routes, seen)
    base = f"http://127.0.0.1:{srv.server_address[1]}"
    env = {
        "PATH": "/usr/bin:/bin",
        "INTAKE_BASE": base,
        "SHOP_BASE": base,
        "CHECK_TIMEOUT": "5",
    }
    if held is not None:
        env["HELD_MAS"] = held
    try:
        proc = subprocess.run(
            ["bash", str(script)],
            env=env,
            capture_output=True,
            text=True,
            timeout=60,
        )
    finally:
        srv.shutdown()
    return proc, seen


def test_helper_reads_own_sku_offer():
    html = pdp("25.00")
    assert pdp_own_offer.own_offer_price(html, "S06") == "25.00"
    assert pdp_own_offer.own_offer_price(html, "s006") == "25.00"


def test_helper_ignores_other_sku_and_text(tmp_path):
    html = (
        '<script type="application/ld+json">'
        '{"@type":"Product","sku":"A05","offers":{"@type":"Offer","price":"25.00"}}'
        "</script><p>$25</p>"
    )
    assert pdp_own_offer.own_offer_price(html, "S06") is None
    body = tmp_path / "body.html"
    body.write_text(html, encoding="utf-8")
    proc = subprocess.run(
        ["python3", str(SCRIPTS / "pdp_own_offer.py"), str(body), "S06"],
        capture_output=True,
        text=True,
        env={"PATH": "/usr/bin:/bin"},
    )
    assert proc.returncode == 1
    assert proc.stdout.strip() == "?"


def test_helper_disagreeing_s06_offers_is_none():
    html = pdp("25.00") + pdp("30.00")
    assert pdp_own_offer.own_offer_price(html, "S06") is None


def test_own_25_passes_both_gates():
    routes = _healthy()
    for script in GATES:
        proc, _seen = _run(script, routes)
        assert proc.returncode == 0, proc.stdout + proc.stderr
        passed = [line for line in proc.stdout.splitlines() if line.startswith("PASS ") and "/m/S06" in line]
        assert passed, proc.stdout


def test_s06_at_30_with_25_neighbour_fails_both_gates():
    routes = _healthy(pdp("30.00", grid="<p>$25</p>"))
    for script in GATES:
        proc, _seen = _run(script, routes)
        assert proc.returncode == 1, proc.stdout
        assert "FAIL  shop /m/S06" in proc.stdout


def test_text_25_without_jsonld_fails_both_gates():
    routes = _healthy("<p>$25</p>")
    for script in GATES:
        proc, _seen = _run(script, routes)
        assert proc.returncode == 1, proc.stdout
        assert "FAIL  shop /m/S06" in proc.stdout


def test_250_is_not_the_lock():
    routes = _healthy(pdp("250.00"))
    for script in GATES:
        proc, _seen = _run(script, routes)
        assert proc.returncode == 1, proc.stdout
        assert "FAIL  shop /m/S06" in proc.stdout


def test_post_blob_fails_on_any_held_ma_live():
    routes = _healthy()
    routes["/m/S19"] = (200, "live")
    proc, _seen = _run(POST_BLOB, routes, "K03 S19 A27")
    assert proc.returncode == 1, proc.stdout
    assert "FAIL  shop /m/S19 held" in proc.stdout


def test_post_blob_default_list_from_held_json():
    routes = _healthy()
    routes["/m/S16"] = (200, "live")
    proc, _seen = _run(POST_BLOB, routes, None)
    assert proc.returncode == 1, proc.stdout
    assert "FAIL  shop /m/S16 held" in proc.stdout


def test_post_blob_held_normal_ma_is_not_required_200():
    routes = _healthy()
    del routes["/m/A01"]
    proc, _seen = _run(POST_BLOB, routes, "K03 A01")
    assert proc.returncode == 0, proc.stdout + proc.stderr
    assert "SKIP  shop /m/A01" in proc.stdout


def test_post_blob_bad_held_override_exits_1():
    proc, _seen = _run(POST_BLOB, _healthy(), "S14,A24")
    assert proc.returncode == 1
    assert "could not build held list" in proc.stdout


def test_both_gates_send_get_only():
    routes = _healthy()
    for script in GATES:
        proc, seen = _run(script, routes)
        assert proc.returncode == 0, proc.stdout + proc.stderr
        assert set(seen) == {"GET"}
