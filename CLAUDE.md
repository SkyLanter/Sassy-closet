# CLAUDE.md — Standing shop rules

## Design
- Boss (2026-11-30): "keep the visual change as least as possible especially our sell site, you can improve on features and fix bugs."
- Keep visual change as small as possible, strictest on the sell site (`sassy-closet-shop`); keep Luxubu's current design.
- Feature improvements and bug fixes are OK.
- No layout, color, font, or copy redesign unless Boss explicitly asks.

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
