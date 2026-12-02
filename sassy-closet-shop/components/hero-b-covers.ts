import { isOffLiveSell } from "@/lib/held-incomplete";
import { canonicalMaSpelling } from "@/lib/ma";
import { coverSrc, type MaMedia } from "@/lib/product-media";
import type { HeroBCover } from "@/components/hero-b-motion";

/**
 * Home hero B: which live covers the single showcase frame rotates through.
 * Server-only use (reads held.json via isOffLiveSell); pure, so tests pin the pool
 * on the seed and on a live-shaped catalog.
 */

/** Worn or calmly styled covers, in show order. D01 first: a clean worn look for the LCP frame. */
export const HERO_B_PREFERRED: readonly string[] = ["D01", "S01", "A05", "J01", "P01"];

/**
 * Never in the hero (held mãs are dropped separately via data/held.json):
 * - A13: packaged flat-lay (the weak cover Boss asked to swap out).
 * - A16: being recoded.
 * - D02: the old white-dress diptych Boss called meh.
 * - D03, B01, Q01, A01, S02, S03: third-party text, cartoon characters, or multi-photo
 *   collages printed on the cover. Hero B shows one clean photo and no copy beyond the
 *   headline + CTA, so those covers stay in the catalog grid only.
 */
export const HERO_B_EXCLUDED: readonly string[] = ["A13", "A16", "D02", "D03", "B01", "Q01", "A01", "S02", "S03"];

export const HERO_B_MAX = 5;
export const HERO_B_MIN = 2;

export type HeroBSource = MaMedia & {
  titleVn: string;
  titleEn: string;
  /** Admin rows carry status; shop looks (ShopLook) strip it. */
  status?: string;
  /** Read server-side only as a live-sell gate; never passed to the client. */
  priceUsd?: number | null;
};

const EXCLUDED_SET: ReadonlySet<string> = new Set(HERO_B_EXCLUDED.map(canonicalMaSpelling));

/**
 * Fail closed: a row is hero-eligible only when it is clearly live for sale.
 * The home path feeds ShopLooks, which strip `status` and keep `hold` (inbox-price)
 * looks with `priceUsd: null`. So "status missing" cannot mean "available"; a missing
 * status is only safe together with a usable price (finite, > 0). Requiring `status`
 * instead would empty the hero, since real home-path looks never carry it.
 */
function hasUsablePrice(priceUsd: number | null | undefined): boolean {
  return typeof priceUsd === "number" && Number.isFinite(priceUsd) && priceUsd > 0;
}

function heroCoverFor(source: HeroBSource): HeroBCover | null {
  const ma = canonicalMaSpelling(source.ma);
  if (EXCLUDED_SET.has(ma) || isOffLiveSell(ma)) {
    return null;
  }
  if (!hasUsablePrice(source.priceUsd)) {
    return null;
  }
  if (source.status !== undefined && source.status !== "available") {
    return null;
  }
  const src = coverSrc(source)?.trim();
  if (!src || src.includes("/editorial/")) {
    return null;
  }
  const title = [source.titleVn, source.titleEn].map((part) => part.trim()).filter(Boolean).join(" · ");
  return { ma, src, alt: title || ma };
}

/**
 * Preferred covers first (in HERO_B_PREFERRED order). When fewer than HERO_B_MIN of
 * them are live, other eligible covers fill in, in catalog order. Capped at HERO_B_MAX.
 */
export function heroBCovers(sources: readonly HeroBSource[]): HeroBCover[] {
  const byMa = new Map<string, HeroBCover>();
  const catalogOrder: string[] = [];
  for (const source of sources) {
    const cover = heroCoverFor(source);
    if (!cover || byMa.has(cover.ma)) {
      continue;
    }
    byMa.set(cover.ma, cover);
    catalogOrder.push(cover.ma);
  }
  const picked: HeroBCover[] = [];
  for (const ma of HERO_B_PREFERRED) {
    const cover = byMa.get(canonicalMaSpelling(ma));
    if (cover) {
      picked.push(cover);
    }
  }
  if (picked.length < HERO_B_MIN) {
    for (const ma of catalogOrder) {
      const cover = byMa.get(ma);
      if (cover && !picked.includes(cover)) {
        picked.push(cover);
      }
    }
  }
  return picked.slice(0, HERO_B_MAX);
}
