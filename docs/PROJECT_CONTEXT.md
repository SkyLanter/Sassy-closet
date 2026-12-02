# Sassy Closet — project context

Public shop rules for this repo. Current `origin/main` is
`b63efcf5f4b6e4fea4f620e844af0c0f687663c4`
(verified with `git rev-parse origin/main` on 2026-12-02).

## Hosts

- Sell: https://sassycloset.vercel.app
- Sell: https://sassy-closet-shop.vercel.app
- Intake: https://sassy-closet.vercel.app

## Rules

- Draft pull requests only. Never merge. Never mark ready.
- No force-push. No rebase. On a GitHub conflict, stop and report.
- No deploys. No Blob or KV writes.
- No price, formula, tier, or `data/held.json` changes. S06 stays $25. Held mãs stay 404.
- No deletes of live catalog rows, photos, or mãs. Meta stays read-only (no edits, deletes, or reposts).
- Minimal visual change, strictest on the sell site. No new features.
- Intake stays open, including cost and `sourceLink`. No login gates.
- Incomplete intake never publishes. Do not silently change a cost or a sell price. Auto-approve a price only when the floor and tier check pass; otherwise wait for Boss.

## Q02

Q02 is the next free Q code after Q01. It is a normal mã, not a hard-coded never-list. It stays off sell until Boss approves. Do not auto-list it.

## hard_recheck

From the repo root, pass the base explicitly:

```
HARD_RECHECK_PYTHON=$PWD/.venv/bin/python scripts/hard_recheck.sh --base origin/main
```

On current `origin/main`, omitting `--base` still defaults to `eb8a143` (or the root commit). Guard summary lines can print PASS while pytest failed; the required pytest step still fails the run. #215 and #216 already cover the related nits. Do not collide with them.
