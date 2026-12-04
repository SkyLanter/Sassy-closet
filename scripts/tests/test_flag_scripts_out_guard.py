"""Flag scripts: report-write errors exit 2, reserved --out and //host paths are refused."""

from __future__ import annotations

import io
from contextlib import redirect_stderr, redirect_stdout
from pathlib import Path

import pytest

import http_shop_link_flags
import intake_photo_flags
import intake_shop_link_flags
import space_newline_shop_link_flags

ROOT = Path(__file__).resolve().parents[2]
FIXTURES = Path(__file__).resolve().parent / "fixtures"
HELD = ROOT / "data" / "held.json"
HELD_BYTES = HELD.read_bytes()
WORKFLOW = ROOT / ".github" / "workflows" / "dataset-checks.yml"

# module, clean fixture, flagged fixture, report stem
SCRIPTS = [
    (intake_photo_flags, "intake_photos_clean.json", "intake_photos_gaps.json", "intake-photo-flags"),
    (intake_shop_link_flags, "intake_shop_links_clean.json", "intake_shop_links_gaps.json", "intake-shop-link-flags"),
    (http_shop_link_flags, "shop_link_https_clean.json", "shop_link_https_http.json", "http-shop-link-flags"),
    (
        space_newline_shop_link_flags,
        "shop_link_space_clean.json",
        "shop_link_space_newline.json",
        "space-newline-shop-link-flags",
    ),
]
IDS = [module.__name__ for module, *_ in SCRIPTS]


def _run(module, argv: list[str]) -> tuple[int, str, str]:
    out = io.StringIO()
    err = io.StringIO()
    with redirect_stdout(out), redirect_stderr(err):
        code = module.main(argv)
    return code, out.getvalue(), err.getvalue()


def _no_write(monkeypatch: pytest.MonkeyPatch, module) -> None:
    def refuse(*_args, **_kwargs):
        raise AssertionError("write_report must not run for a refused path")

    monkeypatch.setattr(module, "write_report", refuse)


@pytest.mark.parametrize(("module", "clean", "gaps", "stem"), SCRIPTS, ids=IDS)
def test_out_on_a_regular_file_exits_2_without_traceback(module, clean, gaps, stem, tmp_path: Path) -> None:
    blocker = tmp_path / "not-a-dir"
    blocker.write_text("keep", encoding="utf-8")
    code, stdout, err = _run(module, ["--fixture", str(FIXTURES / clean), "--out", str(blocker)])
    assert code == 2
    assert err.strip() != ""
    assert "Traceback" not in err
    assert "report:" not in stdout
    assert blocker.read_text(encoding="utf-8") == "keep"


@pytest.mark.parametrize(("module", "clean", "gaps", "stem"), SCRIPTS, ids=IDS)
def test_report_parent_on_a_regular_file_exits_2(module, clean, gaps, stem, tmp_path: Path) -> None:
    blocker = tmp_path / "file"
    blocker.write_text("keep", encoding="utf-8")
    code, _stdout, err = _run(module, ["--fixture", str(FIXTURES / clean), "--out", str(blocker / "out")])
    assert code == 2
    assert "Traceback" not in err
    assert blocker.read_text(encoding="utf-8") == "keep"


@pytest.mark.parametrize(("module", "clean", "gaps", "stem"), SCRIPTS, ids=IDS)
def test_clean_and_flagged_exit_codes_unchanged(module, clean, gaps, stem, tmp_path: Path) -> None:
    clean_out = tmp_path / "clean"
    code, _stdout, err = _run(module, ["--fixture", str(FIXTURES / clean), "--out", str(clean_out)])
    assert code == 0, err
    assert (clean_out / f"{stem}.md").is_file()
    assert (clean_out / f"{stem}.json").is_file()
    gaps_out = tmp_path / "gaps"
    code, _stdout, err = _run(module, ["--fixture", str(FIXTURES / gaps), "--out", str(gaps_out)])
    assert code == 1, err
    assert (gaps_out / f"{stem}.md").is_file()
    assert (gaps_out / f"{stem}.json").is_file()
    assert HELD.read_bytes() == HELD_BYTES


