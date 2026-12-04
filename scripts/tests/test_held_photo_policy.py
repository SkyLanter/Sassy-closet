"""SC-24: held-photo watchers include neverList, normalised paths, and exit 3.

Mocked HTTP only. No network, no Blob write.
"""
import json
import urllib.request

import pytest

import held_photo_check as h
import held_photo_exposure as hpe
import held_photo_public_watch as w

BASE = "https://blob.example.invalid"
DATE = "2000-01-05"


@pytest.fixture(autouse=True)
def no_network(monkeypatch):
    def boom(*a, **k):
        raise AssertionError("network used in test")
    monkeypatch.setattr(urllib.request, "urlopen", boom)


def _policy(tmp_path, held=("S14",), never=("K06",)):
    p = tmp_path / "held.json"
    p.write_text(json.dumps({"heldIncomplete": list(held), "neverList": list(never)}))
    return p


def test_load_held_includes_never_list(tmp_path):
    assert h.load_held(_policy(tmp_path)) == ["S14", "K06"]


def test_bare_list_is_normalised(tmp_path):
    p = tmp_path / "list.json"
    p.write_text(json.dumps(["s14", "k006", ""]))
    assert h.load_held(p) == ["S14", "K06"]


def test_bad_code_is_value_error_and_exit_2(tmp_path):
    p = _policy(tmp_path, held=("bad!",), never=())
    with pytest.raises(ValueError):
        h.load_held(p)
    assert h.main(["--held", str(p)]) == 2


def test_ma_of_lower_and_three_digit():
    assert h.ma_of("/products/s14/cover.jpg") == "S14"
    assert h.ma_of("/products/s014/cover.jpg") == "S14"
    assert h.ma_of("A100/cover.jpg") == "A100"
    assert h.ma_of("sassy-closet-shop/products/S14/cover.jpg") == "S14"


def _main(tmp_path, mas=("S14",)):
    p = _policy(tmp_path, held=mas, never=())
    return h.main(["--held", str(p), "--probe-default", "--blob-base", BASE, "--rate", "2"])


def test_all_probe_errors_exit_3(tmp_path, monkeypatch, capsys):
    monkeypatch.setattr(h, "head_status", lambda u: "error: URLError")
    monkeypatch.setattr(h.time, "sleep", lambda s: None)
    assert _main(tmp_path) == 3
    err = capsys.readouterr().err.strip()
    assert err.startswith("probe failed for all ") and err.endswith(" URLs")
    assert int(err.split()[-2]) == 2


def test_one_200_exits_1(tmp_path, monkeypatch):
    monkeypatch.setattr(h, "head_status", lambda u: 200 if u.endswith("cover.jpg") else 404)
    monkeypatch.setattr(h.time, "sleep", lambda s: None)
    assert _main(tmp_path) == 1


def test_all_404_exits_0(tmp_path, monkeypatch):
    monkeypatch.setattr(h, "head_status", lambda u: 404)
    monkeypatch.setattr(h.time, "sleep", lambda s: None)
    assert _main(tmp_path) == 0


def test_partial_error_is_not_exit_3(tmp_path, monkeypatch):
    def head(url):
        return "error: URLError" if url.endswith("cover.jpg") else 404
    monkeypatch.setattr(h, "head_status", head)
    monkeypatch.setattr(h.time, "sleep", lambda s: None)
    assert _main(tmp_path) == 0


def test_empty_held_list_exits_3(tmp_path, capsys):
    p = tmp_path / "held.json"
    p.write_text("[]")
    assert h.main(["--held", str(p), "--probe-default", "--blob-base", BASE]) == 3
    assert "probe failed" not in capsys.readouterr().err


def test_public_watch_every_url_missing_exits_3(tmp_path, capsys):
    fx = tmp_path / "fx.json"
    fx.write_text("{}")
    rc = w.main(["--held", str(_policy(tmp_path, held=("S14",), never=())),
                 "--fixture", str(fx), "--blob-base", BASE])
    assert rc == 3
    assert "probe failed for all" in capsys.readouterr().err


def test_exposure_dict_includes_never_list(tmp_path):
    (tmp_path / "data").mkdir()
    (tmp_path / "data/held.json").write_text(json.dumps({
        "heldIncomplete": ["S14"], "neverList": ["K06"]}))
    assert hpe.load_held(tmp_path) == ["S14", "K06"]


def test_exposure_all_errors_exit_3_and_probes_never_list(tmp_path, capsys):
    (tmp_path / "data").mkdir()
    (tmp_path / "data/held.json").write_text(json.dumps({
        "heldIncomplete": ["X01"], "neverList": ["K06"]}))
    q = tmp_path / "out/midnight-qc" / DATE
    (q / "raw").mkdir(parents=True)
    (q / "pass1-raw.json").write_text(json.dumps({"heldblob": [
        ["https://blob.example.invalid/p/products/X01/cover.jpg", 200, "image/jpeg"],
        ["https://blob.example.invalid/p/products/k06/photo-2.jpg", 404, "text/plain"],
        ["https://blob.example.invalid/p/products/A01/cover.jpg", 200, "image/jpeg"],
    ]}))
    rc = hpe.main(["--root", str(tmp_path), "--date", DATE], fetch=lambda u: "error:URLError")
    assert rc == 3
    err = capsys.readouterr().err.strip()
    assert err.startswith("probe failed for all ") and err.endswith(" URLs")
    assert int(err.split()[-2]) == 2
