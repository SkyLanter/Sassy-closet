"""run_tests.sh must also run out/local-tools, and must fail when either pass fails."""
import shutil
import subprocess
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
RUN = (ROOT / "scripts" / "run_tests.sh").read_text()


def _fake_repo(tmp_path, local_rc, main_rc):
    """A throwaway repo holding run_tests.sh and a python stub that just records its args."""
    (tmp_path / "scripts").mkdir()
    shutil.copy(ROOT / "scripts" / "run_tests.sh", tmp_path / "scripts" / "run_tests.sh")
    (tmp_path / "out" / "local-tools").mkdir(parents=True)
    log = tmp_path / "calls.log"
    stub = tmp_path / "python-stub"
    stub.write_text(
        "#!/usr/bin/env bash\n"
        'echo "$@" >> "' + str(log) + '"\n'
        'case "$*" in\n'
        "  *out/local-tools*) exit " + str(local_rc) + " ;;\n"
        "  *) exit " + str(main_rc) + " ;;\n"
        "esac\n"
    )
    stub.chmod(0o755)
    return log, stub


def _run(tmp_path, stub, *args):
    return subprocess.run(
        ["bash", str(tmp_path / "scripts" / "run_tests.sh"), *args],
        env={"PATH": "/usr/bin:/bin", "PYTHON": str(stub)},
        capture_output=True, text=True, timeout=60,
    )


def test_local_tools_run_first_and_both_pass_exits_zero(tmp_path):
    log, stub = _fake_repo(tmp_path, local_rc=0, main_rc=0)
    r = _run(tmp_path, stub, "-q")
    assert r.returncode == 0, r.stderr
    calls = log.read_text().splitlines()
    assert len(calls) == 2
    assert "out/local-tools" in calls[0]
    assert "out/local-tools" not in calls[1]
    assert "junit" in r.stdout.lower() or "junit:" in r.stdout
    assert "junit-local-tools" in r.stdout


def test_a_failing_local_tools_pass_fails_the_script(tmp_path):
    log, stub = _fake_repo(tmp_path, local_rc=1, main_rc=0)
    r = _run(tmp_path, stub, "-q")
    assert r.returncode == 1, r.stdout + r.stderr


def test_a_failing_main_pass_fails_the_script(tmp_path):
    log, stub = _fake_repo(tmp_path, local_rc=0, main_rc=2)
    r = _run(tmp_path, stub, "-q")
    assert r.returncode == 2, r.stdout + r.stderr


def test_pytest_ini_still_skips_local_tools():
    # same-named test modules and conftest.py in both dirs: adding it to testpaths breaks collection
    ini = (ROOT / "pytest.ini").read_text()
    assert "testpaths = scripts/tests excel-kit/tests" in ini
