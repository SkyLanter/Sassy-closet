import subprocess, sys
from pathlib import Path
import shop_health as sh

HERE = Path(__file__).parent
FX = HERE / "fixtures" / "health"


def test_ok_fixture():
    text, problems = sh.build_report(FX / "ok")
    assert problems == []
    assert "live count: 3" in text
    assert "S06 price: $25 (OK)" in text
    assert "held list: S14 A24" in text and "held count: 2" in text
    assert "STATUS: OK" in text


def test_bad_fixture_flags_s06_and_held_leak():
    text, problems = sh.build_report(FX / "bad")
    assert any("S06 is $19" in p for p in problems)
    assert any("S14" in p for p in problems)
    assert "PROBLEMS:" in text


def test_missing_files_is_a_problem(tmp_path):
    text, problems = sh.build_report(tmp_path)
    assert len(problems) == 2


def test_cli_exit_codes():
    s = str(HERE / "shop_health.py")
    ok = subprocess.run([sys.executable, s, "--root", str(FX / "ok")], capture_output=True, text=True)
    bad = subprocess.run([sys.executable, s, "--root", str(FX / "bad")], capture_output=True, text=True)
    assert ok.returncode == 0 and bad.returncode == 1
    assert "held source: legacy auto-list/state/held.json" in ok.stdout


def test_data_held_json_flags_live_held_ma():
    root = FX / "data-held"
    text, problems = sh.build_report(root)
    assert any("S14" in p for p in problems)
    assert "PROBLEMS:" in text
    assert "held source: legacy" not in text
    proc = subprocess.run([sys.executable, str(HERE / "shop_health.py"), "--root", str(root)],
                          capture_output=True, text=True)
    assert proc.returncode == 1


def test_data_held_normalises_never_list_against_live_keys(tmp_path):
    (tmp_path / "data").mkdir()
    (tmp_path / "data/held.json").write_text(
        '{"heldIncomplete": ["A01"], "neverList": ["K06"]}', encoding="utf-8")
    state = tmp_path / "auto-list/state"
    state.mkdir(parents=True)
    (state / "live-catalog-latest.json").write_text(
        '{"products": [{"ma": "S06", "priceUsd": 25}, {"ma": "k06", "priceUsd": 40}]}',
        encoding="utf-8")
    text, problems = sh.build_report(tmp_path)
    assert any("K06" in p for p in problems)
    assert "STATUS: OK" not in text


def test_malformed_catalog_is_a_problem_not_a_crash(tmp_path):
    state = tmp_path / "auto-list/state"
    state.mkdir(parents=True)
    (state / "held.json").write_text('["S14"]', encoding="utf-8")
    for body in ('["not", "an", "object"]', '{"products": "nope"}'):
        (state / "live-catalog-latest.json").write_text(body, encoding="utf-8")
        text, problems = sh.build_report(tmp_path)
        assert any("catalog unreadable" in p for p in problems), (body, problems)
    # Junk entries beside a valid row are reported on their own (S06 is fine here).
    (state / "live-catalog-latest.json").write_text(
        '{"products": [{"ma": "S06", "priceUsd": 25}, null, 3, {"ma": ""}]}', encoding="utf-8")
    text, problems = sh.build_report(tmp_path)
    assert any("3 malformed product entries" in p for p in problems), problems
    assert "S06 price: $25 (OK)" in text
    assert "STATUS: OK" not in text


def test_legacy_held_spelling_still_flags_a_live_leak(tmp_path):
    state = tmp_path / "auto-list/state"
    state.mkdir(parents=True)
    (state / "held.json").write_text('[" s14 ", "K006"]', encoding="utf-8")
    (state / "live-catalog-latest.json").write_text(
        '{"products": [{"ma": "S14", "priceUsd": 32}, {"ma": "K06", "priceUsd": 40}, {"ma": "S06", "priceUsd": 25}]}',
        encoding="utf-8")
    text, problems = sh.build_report(tmp_path)
    assert "held source: legacy auto-list/state/held.json" in text
    leak = next((p for p in problems if "held mã in live catalog" in p), "")
    assert "s14" in leak.lower() and "k006" in leak.lower(), problems
    assert "STATUS: OK" not in text


def test_malformed_legacy_held_file_is_a_problem(tmp_path):
    state = tmp_path / "auto-list/state"
    state.mkdir(parents=True)
    (state / "held.json").write_text('"not a held list"', encoding="utf-8")
    (state / "live-catalog-latest.json").write_text(
        '{"products": [{"ma": "S06", "priceUsd": 25}]}', encoding="utf-8")
    text, problems = sh.build_report(tmp_path)
    assert any("legacy held list is str" in p for p in problems), problems
    assert "STATUS: OK" not in text


def test_non_object_last_check_is_a_problem_not_a_crash(tmp_path):
    import shutil
    root = tmp_path / "ok"
    shutil.copytree(FX / "ok", root)
    (root / "auto-list/state/last_check.json").write_text("[1]", encoding="utf-8")
    text, problems = sh.build_report(root)
    assert any("last_check" in p for p in problems)
    assert "last auto-list check" not in text
    proc = subprocess.run([sys.executable, str(HERE / "shop_health.py"), "--root", str(root)],
                          capture_output=True, text=True)
    assert proc.returncode == 1
    assert "Traceback" not in proc.stderr
