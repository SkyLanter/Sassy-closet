# Visual hunt — 2026-12-01

Read-only crawl of the live sell site and hub. No forms submitted, no deploys, no catalog writes. App code was not changed.

| | |
| --- | --- |
| Sell site | https://sassy-closet-shop.vercel.app |
| Hub | https://sassy-closet.vercel.app |
| When | 2026-12-01, about 21:30–22:10 UTC |
| Tool | Playwright, system Chrome, `prefers-reduced-motion: reduce` |
| iPhone | 390×844, deviceScaleFactor 3, iPhone Safari UA |
| Desktop | 1440×900, desktop Chrome UA |
| Product list | 62 `/m/` URLs from `https://sassy-closet-shop.vercel.app/sitemap.xml` (locs use host `sassycloset.vercel.app`; same shop) |

Screenshots are JPEGs under `screenshots/`. Full-page shots are the page; `*-fold.jpg` is the first viewport, where the buy-bar overlap actually sits.

## VH-01 — Buy bar covers the PDP price and, on long names, the title

- **Severity:** BUG
- **Category:** fixed element covering text
- **Page:** iPhone product pages, first viewport. Worst: https://sassy-closet-shop.vercel.app/m/A07 and https://sassy-closet-shop.vercel.app/m/A16. Also A01 (price) and S06 (price half-clipped). Desktop 1440×900 does not (bar is `md:hidden`).
- **Evidence:** `[data-testid="shop-ship-bar"]` is `position:fixed` at the bottom. On 58/62 iPhone PDPs its box overlaps `#look-title` and/or `.ky-pdp-price`. `elementFromPoint` on the price hits the bar on 47/62 (price top around y=785–820 in an 844px viewport). Title overlap is about 31–34px on 23/62, enough to hide the last title line. A16 shows “MAGAZINE RUFFLE” and hides “PETAL SKIRT”; $31 is only readable inside the bar. A01 shows the full title and hides $27 behind the bar (overlap height 32px). S06 shows $25 with the bottom of the glyphs under the bar (overlap 14px); JSON-LD `offers.price` is `25.00` and the bar also prints `$25`. Clear at 390px: A08, A14, K01, S01 (shorter gallery, price sits above the bar).
- **Screenshot:** `screenshots/iphone-pdp-A16-fold.jpg`, `screenshots/iphone-pdp-A01-fold.jpg`, `screenshots/iphone-pdp-S06-fold.jpg`. Counterexample: `screenshots/iphone-pdp-K01-fold.jpg`.
- **Source:** `sassy-closet-shop/components/buy-bar.tsx:22` (fixed bar). Copy is stacked under the gallery until `lg` in `sassy-closet-shop/components/product-look.tsx:69` and the price is `product-look.tsx:90`. Title is `sassy-closet-shop/components/product-page-title.tsx:14`.

Title-overlap mãs (23): A03, A07, A10, A12, A13, A16, A19, A20, A21, A22, A23, D02, D04, D05, J01, O04, P02, P03, S03, S10, S11, S12, V03.

## VH-02 — Buy-bar name is ellipsized

- **Severity:** NIT
- **Category:** ellipsis on the product name
- **Page:** iPhone PDPs, 56/62. Example https://sassy-closet-shop.vercel.app/m/A16. Not on desktop.
- **Evidence:** `[data-testid="shop-ship-bar"] span.font-display` has `text-overflow:ellipsis`. A16 “MAGAZINE RUFFLE PETAL SKIRT” is scrollWidth 228 vs clientWidth 127. Names that fit (no overflow): A01, A02, B01, B03, K01, Q01. The `title` attribute holds the full string. When VH-01 also covers the h1, the ellipsized bar name is the only name on screen.
- **Screenshot:** `screenshots/iphone-pdp-A16-fold.jpg`, `screenshots/iphone-pdp-A01-fold.jpg`.
- **Source:** `sassy-closet-shop/components/buy-bar.tsx:37`.

## VH-03 — Horizontal rails clip the next label at 390px

- **Severity:** NIT
- **Category:** clipped text inside a scroller (document does not overflow)
- **Page:** iPhone home, search, category pages, and product cards with 3+ colors. Desktop nav fits on one line.
- **Evidence:** `documentElement.scrollWidth === clientWidth` on every page (overflow 0). The clip is inside `overflow-x:auto` rails. Home filter rail ends mid-word at “ACCESS” (`ALL 62 · TOPS 23 · SETS 13 · ACCESS`). Header nav peeks “H” after JACKETS. On https://sassy-closet-shop.vercel.app/c/toc the centered HAIR tab leaves “SORIES” and “DR” on the edges. H01’s color rail shows PINK, BLUE, and a sliver of the next chip (“V”). `HScrollCue` sets fade flags when the rail can scroll, so this is a peek, not a trapped label. It still reads as a cut-off word.
- **Screenshot:** `screenshots/iphone-home-filter-rail.jpg`, `screenshots/iphone-c-toc-color-chips.jpg`, `screenshots/iphone-home.jpg`.
- **Source:** `sassy-closet-shop/components/header.tsx:81`, `sassy-closet-shop/components/featured-board.tsx:294`, `sassy-closet-shop/components/color-name-chips.tsx:93`.

