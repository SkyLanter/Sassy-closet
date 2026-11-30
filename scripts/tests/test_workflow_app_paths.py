"""App CI must also run when a file its tests read outside the app folder changes."""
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


INTAKE = ROOT / ".github" / "workflows" / "sassy-closet.yml"
SHOP = ROOT / ".github" / "workflows" / "sassy-closet-shop.yml"
# Both apps' gate-verdict-parity and ma-normalization-parity tests read these.
NEEDED_TESTDATA = (
    '"scripts/testdata/gate-verdict-fixtures.json"',
    '"scripts/testdata/ma-normalization-vectors.json"',
)
# sassy-closet/tests/held-incomplete.test.ts "docs and config lists" reads these.
NEEDED_INTAKE_ONLY = (
    '"README.md"',
    '"sassy-closet-shop/README.md"',
)
# sassy-closet-shop/tests/customer-admin-surface.test.ts "intake desk does not freeze hub USD" reads these.
NEEDED_SHOP_ONLY = (
    '"sassy-closet/lib/shop-catalog.ts"',
    '"sassy-closet/lib/shop-catalog-lock.ts"',
)


def _missing(path: Path, needles: tuple[str, ...]) -> list[str]:
    text = path.read_text(encoding="utf-8")
    push = _block(text, "\n  push:\n", "\n  pull_request:\n")
    pull = _block(text, "\n  pull_request:\n", "\njobs:\n")
    return [
        f"{path.name} {name} missing {needle}"
        for name, block in (("push", push), ("pull_request", pull))
        for needle in needles
        if needle not in block
    ]


def test_app_workflows_run_for_shared_parity_testdata():
    assert [m for p in WORKFLOWS for m in _missing(p, NEEDED_TESTDATA)] == []


def test_intake_workflow_runs_for_the_readmes_its_held_list_test_reads():
    assert _missing(INTAKE, NEEDED_INTAKE_ONLY) == []


def test_shop_workflow_runs_for_the_intake_catalog_files_its_test_reads():
    assert _missing(SHOP, NEEDED_SHOP_ONLY) == []
