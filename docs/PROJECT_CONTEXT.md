# Sassy Closet — project context

Public shop rules for this repo. Current `origin/main` is
`d44c147d2debf38fdef360a5cc4afe62607d70e6`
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
- No deletes of live catalog rows, photos, or mãs. No Meta edits without Boss's exact word. The A16 caption edit after V06 is live is a pending Boss decision, not an approved exception.
- Minimal visual change, strictest on the sell site. Improve existing features and fix bugs (Boss Nov 30); no brand-new features (Boss Nov 29: improve what exists).
- Intake stays open, including cost and `sourceLink`. No login gates.
- Incomplete Taobao intake never goes live on the sell site. Any new mã without a Boss-approved price stays held until Boss says yes. Do not silently change a cost or a sell price. Auto-approve a price only when the floor and tier check pass; otherwise wait for Boss.

## Q02

Q02 is the next free Q code after Q01. It is a normal mã, not a hard-coded never-list. It stays off sell until Boss approves. Do not auto-list it.

## hard_recheck

From the repo root, pass the base explicitly:

```
HARD_RECHECK_PYTHON=$PWD/.venv/bin/python scripts/hard_recheck.sh --base origin/main
```

`.venv` is the auto-list bootstrap venv (`scripts/bootstrap_autolist.sh`). If `HARD_RECHECK_PYTHON` is unset, the script uses `/tmp/venv08/bin/python` when that binary is executable, otherwise `python3`.

On current `origin/main` `d44c147d2debf38fdef360a5cc4afe62607d70e6`, omitting `--base` still defaults to `eb8a143` (or the root commit). Guard summary lines can print PASS while pytest failed; the required pytest step still fails the run. #215, #216, and #460 all touch `scripts/hard_recheck.sh` and its runner test. #457, #460, and #458 are merged. Do not collide with #215 or #216.
