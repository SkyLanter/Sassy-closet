"""DD-V: hard_recheck privacy step also scans uncommitted tracked changes.

The commit range covers commits only. A private line still in the working tree
(staged or unstaged) must fail the privacy step.
Untracked, non-ignored files are scanned too (SP-3); symlinks are skipped.
An untracked file must be scanned as a new-file diff so the allowlist and the
log use the repo-relative path (DD-AI).
"""
from __future__ import annotations

import json
import os
import shutil
import stat
import subprocess
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[2]
SCRIPT = ROOT / "scripts" / "hard_recheck.sh"
PRIVACY = ROOT / "scripts" / "privacy_scan.py"
YEN = "\u00a5"


def _x(path: Path, body: str) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(body, encoding="utf-8")
    path.chmod(path.stat().st_mode | stat.S_IXUSR | stat.S_IXGRP | stat.S_IXOTH)


def _git(repo: Path, *args: str) -> str:
    return subprocess.run(["git", *args], cwd=repo, check=True, capture_output=True, text=True,
                          env={**os.environ, "GIT_AUTHOR_NAME": "t", "GIT_AUTHOR_EMAIL": "t@t",
                               "GIT_COMMITTER_NAME": "t", "GIT_COMMITTER_EMAIL": "t@t"}).stdout.strip()


@pytest.fixture
def fake(tmp_path: Path):
    repo = tmp_path / "repo"
    (repo / "scripts").mkdir(parents=True)
    shutil.copy(SCRIPT, repo / "scripts" / "hard_recheck.sh")
    _x(repo / "scripts" / "run_tests.sh",
       '#!/usr/bin/env bash\nif [ -f "$(dirname "$0")/../FAIL_PYTEST" ]; then echo "== 2 failed, 8 passed, 1 skipped in 0.1s =="; exit 1; fi\n'
       'echo "== 10 passed, 1 skipped in 0.1s =="\n')
    shutil.copy(PRIVACY, repo / "scripts" / "privacy_scan.py")
    (repo / "data").mkdir()
    (repo / "data" / "held.json").write_text('{"heldIncomplete": ["K93"], "neverList": []}\n')
    (repo / ".gitignore").write_text("out/\nnode_modules/\n")
    for app in ("sassy-closet", "sassy-closet-shop"):
        (repo / app).mkdir()
        (repo / app / "package.json").write_text('{"name": "x"}\n')
        (repo / app / "node_modules").mkdir()
    shim = tmp_path / "bin"
    _x(shim / "npm", '#!/usr/bin/env bash\necho "# tests 5"\necho "# pass 5"\necho "# fail 0"\necho "# skipped 0"\n')
    _x(shim / "npx", '#!/usr/bin/env bash\nexit 0\n')
    _git(repo, "init", "-q", "-b", "main")
    _git(repo, "add", "-A")
    _git(repo, "commit", "-qm", "base")
    base = _git(repo, "rev-parse", "HEAD")
    env = {**os.environ, "PATH": f"{shim}:{os.environ['PATH']}", "HARD_RECHECK_PYTHON": "python3"}
    return repo, base, env


def run(repo: Path, base: str, env: dict, *args: str) -> subprocess.CompletedProcess:
    return subprocess.run(["bash", str(repo / "scripts" / "hard_recheck.sh"), "--base", base, *args],
                          cwd="/", env=env, capture_output=True, text=True, timeout=120)


def latest(repo: Path) -> Path:
    return sorted((repo / "out" / "recheck").iterdir())[-1]


def _planted() -> str:
    return f"Z99 price {YEN}12\n"


def _status(repo: Path, base: str, env: dict):
    proc = run(repo, base, env, "--json")
    doc = json.loads((latest(repo) / "summary.json").read_text(encoding="utf-8"))
    by = {step["step"]: step for step in doc["steps"]}
    return proc, by


def _commit_clean_notes(repo: Path) -> None:
    (repo / "notes.md").write_text("clean notes\n", encoding="utf-8")
    _git(repo, "add", "notes.md")
    _git(repo, "commit", "-qm", "notes")