@pytest.mark.parametrize(("module", "clean", "gaps", "stem"), SCRIPTS, ids=IDS)
def test_double_slash_fixture_is_refused(module, clean, gaps, stem, tmp_path: Path, monkeypatch) -> None:
    _no_write(monkeypatch, module)
    out = tmp_path / "out"
    code, _stdout, _err = _run(module, ["--fixture", "//host/x", "--out", str(out)])
    assert code == 2
    assert not out.exists()
    # "//" + an absolute path names a real file on POSIX; it must still be refused.
    real = FIXTURES / clean
    doubled = "/" + str(real)
    assert doubled.startswith("//")
    code, _stdout, _err = _run(module, ["--fixture", doubled, "--out", str(out)])
    assert code == 2
    assert not out.exists()


@pytest.mark.parametrize(("module", "clean", "gaps", "stem"), SCRIPTS, ids=IDS)
def test_double_slash_out_is_refused(module, clean, gaps, stem, tmp_path: Path, monkeypatch) -> None:
    _no_write(monkeypatch, module)
    out = tmp_path / "out"
    code, _stdout, _err = _run(module, ["--fixture", str(FIXTURES / clean), "--out", "/" + str(out)])
    assert code == 2
    assert not out.exists()


@pytest.mark.parametrize(
    ("module", "clean", "gaps", "stem"),
    SCRIPTS[:2],
    ids=IDS[:2],
)
def test_intake_scripts_refuse_reserved_out(module, clean, gaps, stem, monkeypatch) -> None:
    _no_write(monkeypatch, module)
    unique = f"out-guard-{module.__name__}-probe"
    targets = [
        ROOT / "data",
        ROOT / "data" / unique,
        ROOT / "sassy-closet-shop" / "data",
        ROOT / "sassy-closet" / "data",
        ROOT / "sassy-closet" / "data" / unique,
    ]
    for target in targets:
        code, _stdout, err = _run(module, ["--fixture", str(FIXTURES / clean), "--out", str(target)])
        assert code == 2, target
        assert "reserved" in err
    assert not (ROOT / "data" / unique).exists()
    assert not (ROOT / "data" / f"{stem}.md").exists()
    assert not (ROOT / "sassy-closet" / "data" / unique).exists()
    assert HELD.read_bytes() == HELD_BYTES


@pytest.mark.parametrize(("module", "clean", "gaps", "stem"), SCRIPTS[:2], ids=IDS[:2])
def test_intake_scripts_refuse_out_equal_to_fixture(module, clean, gaps, stem, tmp_path: Path, monkeypatch) -> None:
    _no_write(monkeypatch, module)
    fixture = tmp_path / "fixture.json"
    fixture.write_bytes((FIXTURES / clean).read_bytes())
    before = fixture.read_bytes()
    code, _stdout, err = _run(module, ["--fixture", str(fixture), "--out", str(fixture)])
    assert code == 2
    assert "reserved" in err
    assert fixture.read_bytes() == before


@pytest.mark.parametrize(("module", "clean", "gaps", "stem"), SCRIPTS[2:], ids=IDS[2:])
def test_link_scripts_refuse_sassy_closet_data(module, clean, gaps, stem, monkeypatch) -> None:
    _no_write(monkeypatch, module)
    unique = f"out-guard-{module.__name__}-probe"
    folder = ROOT / "sassy-closet" / "data"
    for target in (folder, folder / unique):
        code, _stdout, err = _run(module, ["--fixture", str(FIXTURES / clean), "--out", str(target)])
        assert code == 2, target
        assert "fixtures only" in err
        code, _stdout, err = _run(module, ["--fixture", str(target), "--out", str(ROOT / "out")])
        assert code == 2, target
        assert "fixtures only" in err
    assert not (folder / unique).exists()
    assert not (folder / f"{stem}.md").exists()


def test_ci_still_runs_clean_fixtures_into_out() -> None:
    text = WORKFLOW.read_text(encoding="utf-8")
    for script, fixture in (
        ("intake_shop_link_flags.py", "intake_shop_links_clean.json"),
        ("http_shop_link_flags.py", "shop_link_https_clean.json"),
        ("space_newline_shop_link_flags.py", "shop_link_space_clean.json"),
    ):
        assert f"python scripts/{script} --fixture scripts/tests/fixtures/{fixture} --out out" in text
