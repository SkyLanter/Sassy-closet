"""Piece 32: privacy_scan tests. All data below is synthetic (Z99 mã, 555 numbers, example links)."""
import io
import json
import os
import subprocess
import sys
import tarfile
from pathlib import Path

import pytest

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import privacy_scan as ps  # noqa: E402

SCRIPT = Path(__file__).resolve().parents[1] / "privacy_scan.py"


def rules(text, rel="x.md", allow=()):
    ps.ACTIVE.clear(); ps.ACTIVE.update(ps.RULES)
    return sorted({h.rule for h in ps.scan_text(rel, text, list(allow))})


@pytest.mark.parametrize("line,rule", [
    ("Cost ¥12 for Z99", "yen"),
    ("price 42 CNY", "cny"),
    ('{"intake_cny": 77.5}', "intake_cny"),
    ("see https://item.taobao.com/item.htm?id=12345", "taobao"),
    ("link e.tb.cn/h.abc", "tb_cn"),
    ("https://detail.1688.com/offer/1.html", "1688"),
    ('"supplier": "shop zzz"', "supplier"),
    ("call +84 912 345 678", "phone"),
    ("call (555) 010-0199", "phone"),
    ("mail zz.buyer@example.com", "email"),
    ("Z99 $ cost 1.23 labeled CNY", "cost"),
])
def test_each_rule_fires(line, rule):
    assert rule in rules(line)


@pytest.mark.parametrize("line", [
    "the intake_cny field is read here",           # bare field name in code
    "Taobao sign-in is Boss-only",                  # prose
    "@pytest.mark.parametrize('a', [1])",           # decorator, not an email
    "no_usd_cost: 3 mã: Z97, Z98, Z99",             # counts, not costs
    "save refuses an S12 CNY sell",                 # mã code next to CNY
    "commit d70c01d at 2026-10-21T09:06Z, 178 tests",
    "Giá $25",
])
def test_no_false_positive(line):
    assert rules(line) == []


def test_strict_flags_bare_words():
    ps.ACTIVE.clear(); ps.ACTIVE.update(ps.RULES); ps.ACTIVE.update(ps.STRICT_RULES)
    got = {h.rule for h in ps.scan_text("x", "Taobao intake_cny ¥", [])}
    assert {"taobao_word", "intake_cny_word", "yen_any"} <= got


def test_cost_table_rule_and_redaction():
    md = "| mã | ¥ | kg | landed | sell |\n|---|---|---|---|---|\n| Z99 | 88 | 0.3 | 15.5 | $25 |\n"
    assert "cost_table" in rules(md)
    out = ps.redact_text(md)
    assert "88" not in out and "15.5" not in out and "$25" in out and "0.3" in out
    assert rules(out) == []


def test_redact_json_stays_valid_and_clean():
    src = json.dumps({"rows": [{"ma": "Z99", "intake_cny": 88.0, "cost_usd": "12.5", "landed_usd": 15.1,
                                 "sourceLink": "https://item.taobao.com/item.htm?id=999", "live": 25}],
                      "info": ["cny: 5 mã: Z1, Z2"]}, indent=1)
    out = ps.redact_text(src)
    data = json.loads(out)
    row = data["rows"][0]
    assert row["intake_cny"] == row["cost_usd"] == row["landed_usd"] == "[redacted]"
    assert row["sourceLink"] == "[redacted-link]" and row["live"] == 25
    assert data["info"] == ["cny: 5 mã: Z1, Z2"]
    assert rules(out) == []


def test_redact_prose_pairs_and_formula():
    out = ps.redact_text("Z99: Cost ¥13 / $1.94. Z98 (¥14 / $2.08). note ceil((¥12 / 6.7 + $1 × 0.8) / 0.75) = ceil(4.56) = $31")
    for v in ("13 /", "1.94", "14 /", "2.08", "4.56", "¥12"):
        assert v not in out
    assert "$31" in out


def test_allowlist_scopes_by_path_and_rule(tmp_path):
    allow = [{"path": "scripts/tests/test_x.py", "rules": ["yen"], "reason": "synthetic"}]
    assert rules("¥5 a@b.co", "scripts/tests/test_x.py", allow) == ["email"]
    assert rules("¥5", "pkg/scripts/tests/test_x.py", allow) == []
    assert rules("¥5", "scripts/other.py", allow) == ["yen"]
    bad = tmp_path / "a.json"; bad.write_text(json.dumps([{"path": "x"}]))
    with pytest.raises(ValueError):
        ps.load_allowlist(str(bad))