def test_unstaged_private_line_fails_privacy(fake):
    repo, base, env = fake
    _commit_clean_notes(repo)
    (repo / "notes.md").write_text(_planted(), encoding="utf-8")
    proc, by = _status(repo, base, env)
    assert by["privacy"]["status"] == "FAIL"
    assert proc.returncode != 0
    assert "HARD RECHECK: FAIL" in proc.stdout


def test_staged_private_line_fails_privacy(fake):
    repo, base, env = fake
    _commit_clean_notes(repo)
    (repo / "notes.md").write_text(_planted(), encoding="utf-8")
    _git(repo, "add", "notes.md")
    proc, by = _status(repo, base, env)
    assert by["privacy"]["status"] == "FAIL"
    assert proc.returncode != 0
    assert "HARD RECHECK: FAIL" in proc.stdout


def test_clean_tree_privacy_passes(fake):
    repo, base, env = fake
    proc, by = _status(repo, base, env)
    assert by["privacy"]["status"] == "PASS"
    assert proc.returncode == 0, proc.stdout + proc.stderr
    assert "HARD RECHECK: PASS" in proc.stdout


def test_committed_private_line_still_fails(fake):
    repo, base, env = fake
    (repo / "notes.md").write_text(_planted(), encoding="utf-8")
    _git(repo, "add", "notes.md")
    _git(repo, "commit", "-qm", "notes")
    proc, by = _status(repo, base, env)
    assert by["privacy"]["status"] == "FAIL"
    assert proc.returncode != 0
    assert "HARD RECHECK: FAIL" in proc.stdout


def test_uncommitted_diff_file_not_left_behind(fake):
    repo, base, env = fake
    _commit_clean_notes(repo)
    (repo / "notes.md").write_text(_planted(), encoding="utf-8")
    proc, by = _status(repo, base, env)
    assert by["privacy"]["status"] == "FAIL"
    assert proc.returncode != 0
    assert not (latest(repo) / "uncommitted.diff").exists()


@pytest.mark.parametrize("name", ["extra.md", "-dash.md", "sub dir/new notes.md"])
def test_untracked_private_file_fails_privacy(fake, name):
    repo, base, env = fake
    p = repo / name
    p.parent.mkdir(parents=True, exist_ok=True)
    p.write_text(_planted(), encoding="utf-8")
    proc, by = _status(repo, base, env)
    assert by["privacy"]["status"] == "FAIL"
    assert by["working-tree"]["status"] == "WARN"
    assert proc.returncode != 0
    assert "HARD RECHECK: FAIL" in proc.stdout
    # a real hit on this file, not a usage error (e.g. "-dash.md" read as an option)
    log = (latest(repo) / "privacy.log").read_text(encoding="utf-8")
    assert "HIT(S)" in log and Path(name).name in log, log


def test_ignored_private_file_is_not_scanned(fake):
    repo, base, env = fake
    (repo / "sassy-closet" / "node_modules" / "vendored.md").write_text(_planted(), encoding="utf-8")
    proc, by = _status(repo, base, env)
    assert by["privacy"]["status"] == "PASS"
    assert proc.returncode == 0, proc.stdout + proc.stderr


def test_clean_untracked_file_stays_pass(fake):
    repo, base, env = fake
    (repo / "extra.md").write_text("clean notes\n", encoding="utf-8")
    proc, by = _status(repo, base, env)
    assert by["privacy"]["status"] == "PASS"
    assert by["working-tree"]["status"] == "WARN"
    assert proc.returncode == 0, proc.stdout + proc.stderr


def test_untracked_node_modules_link_is_not_scanned(fake, tmp_path):
    repo, base, env = fake
    pkg = tmp_path / "pkg"            # outside the repo, like a shared node_modules
    pkg.mkdir()
    (pkg / "vendored.md").write_text(_planted(), encoding="utf-8")
    (repo / "node_modules").symlink_to(pkg, target_is_directory=True)
    # the trap is real: git lists the link as untracked, not ignored
    assert "node_modules" in _git(repo, "ls-files", "--others", "--exclude-standard").splitlines()
    proc, by = _status(repo, base, env)
    assert by["privacy"]["status"] == "PASS"
    assert by["working-tree"]["status"] == "PASS"
    assert proc.returncode == 0, proc.stdout + proc.stderr


