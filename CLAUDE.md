# CLAUDE.md — Standing shop rules

## Design
- Keep Luxubu's current design as-is.
- No visual, layout, color, font, spacing, or copy changes unless Boss explicitly asks.
- Bug fixes must be near-zero visual change.
- Small improvements to the current design only; extra design minimal.
- No new features or behavior.

## Prices and holds
- Never change prices, the price formula or tiers, `held.json`, or S06 ($25).
- Held mãs stay 404.

## Data and external systems
- No Meta (Facebook/Instagram) edits, deletes, or reposts.
- No deleting data.
- No deploys, no Blob/KV writes.
- Intake stays open (no login gates).

## Workflow
- Draft PRs only; never merge or mark ready.
- Tests-first; keep `scripts/run_tests.sh` and `scripts/hard_recheck.sh` green.
