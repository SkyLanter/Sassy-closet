# Opus visual verdict: 2026-12-01

- **What this is:** a read-only visual review of the screenshots in `opus-shots/`, captured 2026-12-01 about 22:13–22:18 UTC.
- **Context:** origin/main as it is live on the sell site (https://sassy-closet-shop.vercel.app) and the hub (https://sassy-closet.vercel.app), as captured. This is **not a code review**. Nothing was run, built, deployed or edited except this file.
- **Inputs:** FINDINGS.md, opus-shots/INDEX.md and plan.md for context. Every listed JPEG was opened and looked at. c-ao, c-dam and the unlisted full-page sample-PDP shots were not opened.

All filenames below are under `opus-shots/`.

---

## 1. Issue list

### BUGs

| # | Sev | Issue | Seen in |
| --- | --- | --- | --- |
| B1 | **BUG** | On iPhone PDPs at scroll 0, the fixed buy bar covers the in-page price. On long names it also covers the last line(s) of the h1 title. The bar does repeat the code, the shortened name and the price, so the price is never completely missing. Worst cases: A07 shows only "FREQUENCY"; D02 shows only "WHITE"; A16 shows "MAGAZINE RUFFLE"; P02, O04 and V03 each lose their last title word(s). S06's `$25` is visibly half-cut: the top half of the glyphs sits faded just above the bar. A01, B01, D01 and H01 show the full title, but the price is hidden under the bar. | `m-A07-iphone-fold.jpg`, `m-A16-iphone-fold.jpg`, `m-D02-iphone-fold.jpg`, `m-S06-iphone-fold.jpg`, `m-A01-iphone-fold.jpg`, `m-B01-iphone-fold.jpg`, `m-D01-iphone-fold.jpg`, `m-H01-iphone-fold.jpg`, `m-O04-iphone-fold.jpg`, `m-P02-iphone-fold.jpg`, `m-V03-iphone-fold.jpg`. Clear counterexample: `m-K01-iphone-fold.jpg` |
| B2 | **BUG** (catalog data, low) | A16 "MAGAZINE RUFFLE PETAL SKIRT" is filed under **Tops**. The breadcrumb reads "TOPS /", it sits in the home Tops grid, and its PDP recommends "Tops". A shopper who taps SKIRTS will not find it. This is a data issue, not layout. Fixing it is a catalog edit for Boss, and this review makes no catalog change. | `m-A16-iphone-fold.jpg`, `m-A16-desktop-fold.jpg`, `m-A16-desktop-full.jpg`, `home-desktop-full.jpg` (Tops row 3), `m-A01-desktop-full.jpg` (A16 in "Tops — you may also like") |

### NITs

| # | Sev | Issue | Seen in |
| --- | --- | --- | --- |
| N1 | NIT | The buy-bar name is ellipsized ("MAGAZINE RUF…", "FREQUENCY LA…", "WASHED DISTR…"). When B1 also hides the h1, this cut name is the only name on screen. | `m-A16-iphone-fold.jpg`, `m-A07-iphone-fold.jpg`, `m-S06-iphone-fold.jpg`, `m-D02-iphone-fold.jpg`, `m-V03-iphone-fold.jpg` |
| N2 | NIT | At 390px, horizontal rails cut the next label: header nav "H", "ACCESS…"/"ACCESSORI…" in the filter rail, "DR" and "SSORIES" on /c/toc, "PURPL…" and "V…" in card color chips, and "PUPPY CA…"/"HALTER L…" in the PDP "you may also like" rail. These are intended scroll peeks. | `home-iphone-fold.jpg`, `search-dress-iphone-fold.jpg`, `c-toc-iphone-fold.jpg`, `home-iphone-full.jpg`, `m-A07-iphone-full.jpg`, `m-A01-iphone-full.jpg` |
| N3 | NIT | O04 iPhone color row shows WHITE, BEIGE, GRAY. The fourth color, KHAKI (shown on desktop), is fully off-screen with **no** peek sliver. A shopper cannot tell there is a fourth color, though the 4th thumbnail hints at it. | `m-O04-iphone-fold.jpg` vs `m-O04-desktop-fold.jpg` |
| N4 | NIT | P02 iPhone: on the breadcrumb row the long category "ACCESSORIES /" pushes the "CHIA SẺ · SHARE" chip into the right gutter, and its right edge is clipped. | `m-P02-iphone-fold.jpg` |
| N5 | NIT | Vietnamese diacritics in the display serif headline sit oddly. The circumflex in "Không" floats high and separate from the "o", and the grave on "tìm" is offset. Also, "· Not found" wraps with the "·" leading line 2. Both 404s, both viewports. Smaller body text renders fine. | `m-Q02-iphone-fold.jpg`, `m-Q02-desktop-fold.jpg`, `m-S14-iphone-fold.jpg`, `m-S14-desktop-fold.jpg` |
| N6 | NIT | The glass sheen washes out part of some labels: "Back to **shop**", the trailing letters of empty-state category pills (TOP**S**, ACCESSOR**IES**, OTH**ER**), "2X**S**" on the A07 desktop size chip, the tail of "62 LOOK**S**"/"1 LOO**K**", and the gradient on iPhone PDP h1s (right side lighter). Readable, but it can look like a rendering fault. | `m-Q02-iphone-fold.jpg`, `search-empty-iphone-full.jpg`, `search-empty-desktop-fold.jpg`, `m-A07-desktop-fold.jpg`, `home-iphone-fold.jpg`, `size-2xs-iphone-fold.jpg`, `m-A01-iphone-fold.jpg` |
| N7 | NIT | Desktop alignment: the category nav row starts at x≈35 (TOPS). The logo and footer wordmark start at x≈112, and page content starts at x≈80. That gives three different left edges. | `home-desktop-fold.jpg`, `search-dress-desktop-full.jpg`, `m-Q02-desktop-fold.jpg`, `c-toc-desktop-fold.jpg` |
| N8 | NIT | With the 2XS size filter on, one real card (A07) is followed by ten tall empty cards, one per category ("Sets / Sets — Không có size 2XS…", "Accessories / Accessories — …", and so on). Each repeats the category heading twice and adds its own Messenger button. The page becomes a long scroll of empties. | `size-2xs-iphone-full.jpg`, `size-2xs-desktop-full.jpg` |
| N9 | NIT | The empty-search card is titled "Looks" again, directly under the page's own "Looks" heading. It also shows two clear-search controls (banner "Xóa · Clear" and card "Xóa tìm · Clear search"). | `search-empty-iphone-fold.jpg`, `search-empty-desktop-fold.jpg` |
| N10 | NIT | /c/toc (Hair): the header says "62 LOOKS" while the active tab is "HAIR 1". The "Thịnh hành · Trending" block is then followed by "Tất cả quần áo · All clothes", whose first eight cards are the same eight trending cards in the same order, so they appear twice back-to-back. | `c-toc-iphone-fold.jpg`, `c-toc-iphone-full.jpg`, `c-toc-desktop-fold.jpg`, `c-toc-desktop-full.jpg` |
| N11 | NIT | The 404 page repeats the "Sassy Closet" wordmark three times: header, above the card, and footer. Harmless. | `m-Q02-iphone-full.jpg`, `m-S14-iphone-full.jpg` |
| N12 | NIT (hub) | Hub "Đã lưu" row A01 has a grey "Ảnh" placeholder instead of a thumbnail, while the sell site has A01 photos. The header "Món mới" button duplicates the first tab. Internal tool only. | `hub-home-iphone-full.jpg`, `hub-home-desktop-full.jpg`, `hub-home-iphone-fold.jpg` |

### Capture artifacts (not bugs, listed so nobody files them)

- **Buy bar appears mid-page on iPhone full shots.** On `m-A01-iphone-full.jpg`, `m-A07-iphone-full.jpg`, `m-A16-iphone-full.jpg` and `m-S06-iphone-full.jpg`, the fixed bar is painted at the first-viewport position and covers "CỠ / SIZE" and the price in the stitched image. This is how a fixed element renders in a full-page capture, not a second bar.
- **Desktop CTA looks greyed in full shots.** On every desktop PDP *full* shot (`m-A01-desktop-full.jpg`, `m-A07-desktop-full.jpg`, `m-A16-desktop-full.jpg`, `m-S06-desktop-full.jpg`), the "Message XXX" CTA looks faded and disabled. On every desktop *fold* shot it is solid. This is most likely a capture/reveal timing artifact. A one-time manual look on a real desktop browser would close it. If it is real, it would be a BUG, because a dead-looking buy button is the worst kind of shopper confusion.

### Checked and fine

- **Prices:** every card and PDP shows a well-formed `$` price. Desktop PDPs show title and price cleanly. S06 shows `$25` on desktop and in the bar.
- **Images:** no broken or wrong images seen. Every thumbnail matches its product, and the B01 4-color thumbs match the chips.
- **Search results:** `?q=dress` shows 6 correct cards with equal-height desktop rows.
- **404s:** S14 (held) is pixel-identical to Q02, so it leaks nothing about the held item.
- **Hub:** intake form layout is clean on both viewports.
- **Overflow:** no page-level horizontal overflow visible anywhere.

---

## 2. Agreement with the crawl (VH-01 to VH-04)

| id | Verdict | Why |
| --- | --- | --- |
| VH-01 | **Agree** | It is the one real sell-site bug, and the screenshots match the crawl's description exactly. A16 shows "MAGAZINE RUFFLE" with "PETAL SKIRT" and $31 hidden (`m-A16-iphone-fold.jpg`). A01 shows the full title with $27 under the bar (`m-A01-iphone-fold.jpg`). S06 has its `$25` cut in half (`m-S06-iphone-fold.jpg`). K01 clears (`m-K01-iphone-fold.jpg`). I add A07 and D02 as the worst title losses (one word left), and B01, D01, H01, O04, P02 and V03 as further price-hidden cases. Desktop is clean in every desktop fold. |
| VH-02 | **Agree** (NIT) | The ellipsis is real (`m-A16-iphone-fold.jpg`, `m-S06-iphone-fold.jpg`). It only hurts when VH-01 also hides the h1. B01 and K01 fit with no ellipsis, as the crawl says. |
| VH-03 | **Agree** (NIT), with one addition | The peeks are visible everywhere listed. The addition is O04's color row (N3): there the fourth chip has *no* peek at all, so it reads as trapped rather than "scroll for more". It is still a NIT. |
| VH-04 | **Agree** (NIT), not verifiable here | The hub screenshots show nothing broken, and a favicon 404 cannot be seen in a page screenshot (`hub-home-iphone-fold.jpg`, `hub-home-desktop-fold.jpg`). I have no basis to dispute the crawl's console log. |

---

## 3. New issues the crawl missed

- **Wrong category:** A16 (a skirt) is filed as a top. See B2.
- **Fully hidden chip:** O04 KHAKI color is off-screen with no peek. See N3.
- **Cut-off chip:** the P02 share chip is clipped at the right edge. See N4.
- **404 styling:** the headline diacritics float or sit offset, and "·" leads the second line. See N5. The page is otherwise styled correctly, centered, with working-looking CTAs.
- **Washed-out text:** the glass sheen fades trailing letters on buttons, pills and counts. See N6.
- **Alignment:** the desktop nav, logo and content have three different left edges. See N7.
- **Odd spacing / repetition:**
  - the 2XS filter produces ten empty category cards (N8)
  - the empty search repeats "Looks" and has two clear buttons (N9)
  - /c/toc shows "62 LOOKS" on Hair and repeats eight cards back-to-back (N10)
- **Possible dead-looking CTA:** the desktop Message button looks greyed in full shots. Most likely a capture artifact, worth one manual look. See "Capture artifacts".
- **Hub thumbnail:** A01's thumbnail is missing in the saved list. See N12.

**Not found:**
- missing Giá/price
- wrong product image
- broken images
- page-level overflow
- broken 404 layout

---

## 4. The VH-01 spacer plan, judged from the shots

**What the spacer fixes.** The plan is a `md:hidden` bottom spacer the height of the bar. It is correct and enough for the *end of the page*. In the full shots, the description is the last copy before the "you may also like" rail (`m-A01-iphone-full.jpg`, `m-A16-iphone-full.jpg`, `m-S06-iphone-full.jpg`). On PDPs where the copy is the last thing above the footer, the spacer guarantees nothing stays trapped under the bar. It changes nothing on desktop. It is low-risk and fits "minimal visual change".

**What it does not fix.** The first viewport is what the screenshots show is actually broken. At scroll 0, A16, A07, A01, S06, D02, B01, D01, H01, O04, P02 and V03 all still open with the price under the bar. A07 and D02 also open with the title cut to one word, and S06 still opens with a visibly half-cut `$25`. The spacer moves none of that. A shopper landing from a shared link sees a clipped headline and a half-drawn price. The bar does repeat the price, which is why this is tolerable rather than urgent.

**Why the price lands under the bar.** In the shots, the push-down comes from three stacked blocks under the hero:
- the **thumbnail strip** (about 64 CSS px)
- the **color row**
- the **breadcrumb/Copy/Share row**

K01 has no thumbnail strip, and it is the clean counterexample: its price sits well above the bar (`m-K01-iphone-fold.jpg`). The hero itself already appears height-capped (A01, B01, D01 and H01 render narrower than the container). So shrinking the hero further is one way to clear the price, but it is not the only one.

**Recommendation.** Ship the spacer as planned. It is correct, invisible on desktop, and closes the "trapped at the end" case. It is **not** enough on its own to make the first viewport look right, so Boss should be asked for a decision. The two options:

1. **Accept the first-viewport overlap.** The bar repeats name and price. This is the cheapest option. The cost is that S06's half-cut `$25` and one-word titles (A07, D02) remain visible on open.
2. **A first-viewport change.** Either the gallery-height cap the plan names, or a lighter variant visible in these shots: on iPhone only, drop or shrink the thumbnail strip, or move the color row below the price. K01 suggests that removing about one row's height is enough for most one-line titles. Two-line titles like A16 and S06 would still need about one more row.

Either variant in option 2 is a visible sell-site hero/PDP change and is **Boss's call, not something to build now**.

My lean is to raise option 2 with Boss, because the half-cut S06 price and the one-word titles look broken in screenshots. Ship only the spacer until Boss decides.

No prices, held.json, S06 ($25), catalog data or deploys are touched or recommended by this review.