def test_allowlisted_untracked_test_new_is_clean(fake):
    """Allowlisted untracked scripts/tests/test_new.py is PASS/CLEAN (DD-AI 1)."""
    repo, base, env = fake
    (repo / "data" / "privacy-allowlist.json").write_text(
        '[{"path": "scripts/tests/test_new.py", "reason": "Synthetic test file; planted values only."}]\n',
        encoding="utf-8",
    )
    _git(repo, "add", "data/privacy-allowlist.json")
    _git(repo, "commit", "-qm", "allow")
    p = repo / "scripts" / "tests" / "test_new.py"
    p.parent.mkdir(parents=True, exist_ok=True)
    p.write_text(_planted(), encoding="utf-8")
    proc, by = _status(repo, base, env)
    log = (latest(repo) / "privacy.log").read_text(encoding="utf-8")
    assert by["privacy"]["status"] == "PASS", log
    assert "CLEAN" in log
    assert proc.returncode == 0, proc.stdout + proc.stderr
    assert "HARD RECHECK: PASS" in proc.stdout


def test_untracked_nested_path_is_logged_in_full(fake):
    """Planted untracked sub/dir/name.md FAILs with the repo path in privacy.log (DD-AI 2)."""
    repo, base, env = fake
    name = "sub/dir/name.md"
    p = repo / name
    p.parent.mkdir(parents=True, exist_ok=True)
    p.write_text(_planted(), encoding="utf-8")
    proc, by = _status(repo, base, env)
    log = (latest(repo) / "privacy.log").read_text(encoding="utf-8")
    assert by["privacy"]["status"] == "FAIL"
    assert "sub/dir/name.md" in log, log
    assert proc.returncode != 0
    assert "HARD RECHECK: FAIL" in proc.stdout


def test_oversized_clean_untracked_plus_planted_fails(fake):
    """A clean untracked file over 5 MiB plus a planted file FAILs (DD-AI 3)."""
    repo, base, env = fake
    (repo / "bulk.txt").write_bytes(b"a" * (5 * 1024 * 1024 + 1))
    (repo / "planted.md").write_text(_planted(), encoding="utf-8")
    proc, by = _status(repo, base, env)
    assert by["privacy"]["status"] == "FAIL"
    assert proc.returncode != 0
    assert "HARD RECHECK: FAIL" in proc.stdout


def test_untracked_binary_stays_pass(fake):
    """An untracked binary is not a privacy hit (DD-AI 4)."""
    repo, base, env = fake
    (repo / "blob.bin").write_bytes(b"\x00\x01\x02binary")
    proc, by = _status(repo, base, env)
    log = (latest(repo) / "privacy.log").read_text(encoding="utf-8")
    assert by["privacy"]["status"] == "PASS", log
    assert "CLEAN" in log
    assert proc.returncode == 0, proc.stdout + proc.stderr
    assert "HARD RECHECK: PASS" in proc.stdout


def test_unstaged_non_ascii_path_under_archive_fails_privacy(fake):
    """A non-ASCII tracked path must reach privacy_scan, not die as a quoted string.

    git quotes non-ASCII paths unless core.quotepath=false, and privacy_scan can
    then only see "b/out/archive/341..." octal, so archive_path and the allowlist
    never match and the file passes silently. The file is already committed, so
    only the working-tree diff can see it.
    """
    repo, base, env = fake
    name = "out/archive/\u1ea3nh.bin"
    p = repo / name
    p.parent.mkdir(parents=True, exist_ok=True)
    p.write_bytes(b"\x00\x01bin")
    _git(repo, "add", "-f", name)          # out/ is gitignored
    _git(repo, "commit", "-qm", "bin")
    head = _git(repo, "rev-parse", "HEAD")  # base..HEAD is empty: only the tree is scanned
    p.write_bytes(b"\x00\x01bin2")
    # pin git's default quoting repo-locally; system/global config must not decide the case
    _git(repo, "config", "core.quotepath", "true")
    proc, by = _status(repo, head, env)
    log = (latest(repo) / "privacy.log").read_text(encoding="utf-8")
    assert by["privacy"]["status"] == "FAIL", log
    assert "archive_path" in log, log
    assert proc.returncode != 0
    assert "HARD RECHECK: FAIL" in proc.stdout