## VH-04 — Hub favicon 404

- **Severity:** NIT
- **Category:** console / failed subresource
- **Page:** https://sassy-closet.vercel.app/ on iPhone. Desktop console stayed quiet (no second request in that pass).
- **Evidence:** console error `Failed to load resource: the server responded with a status of 404 ()` at `https://sassy-closet.vercel.app/favicon.ico`. The intake UI itself rendered; no broken content images.
- **Screenshot:** none (no visual symptom on the page).
- **Source:** `sassy-closet/app/` has no `icon` or `favicon` file. `sassy-closet/app/layout.tsx` does not declare one.

## Checked, not filed

- **Prices.** All 62 PDPs: visible `.ky-pdp-price` matches JSON-LD `offers.price` on both viewports. S06 is `$25` / `25.00` on both. No `NaN`, `$0`, empty price, or `undefined` on any PDP or card. Home and category JSON-LD is Organization or ItemList without per-look offers; card prices were still well-formed (`$5`–`$51` range observed, none empty).
- **Images.** No `naturalWidth === 0`, failed image response, or alt-only placeholder. Home iPhone loaded 64 images; each category page loaded 70.
- **Page overflow, dead controls, tap size.** `scrollWidth - clientWidth` was 0 everywhere. No enabled button without a React handler or a wrapping link. No visible `a`, `button`, `input`, or `[role=tab]` under 32×32px at 390px.
- **Links.** 88 same-origin links collected from the crawl, each followed with GET. All ended in 2xx. Messenger CTA clicked on home and `/m/A01`, both viewports: href `https://m.me/61594312648057`, popup requested that URL then `https://www.messenger.com/login/?next=http://www.messenger.com/t/61594312648057`. Nothing was typed or sent. Every other `shop-message-cta` href matched `https://m.me/61594312648057` with an optional `text` query.
- **404s.** `/m/Q02` and held `/m/S14` return 404 with the shop not-found page, both viewports. Hub `/m/A01` returns the platform 404 (no public `/m/*` on the hub).
- **Search and size filter.** `/?q=dress` 6 cards, `/?q=áo` 27 cards, `/?q=zzzznotarealitem` empty state with Clear. Size chip `2XS` on the home left 1 card (A07, $26).
- **Cart / ship form.** Not mounted. `/how-to-buy` and `/meetup-ship` respond 307 to `/` (`app/(shop)/how-to-buy/page.tsx:7`, `app/(shop)/meetup-ship/page.tsx:7`).
- **Category grids.** `/c/toc` shows the Hair section, then “Thịnh hành · Trending”, then the rest of the catalog. Repeated mãs are those labeled sections, not a doubled card in one grid.
- **Desktop.** No overlap, ellipsis, overflow, console error, or bad price on the desktop pass. S06 price is fully visible: `screenshots/desktop-pdp-S06.jpg`.

## Summary

| id | severity | category | where |
| --- | --- | --- | --- |
| VH-01 | BUG | fixed bar covers price/title | 58 iPhone PDPs (23 of those also cover the title) |
| VH-02 | NIT | name ellipsis | 56 iPhone PDPs |
| VH-03 | NIT | rail clips next label | iPhone home, search, categories, multi-color cards |
| VH-04 | NIT | favicon 404 | hub home, iPhone console |

| severity | findings | pages touched |
| --- | --- | --- |
| BUG | 1 | 58 iPhone PDPs |
| NIT | 3 | 56 iPhone PDPs, iPhone rails, 1 hub console |

| category | BUG | NIT |
| --- | --- | --- |
| fixed overlap | 1 | 0 |
| ellipsis | 0 | 1 |
| clipped rail | 0 | 1 |
| console / 4xx subresource | 0 | 1 |
| broken image, overflow, price mismatch, dead control, tiny target | 0 | 0 |

## Pages checked

Each of these was measured at iPhone 390×844 and desktop 1440×900 (174 page runs, plus home size-filter and hub tabs).

**Sell site**

- `/` and `/` with the Size filter set to `2XS`
- `/?q=dress`, `/?q=áo`, `/?q=zzzznotarealitem`
- `/c/ao`, `/c/set`, `/c/phu-kien`, `/c/ao-khoac`, `/c/toc`, `/c/tui`, `/c/dam`, `/c/trang-suc`, `/c/khac`, `/c/quan`, `/c/vay`
- `/m/` A01–A23, B01–B03, D01–D05, H01, J01–J02, K01, O01–O05, P01–P05, Q01, S01–S13, V01–V03 (62)
- `/m/Q02` and `/m/S14` (both 404)
- `/how-to-buy` and `/meetup-ship` (both land on `/`)

**Hub**

- `/` (intake “Món mới”, saved list “Đã lưu”)
- tabs “Sửa mã”, “Tìm mã”, “Hỏi Mini Boss” (viewed only; no save, no ask send, no photo upload)
- `/m/A01` (404; no public mã pages)

Baselines saved for home and `/m/A01`, `/m/S06`, `/m/D01`, both viewports.