def test_patch_files_scan_only_added_lines_with_inner_path():
    diff = ("--- a/scripts/tests/t.py\n+++ b/scripts/tests/t.py\n@@ -1,1 +1,2 @@\n-old ¥9\n+new ¥7\n"
            "--- a/data/real.json\n+++ b/data/real.json\n@@ -0,0 +1 @@\n+{\"intake_cny\": 50}\n")
    allow = [{"path": "scripts/tests/t.py", "reason": "synthetic"}]
    ps.ACTIVE.clear(); ps.ACTIVE.update(ps.RULES)
    hits = ps.scan_file_text("pieces/x/changes.patch", diff, allow)
    assert [(h.path, h.rule) for h in hits] == [("pieces/x/changes.patch::data/real.json", "intake_cny")]


def run(*args):
    return subprocess.run([sys.executable, str(SCRIPT), *args], capture_output=True, text=True)


def test_cli_exit_codes_dir_and_tgz(tmp_path):
    clean = tmp_path / "clean"; clean.mkdir(); (clean / "a.md").write_text("Giá $25 for Z99\n")
    dirty = tmp_path / "dirty"; dirty.mkdir(); (dirty / "p.json").write_text('{"intake_cny": 64}\n')
    (dirty / "bin.dat").write_bytes(b"\x00\x01" + "¥12".encode())
    assert run("--no-allowlist", str(clean)).returncode == 0
    r = run("--no-allowlist", str(dirty))
    assert r.returncode == 1 and "p.json" in r.stdout and "64" not in r.stdout  # value never echoed
    tgz = tmp_path / "b.tgz"
    with tarfile.open(tgz, "w:gz") as tf:
        tf.add(dirty, arcname="dirty")
    r = run("--no-allowlist", "--json", str(tgz))
    assert r.returncode == 1 and json.loads(r.stdout)["count"] == 1
    bak = tmp_path / "b.tgz.bak-20261021"; bak.write_bytes(tgz.read_bytes())
    assert run("--no-allowlist", str(bak)).returncode == 1  # archive detected by content, not name
    assert run().returncode == 2
    assert run(str(tmp_path / "missing")).returncode == 2
    assert run("--bogus").returncode == 2
    assert run("--git-diff", "nodots").returncode == 2


def test_cli_git_diff_added_lines(tmp_path):
    g = lambda *a: subprocess.run(["git", "-C", str(tmp_path), *a], check=True, capture_output=True)
    g("init", "-q"); g("config", "user.email", "t@t.t"); g("config", "user.name", "t")
    (tmp_path / "f.md").write_text("old line ¥10\n"); g("add", "."); g("commit", "-qm", "a")
    (tmp_path / "f.md").write_text("old line ¥10\nnew ok line\n"); g("commit", "-qam", "b")
    assert run("--no-allowlist", "--repo", str(tmp_path), "--git-diff", "HEAD~1..HEAD").returncode == 0
    (tmp_path / "f.md").write_text("old line ¥10\nnew ok line\nZ99 cost 12\n"); g("commit", "-qam", "c")
    assert run("--no-allowlist", "--repo", str(tmp_path), "--git-diff", "HEAD~1..HEAD").returncode == 1


def test_redact_cli_roundtrip(tmp_path):
    src = tmp_path / "s.md"; src.write_text("Z99 cost ¥88\n")
    dst = tmp_path / "o" / "s.md"
    assert run("--redact", str(src), str(dst)).returncode == 0
    assert "88" not in dst.read_text() and run("--no-allowlist", str(dst)).returncode == 0


def test_repo_allowlist_entries_have_reasons():
    entries = ps.load_allowlist(str(Path(__file__).resolve().parents[2] / "data" / "privacy-allowlist.json"))
    assert entries and all(e["reason"].strip() for e in entries)


