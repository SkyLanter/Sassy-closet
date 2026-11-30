"""live_shop_smoke.sh against a local stub server (no real network)."""
import os
import subprocess
import threading
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

import pytest

SCRIPT = Path(__file__).resolve().parents[1] / "live_shop_smoke.sh"
SENTINEL = "SENTINEL-VALUE-777"


def _serve(routes, seen):
    class H(BaseHTTPRequestHandler):
        def _go(self):
            seen.append((self.command, self.path))
            code, body = routes.get(self.path, (404, "nf"))
            self.send_response(code)
            self.end_headers()
            self.wfile.write(body.encode())

        do_GET = do_POST = do_PATCH = _go

        def log_message(self, *a):
            pass

    srv = ThreadingHTTPServer(("127.0.0.1", 0), H)
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    return srv


def _run(routes, *args, held="k3 Q02"):
    seen = []
    srv = _serve(routes, seen)
    base = f"http://127.0.0.1:{srv.server_address[1]}"
    env = dict(os.environ, SHOP_HOSTS=base, INTAKE_BASE=base, HELD_MAS=held, CHECK_TIMEOUT="5")
    p = subprocess.run(["bash", str(SCRIPT), *args], capture_output=True, text=True, env=env)
    srv.shutdown()
    return p, seen


GOOD = {
    "/api/health": (200, '{"reading":"blob","blob":{"configured":true,"readable":true},"productCount":62}'),
    "/m/S06": (200, "<p>$25</p>"),
    "/": (200, "<h1>intake</h1>"),
}


def test_pass_and_get_only_and_norm():
    p, seen = _run(GOOD)
    assert p.returncode == 0, p.stdout
    assert "LIVE SHOP SMOKE: PASS" in p.stdout
    assert "/m/K03 404" in p.stdout  # k3 normalised
    assert {m for m, _ in seen} == {"GET"}


def test_s06_wrong_price_fails():
    r = dict(GOOD, **{"/m/S06": (200, "<p>$16</p>")})
    p, _ = _run(r)
    assert p.returncode == 1 and "S06 MUST BE $25" in p.stdout


def test_held_visible_and_not_blob_fail():
    r = dict(GOOD, **{"/m/Q02": (200, "x"), "/api/health": (200, '{"reading":"seed","productCount":62}')})
    p, _ = _run(r)
    assert p.returncode == 1 and "HELD MÃ VISIBLE" in p.stdout and "reading=seed" in p.stdout


def test_intake_leak_names_only():
    r = dict(GOOD, **{"/": (200, '{"cost_cny":"' + SENTINEL + '"}')})
    p, _ = _run(r)
    assert p.returncode == 1 and "cost_cny" in p.stdout and SENTINEL not in p.stdout + p.stderr


def test_dry_run_no_network():
    p = subprocess.run(["bash", str(SCRIPT), "--dry-run", "--with-privacy"], capture_output=True, text=True,
                       env=dict(os.environ, SHOP_HOSTS="http://127.0.0.1:9", HELD_MAS="S006"))
    assert p.returncode == 0 and "/m/S06 -> 404" in p.stdout and "DRY RUN" in p.stdout
    assert "/share/m/S06 -> 404" in p.stdout and "/products/S06/cover.jpg -> 404" in p.stdout


@pytest.mark.parametrize("path,word", [
    ("/share/m/S14", "HELD SHARE CARD VISIBLE"),
    ("/products/S14/cover.jpg", "HELD PHOTO VISIBLE"),
])
def test_held_share_card_or_photo_visible_fails(path, word):
    r = dict(GOOD, **{path: (200, "x")})      # /m/S14 stays 404 (unlisted)
    p, seen = _run(r, held="S14")
    assert ("GET", path) in seen
    assert p.returncode == 1 and word in p.stdout
    assert any(l.startswith("FAIL") and path in l for l in p.stdout.splitlines())


def test_unheld_q02_404_or_200_passes_and_other_status_fails():
    absent, _ = _run(GOOD, held="k3")
    assert absent.returncode == 0, absent.stdout
    assert "/m/Q02 404 (absent, normal mã)" in absent.stdout
    listed, _ = _run(dict(GOOD, **{"/m/Q02": (200, "x")}), held="k3")
    assert listed.returncode == 0, listed.stdout
    assert "/m/Q02 200 (listed, normal mã)" in listed.stdout
    assert "HELD MÃ VISIBLE" not in listed.stdout
    broken, _ = _run(dict(GOOD, **{"/m/Q02": (500, "x")}), held="k3")
    assert broken.returncode == 1 and "expected 404 absent or 200 listed" in broken.stdout


def test_held_q02_still_must_404():
    p, _ = _run(dict(GOOD, **{"/m/Q02": (200, "x")}), held="k3 Q02")
    assert p.returncode == 1 and "HELD MÃ VISIBLE" in p.stdout
    assert "normal mã" not in p.stdout


def test_health_blob_not_readable_fails():
    r = dict(GOOD, **{"/api/health": (200, '{"reading":"blob","blob":{"configured":true,"readable":false},"productCount":62}')})
    p, _ = _run(r)
    assert p.returncode == 1 and "readable=False" in p.stdout


def test_health_without_blob_flags_fails():
    r = dict(GOOD, **{"/api/health": (200, '{"reading":"blob","productCount":62}')})
    p, _ = _run(r)
    assert p.returncode == 1 and "readable=False" in p.stdout
