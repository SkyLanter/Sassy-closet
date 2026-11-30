# DD-GLASS history — see-through glass wave remake

Date: 2026-11-30 (America/Los_Angeles). Starting sha: `32e9c68c` (origin/main). Branch: `claude-dd-glass-wave-remake`.

## What was there

On 2026-09-09 Boss asked for an Apple iPhone color-carousel feel on the sell site: rolling slides and category tabs with watery see-through edges that hint more exists, a watery pour or roll between Featured tabs instead of a hard cut, frosted translucent glass (not a milky white washout), and a reduced-motion fallback. See `prompts/SELL_APPLE_WATERY_ROLL_2026-09-09.md` and `prompts/SELL_GLASS_SEETHROUGH_FX_2026-09-09.md`. A later burn (`prompts/SELL_GLASS_LIQUID_BURN_TO_30PCT_2026-09-15.md`) asked for that same liquid-glass language on shop chrome over real product photos.

Learn 13–20 documented the idea (`docs/ai-clothing-shop/13-watery-tab-slide-motion.md` through `20-visual-fx-motion-springs.md`). The matching draft PRs (#33–#40) are still open as Learn docs; they were never the live shop source.

The sell shop that landed on main (`84c11cc`, 2026-09-22) already included a quieter version of this: the A06-like L→R `content-wave-sheen` (soft-light, then unmount), Featured tab motion via `filterSlide` + `featured-pour-stack`, `GalleryPeekRoll` snap ports with `data-edge` start/end/both, and liquid-glass chrome tokens.

## Why it was lost or held back

- **P05 cups:** a large paper-fade `mask-image` on the gallery rail cropped the current photo and hid P05's cups. `globals.css` set peek/single/none rails to `mask-image: none` on purpose, with that comment kept. `smoke:motion` also bans peek gutters (`GALLERY_SLIDE_RATIO = 0.78` / 12px) because they ate the product on the phone. Full-bleed slides (`100%` / 0 gap) stayed.
- **Banned FX:** later motion gates still forbid the watery ribbon (`.content-wave-sheet` / `content-wave-echo` / `@keyframes content-wave-ltr`), the heart curtain, `.gallery-water-sheen` / `[data-water-roll` CSS, clip-path pour on garments or gallery photos, gold goo / rim spin, milky `rgb(255 255 255 / 0.55)` sheets, `blur(40px)` / `blur(16px)`, `plus-lighter`, and any extra `soft-light` outside the content-wave sheen. Frost/veil classes inside `gallery-peek-roll.tsx` are forbidden. The A06 content-wave sheen must stay.
- **Header r6** (`prompts/header-glass-revert-r6.md`, merged #85 / `966f268`): r5 had made the top bar opaque (`--glass-fill-bar` fully solid, backdrop-filter none, paper-fade veil). Boss wanted the previous r4 see-through header. r6 restored header fill ~0.72–0.78 and blur 22px / sat 1.7, and left the buy bar opaque on the shared token. That lesson still stands.
- **Look-swap stage** (`97315eb` / `00c0734`) lives only on `origin/cursor/boutique-scroll-polish-c55f` (draft #86) and is not on main. It was not brought back.

## Root causes found on current main

- Featured tab pour could flash bare paper mid-switch: `filterSlide` entered in 0.32s (`FILTER_POUR_SECONDS`) but the outgoing layer exited in 0.18s, so the old looks unmounted before the new pour finished.
- Multi-photo PDP rails had the peek machinery (`data-edge`, snap roll) but no visible edge hint, because the rail mask was forced to `none` after P05.
- The content-wave sheen used a wide white / full-strength gold band in the no-`color-mix` fallback, which read more like a wash than clear glass.

## What this remake does

Code by Opus (medium, acceptEdits) under Boss's one-off exception, on `32e9c68c`. Only `sassy-closet-shop/app/globals.css` and `sassy-closet-shop/lib/motion.ts`.

1. `filterSlide` exit uses the same 0.32s pour clock as the entry, so new looks always pour over the old ones. Clip shapes, 8 / -6 x offsets, and the reduced-motion instant `inset(0)` path are unchanged.
2. A 10px rail-only mask sliver (`--peek-sliver`) on the neighbor side of n>1 galleries, fading only to 50% (never fully clear) so the current garment is not cropped. Single-photo rails stay unmasked. The original `mask-image: none` rules and P05 comment stay in the file. The sliver is not animated, is off under `prefers-reduced-motion: reduce`, and is forced off under `prefers-reduced-transparency: reduce`.
3. Content-wave sheen gradient is tightened to a narrow highlight plus a faint gold/ink trough so it reads as clear glass. Class, keyframes, `soft-light`, timing constants, and test hooks are unchanged.

No overlap with DD-AM (`next.config.ts`, `look-photo.tsx`, `product-gallery.tsx`, `gallery-peek-roll.tsx` sizes) or DD-AN (`featured-board.tsx`, `look-count.ts`, category landing). Header r6 and the opaque buy bar are untouched. Prices, `held.json`, and S06 are untouched.

## Leftover risk

The 10px sliver sits on the scrolling rail; scroll smoothness on older iPhones should be checked on a real phone. The slightly longer 0.32s exit keeps both look layers on screen together a little longer (opacity stays 1; the stack still hides overflow).
