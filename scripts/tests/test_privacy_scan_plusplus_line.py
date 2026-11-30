"""DD-W: an added line whose text starts with `++ ` must be scanned, not taken for a file header.

The source holds no literal yen sign (this file is not allowlisted). Planted text is
`Z99 price ` plus U+00A5 plus a number, which the yen rule matches.
"""
import subprocess
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import privacy_scan as ps  # noqa: E402

SCRIPT = Path(__file__).resolve().parents[1] / "privacy_scan.py"
YEN = "\u00a5"


def _scan(diff: str):
    ps.ACTIVE.clear()
    ps.ACTIVE.update(ps.RULES)
    return ps.scan_diff_text(diff, [])


def _planted(amount: str) -> str:
    return f"Z99 price {YEN}{amount}"


def test_added_plusplus_line_is_scanned():
    diff = (
        "diff --git a/n.md b/n.md\n"
        "--- /dev/null\n"
        "+++ b/n.md\n"
        "@@ -0,0 +1 @@\n"
        f"+++ {_planted('12')}\n"
    )
    hits = _scan(diff)
    assert [(h.path, h.line, h.rule) for h in hits] == [("n.md", 1, "yen")]


def test_removed_dashdash_then_added_plusplus_in_hunk():
    diff = (
        "diff --git a/n.md b/n.md\n"
        "--- a/n.md\n"
        "+++ b/n.md\n"
        "@@ -1 +1 @@\n"
        "--- old\n"
        f"+++ {_planted('12')}\n"
    )
    hits = [h for h in _scan(diff) if h.rule == "yen"]
    assert [(h.path, h.line, h.rule) for h in hits] == [("n.md", 1, "yen")]


def test_later_lines_keep_their_file():
    diff = (
        "diff --git a/n.md b/n.md\n"
        "--- a/n.md\n"
        "+++ b/n.md\n"
        "@@ -1 +1,2 @@\n"
        f"+++ {_planted('12')}\n"
        f"+{_planted('13')}\n"
    )
    hits = [h for h in _scan(diff) if h.rule == "yen"]
    assert [(h.path, h.line, h.rule) for h in hits] == [
        ("n.md", 1, "yen"),
        ("n.md", 2, "yen"),
    ]


def test_real_headers_still_switch_file():
    diff = (
        "diff --git a/a.md b/a.md\n"
        "--- a/a.md\n"
        "+++ b/a.md\n"
        "@@ -1 +1 @@\n"
        f"+{_planted('12')}\n"
        "diff --git a/b.md b/b.md\n"
        "--- /dev/null\n"
        "+++ b/b.md\n"
        "@@ -0,0 +1 @@\n"
        f"+{_planted('13')}\n"
    )
    hits = [h for h in _scan(diff) if h.rule == "yen"]
    assert [(h.path, h.rule) for h in hits] == [("a.md", "yen"), ("b.md", "yen")]


def test_deleted_file_header_has_no_path():
    diff = (
        "--- a/x\n"
        "+++ /dev/null\n"
        "@@ -1 +0,0 @@\n"
        f"-{_planted('12')}\n"
    )
    assert _scan(diff) == []


def test_cli_git_diff_catches_plusplus_line(tmp_path):
    g = lambda *a: subprocess.run(["git", "-C", str(tmp_path), *a], check=True, capture_output=True)
    g("init", "-q")
    g("config", "user.email", "t@t.t")
    g("config", "user.name", "t")
    (tmp_path / "f.md").write_text("old line\n", encoding="utf-8")
    g("add", ".")
    g("commit", "-qm", "a")
    (tmp_path / "f.md").write_text(f"old line\n++ {_planted('12')}\n", encoding="utf-8")
    g("commit", "-qam", "b")
    r = subprocess.run(
        [sys.executable, str(SCRIPT), "--no-allowlist", "--repo", str(tmp_path), "--git-diff", "HEAD~1..HEAD"],
        capture_output=True,
        text=True,
    )
    assert r.returncode == 1
