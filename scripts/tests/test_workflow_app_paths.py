"""App CI must also run when shared pricing or the held vector file changes."""
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
WORKFLOWS = (
    ROOT / ".github" / "workflows" / "sassy-closet.yml",
    ROOT / ".github" / "workflows" / "sassy-closet-shop.yml",
)
NEEDED = (
    '"shared/**"',
    '"scripts/testdata/held-never-list-vectors.json"',
)


def _block(text: str, start: str, end: str) -> str:
    i = text.index(start)
    return text[i:text.index(end, i + len(start))]


def test_app_workflows_run_for_shared_and_held_vectors():
    for path in WORKFLOWS:
        text = path.read_text(encoding="utf-8")
        push = _block(text, "\n  push:\n", "\n  pull_request:\n")
        pull = _block(text, "\n  pull_request:\n", "\njobs:\n")
        for block_name, block in (("push", push), ("pull_request", pull)):
            for needle in NEEDED:
                assert needle in block, f"{path.name} {block_name} missing {needle}"
