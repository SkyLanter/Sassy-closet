from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
RUN = (ROOT / "scripts" / "run_tests.sh").read_text()


def test_run_tests_also_runs_local_tools():
    assert "pytest" in RUN and "out/local-tools" in RUN
    # local tools first, so the main suite's summary stays the last line in the log
    assert RUN.index("out/local-tools") < RUN.index('"$@"')


def test_run_tests_fails_when_either_pass_fails():
    assert '[ "$rc" = 0 ] || exit "$rc"' in RUN
    assert 'exit "$rc_local"' in RUN


def test_pytest_ini_still_skips_local_tools():
    # same-named test modules and conftest.py in both dirs: adding it to testpaths breaks collection
    ini = (ROOT / "pytest.ini").read_text()
    assert "testpaths = scripts/tests excel-kit/tests" in ini