def test_archive_binary_and_rename_are_hits(tmp_path):
    """A binary diff and a 100% rename into out/archive/ have no +++ line, but the path is still a hit."""
    binary = (
        "diff --git a/out/archive/2026-11-28/costs.xlsx b/out/archive/2026-11-28/costs.xlsx\n"
        "new file mode 100644\n"
        "index 0000000..1111111\n"
        "Binary files /dev/null and b/out/archive/2026-11-28/costs.xlsx differ\n"
    )
    rename = (
        "diff --git a/notes/costs.md b/out/archive/costs.md\n"
        "similarity index 100%\n"
        "rename from notes/costs.md\n"
        "rename to out/archive/costs.md\n"
    )
    text = (
        "diff --git a/out/archive/c.md b/out/archive/c.md\n"
        "--- /dev/null\n"
        "+++ b/out/archive/c.md\n"
        "@@ -0,0 +1 @@\n"
        "+hello\n"
    )
    for diff in (binary, rename, text):
        hits = ps.scan_diff_text(diff, [])
        assert [h.rule for h in hits if h.rule == "archive_path"] == ["archive_path"]
    folder = tmp_path / "out" / "archive"
    folder.mkdir(parents=True)
    (folder / "x.bin").write_bytes(b"\x00")
    hits = ps.scan_path(str(tmp_path), [])
    assert [h.rule for h in hits] == ["archive_path"]


# DD-AT. V is the only planted cost. Hit text must show the redacted form.
V = "98765.43"
TABLE = {
    "dash": "|---|---|---|",
    "left": "|:---|:---|:---|",
    "center": "|:---:|:---:|:---:|",
    "right": "|---:|---:|---:|",
}


def _table(sep: str) -> str:
    return f"| mã | ¥ | sell |\n{sep}\n| Z99 | {V} | $25 |\n"


def _diff(lines: list[str], path: str = "docs/x.md") -> str:
    body = "".join(f"+{line}\n" for line in lines)
    return (
        f"diff --git a/{path} b/{path}\n"
        "--- /dev/null\n"
        f"+++ b/{path}\n"
        f"@@ -0,0 +1,{len(lines)} @@\n"
        f"{body}"
    )


def _dhits(diff: str, allow=()):
    ps.ACTIVE.clear()
    ps.ACTIVE.update(ps.RULES)
    return ps.scan_diff_text(diff, list(allow))


def _cost(hits):
    return [h for h in hits if h.rule == "cost_table"]


@pytest.mark.parametrize("align", ["dash", "left", "center", "right"])
def test_aligned_separator_opens_table(align):
    """Every separator cell is checked, so :--- and :---: open the table too."""
    md = _table(TABLE[align])
    got = rules(md)
    assert "cost_table" in got
    ps.ACTIVE.clear()
    ps.ACTIVE.update(ps.RULES)
    out = ps.redact_text(md)
    assert "cost_table" not in rules(out)
    assert V not in out


def test_short_separator_does_not_open_table():
    """One dash per cell is not a separator, so the row never opens a cost table."""
    got = rules(_table("|-|-|-|"))
    assert "cost_table" not in got


@pytest.mark.parametrize("align", ["dash", "left"])
def test_git_diff_cost_table_across_added_lines(align):
    """--git-diff sees the header, separator, and body as three added lines."""
    hits = _cost(_dhits(_diff(_table(TABLE[align]).splitlines())))
    assert [(h.path, h.line) for h in hits] == [("docs/x.md", 3)]
    assert len(hits) == 1 and "#####.##" in hits[0].text and V not in hits[0].text


def test_git_diff_cost_table_after_plusplus_content_line():
    """An added '++' line is content. The table after it still belongs to the file."""
    lines = ["++ a note", *_table(TABLE["dash"]).splitlines()]
    hits = _cost(_dhits(_diff(lines)))
    assert [(h.path, h.line) for h in hits] == [("docs/x.md", 4)]
    assert "#####.##" in hits[0].text and V not in hits[0].text


def test_git_diff_cost_table_rows_never_join_hunks_files_or_context():
    """A full table in one hunk is a hit. Later rows must not borrow its header."""
    header, sep, body = _table(TABLE["dash"]).splitlines()
    diff = (
        "diff --git a/docs/a.md b/docs/a.md\n"
        "--- a/docs/a.md\n"
        "+++ b/docs/a.md\n"
        "@@ -0,0 +1,3 @@\n"
        f"+{header}\n"
        f"+{sep}\n"
        f"+{body}\n"
        "@@ -20,0 +20,2 @@\n"
        f"+{sep}\n"
        f"+{body}\n"
        "@@ -30,2 +32,3 @@\n"
        f"+{header}\n"
        f" {sep}\n"
        f"+{body}\n"
        "@@ -40,1 +44,3 @@\n"
        f"+{header}\n"
        f"-{body}\n"
        f"+{sep}\n"
        f"+{body}\n"
        "diff --git a/docs/b.md b/docs/b.md\n"
        "--- /dev/null\n"
        "+++ b/docs/b.md\n"
        "@@ -0,0 +1,2 @@\n"
        f"+{sep}\n"
        f"+{body}\n"
    )
    hits = _cost(_dhits(diff))
    assert [(h.path, h.line) for h in hits] == [("docs/a.md", 3)]
    assert "#####.##" in hits[0].text and V not in hits[0].text


