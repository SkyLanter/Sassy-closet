"""held_mas must fail closed when the held file cannot build a list.

A missing, empty, or invalid held.json used to print nothing and exit 0, so
the held-404 smokes passed with nothing to check. These cases use temp files.
The real data/held.json is only read.
"""

from __future__ import annotations

import json
import subprocess
import sys
from pathlib import Path

from held_policy import load_held_policy

ROOT = Path(__file__).resolve().parents[2]
SCRIPT = ROOT / "scripts" / "held_mas.py"
HELD = ROOT / "data" / "held.json"


def _run(
    held_path: Path | None = None,
    env_extra: dict[str, str] | None = None,
) -> subprocess.CompletedProcess[str]:
    env = {"PATH": "/usr/bin:/bin"}
    if env_extra:
        env.update(env_extra)
    cmd = [sys.executable, str(SCRIPT)]
    if held_path is not None:
        cmd.append(str(held_path))
    return subprocess.run(cmd, capture_output=True, text=True, env=env, cwd=ROOT)


def _write(tmp_path: Path, payload: object) -> Path:
    path = tmp_path / "held.json"
    path.write_text(json.dumps(payload), encoding="utf-8")
    return path


def test_empty_object_exits_1(tmp_path: Path) -> None:
    result = _run(_write(tmp_path, {}))
    assert result.returncode == 1
    assert result.stdout == ""


def test_empty_held_incomplete_exits_1(tmp_path: Path) -> None:
    result = _run(_write(tmp_path, {"heldIncomplete": []}))
    assert result.returncode == 1
    assert result.stdout == ""


def test_invalid_code_exits_1(tmp_path: Path) -> None:
    result = _run(_write(tmp_path, {"heldIncomplete": ["S14", "bad!"]}))
    assert result.returncode == 1
    assert result.stdout == ""


def test_normalises_held_and_appends_never_list(tmp_path: Path) -> None:
    payload = {"heldIncomplete": ["s14", "A024"], "neverList": ["K06"]}
    result = _run(_write(tmp_path, payload))
    assert result.returncode == 0, result.stderr
    assert result.stdout == "S14 A24 K06\n"


def test_overlap_exits_1(tmp_path: Path) -> None:
    payload = {"heldIncomplete": ["S14"], "neverList": ["S14"]}
    result = _run(_write(tmp_path, payload))
    assert result.returncode == 1
    assert result.stdout == ""


def test_override_spaces_unchanged() -> None:
    result = _run(env_extra={"HELD_MAS": "S14 A24"})
    assert result.returncode == 0, result.stderr
    assert result.stdout == "S14 A24\n"


def test_override_comma_exits_1() -> None:
    result = _run(env_extra={"HELD_MAS": "S14,A24"})
    assert result.returncode == 1
    assert result.stdout == ""
    assert "invalid mã" in result.stderr


def test_real_held_json_matches_policy_and_is_byte_identical() -> None:
    before = HELD.read_bytes()
    result = _run()
    after = HELD.read_bytes()
    assert after == before
    assert result.returncode == 0, result.stderr
    codes = result.stdout.split()
    policy = load_held_policy(HELD)
    expected = list(policy.held) + [code for code in policy.never_list if code not in policy.held]
    assert codes
    assert codes == expected
    assert "S06" not in codes