def test_git_diff_cost_table_patch_file_and_allowlist():
    """A .patch is scanned as a diff. The inner path and the patch file can be allowlisted."""
    diff = _diff(_table(TABLE["dash"]).splitlines())
    ps.ACTIVE.clear()
    ps.ACTIVE.update(ps.RULES)
    hits = _cost(ps.scan_file_text("pieces/x/changes.patch", diff, []))
    assert [(h.path, h.line) for h in hits] == [("pieces/x/changes.patch::docs/x.md", 3)]
    assert "#####.##" in hits[0].text and V not in hits[0].text
    inner = [{"path": "docs/x.md", "reason": "synthetic"}]
    assert _cost(ps.scan_file_text("pieces/x/changes.patch", diff, inner)) == []
    outer = [{"path": "pieces/x/changes.patch", "reason": "synthetic"}]
    assert ps.scan_file_text("pieces/x/changes.patch", diff, outer) == []


@pytest.mark.parametrize("align", ["dash", "left"])
def test_cli_git_diff_flags_new_cost_table(tmp_path, align):
    """The hard-recheck privacy step is a --git-diff run, so a new cost table must fail it."""
    g = lambda *a: subprocess.run(["git", "-C", str(tmp_path), *a], check=True, capture_output=True)
    g("init", "-q")
    g("config", "user.email", "t@t.t")
    g("config", "user.name", "t")
    g("commit", "--allow-empty", "-qm", "a")
    (tmp_path / "doc.md").write_text(_table(TABLE[align]), encoding="utf-8")
    g("add", ".")
    g("commit", "-qm", "b")
    r = run("--no-allowlist", "--repo", str(tmp_path), "--git-diff", "HEAD~1..HEAD")
    assert r.returncode == 1
    assert "cost_table" in r.stdout and "#####.##" in r.stdout and V not in r.stdout


def test_oversize_dir_tar_and_single_file_are_hits(tmp_path):
    """A file over 5 MiB is an oversize hit in a directory, a tar, and as a single file."""
    d = tmp_path / "dir"
    d.mkdir()
    big = d / "big.txt"
    big.write_bytes(b"a" * (6 * 1024 * 1024))
    for target in (d, big):
        r = run("--no-allowlist", str(target))
        assert r.returncode == 1
        assert "oversize" in r.stdout and "big.txt" in r.stdout
        assert "file over 5 MiB was not scanned" in r.stdout
    tgz = tmp_path / "big.tgz"
    with tarfile.open(tgz, "w:gz") as tf:
        tf.add(big, arcname="nested/big.txt")
    r = run("--no-allowlist", str(tgz))
    assert r.returncode == 1
    assert "oversize" in r.stdout and "nested/big.txt" in r.stdout
    ps.ACTIVE.clear()
    ps.ACTIVE.update(ps.RULES)
    allow = [{"path": "big.txt", "rules": ["oversize"], "reason": "synthetic bulk"}]
    assert ps.scan_path(str(d), allow) == []


def test_single_binary_archive_file_is_hit(tmp_path):
    """A binary passed as one file still uses its real path, so out/archive/ is a hit."""
    p = tmp_path / "out" / "archive" / "x.bin"
    p.parent.mkdir(parents=True)
    p.write_bytes(b"\x00\x01")
    hits = ps.scan_path(str(p), [])
    assert [h.rule for h in hits] == ["archive_path"]
    assert "out/archive/" in hits[0].path


def test_single_file_hit_keeps_parent_dir(tmp_path):
    """A single-file scan reports the parent, not only the basename."""
    p = tmp_path / "sub" / "a.txt"
    p.parent.mkdir()
    p.write_text("mail zz.buyer@example.com\n", encoding="utf-8")
    ps.ACTIVE.clear()
    ps.ACTIVE.update(ps.RULES)
    hits = ps.scan_path(str(p), [])
    assert [(h.rule, h.path.endswith("sub/a.txt")) for h in hits] == [("email", True)]


def test_git_diff_non_ascii_path_is_scanned(tmp_path):
    """core.quotepath must not hide added lines in a non-ASCII path."""
    g = lambda *a: subprocess.run(["git", "-C", str(tmp_path), *a], check=True, capture_output=True)
    g("init", "-q")
    g("config", "user.email", "t@t.t")
    g("config", "user.name", "t")
    g("commit", "--allow-empty", "-qm", "a")
    folder = tmp_path / "ảnh"
    folder.mkdir()
    (folder / "ghi-chú.md").write_text("mail zz.buyer@example.com\n", encoding="utf-8")
    g("add", ".")
    g("commit", "-qm", "b")
    env = os.environ.copy()
    # This machine's git defaults quotepath off. Force the quoting default so the
    # scanner's own -c core.quotepath=false is what keeps the path readable.
    env["GIT_CONFIG_COUNT"] = "1"
    env["GIT_CONFIG_KEY_0"] = "core.quotePath"
    env["GIT_CONFIG_VALUE_0"] = "true"
    r = subprocess.run(
        [sys.executable, str(SCRIPT), "--no-allowlist", "--repo", str(tmp_path), "--git-diff", "HEAD~1..HEAD"],
        capture_output=True, text=True, env=env,
    )
    assert r.returncode == 1, r.stdout + r.stderr
    assert "ảnh/" in r.stdout
    assert "1 HIT(S)" in r.stdout


def test_suffix_privacy_scan_name_is_not_allowlisted(tmp_path):
    """Anchored self-entries must not exempt a different file that only ends the same way."""
    p = tmp_path / "evil_privacy_scan.py"
    p.write_text("mail zz.buyer@example.com\n", encoding="utf-8")
    root = Path(__file__).resolve().parents[2]
    allow = ps.load_allowlist(str(root / "data" / "privacy-allowlist.json"))
    ps.ACTIVE.clear()
    ps.ACTIVE.update(ps.RULES)
    hits = ps.scan_path(str(p), allow)
    assert [h.rule for h in hits] == ["email"]
    assert hits[0].path.endswith("evil_privacy_scan.py")


def test_scanner_and_allowlist_files_stay_clean():
    """The two anchored self-entries still cover the real files, including a bundle prefix."""
    root = Path(__file__).resolve().parents[2]
    allow = ps.load_allowlist(str(root / "data" / "privacy-allowlist.json"))
    assert ps.allowed("scripts/privacy_scan.py", "email", allow)
    assert ps.allowed("data/privacy-allowlist.json", "email", allow)
    assert ps.allowed("bundle/scripts/privacy_scan.py", "email", allow)
    assert ps.allowed("pending-draft-prs/data/privacy-allowlist.json", "cost", allow)
    assert not ps.allowed("evil_privacy_scan.py", "email", allow)
    r = run(str(root / "scripts" / "privacy_scan.py"), str(root / "data" / "privacy-allowlist.json"))
    assert r.returncode == 0, r.stdout + r.stderr
    assert "CLEAN" in r.stdout


def test_git_diff_allowlisted_addition_is_clean(tmp_path):
    """--git-diff stays CLEAN for an allowlisted addition, with no remote ref."""
    g = lambda *a: subprocess.run(["git", "-C", str(tmp_path), *a], check=True, capture_output=True)
    g("init", "-q")
    g("config", "user.email", "t@t.t")
    g("config", "user.name", "t")
    g("commit", "--allow-empty", "-qm", "a")
    (tmp_path / "notes.md").write_text("mail zz.buyer@example.com\n", encoding="utf-8")
    allow = tmp_path / "allow.json"
    allow.write_text(json.dumps([{"path": "notes.md", "reason": "synthetic"}]), encoding="utf-8")
    g("add", "notes.md")
    g("commit", "-qm", "b")
    r = run("--allowlist", str(allow), "--repo", str(tmp_path), "--git-diff", "HEAD~1..HEAD")
    assert r.returncode == 0, r.stdout + r.stderr
    assert "CLEAN" in r.stdout
