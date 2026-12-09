import type { MaLetter } from "@/lib/ma";
import { TYPE_LABELS } from "@/lib/catalog";

export const TYPE_SLUGS: Record<MaLetter, string> = {
  A: "ao",
  Q: "quan",
  V: "vay",
  K: "ao-khoac",
  G: "giay",
  B: "tui",
  P: "phu-kien",
  H: "toc",
  J: "trang-suc",
  S: "set",
  O: "khac",
  D: "dam",
};

/**
 * A Map, not a plain object: the slug is a customer URL segment, and an object
 * lookup also answers inherited names ("constructor", "__proto__", "toString").
 * Those are not categories and must stay a 404.
 */
const SLUG_TO_TYPE = new Map<string, MaLetter>(
  (Object.entries(TYPE_SLUGS) as Array<[MaLetter, string]>).map(([type, slug]) => [slug, type]),
);

export function categorySlug(type: MaLetter): string {
  return TYPE_SLUGS[type];
}

export function categoryFromSlug(slug: string): MaLetter | null {
  return SLUG_TO_TYPE.get(slug) ?? null;
}

export function categoryHref(type: MaLetter): string {
  return `/c/${categorySlug(type)}`;
}

/** Anchor on the continuous looks page. */
export function categorySectionId(type: MaLetter): string {
  return `looks-${categorySlug(type)}`;
}

/** Looks-board hash (`#looks-dam` or `looks-dam`) → category. `#featured-collection` and any other hash are not a category. */
export function categoryFromHash(hash: string): MaLetter | null {
  const id = hash.trim().replace(/^#/, "");
  if (!id.startsWith("looks-")) {
    return null;
  }
  return categoryFromSlug(id.slice("looks-".length));
}

/**
 * In-page hash while the continuous catalog is on screen.
 * Other pages keep the real `/c/<slug>` URL, with the same hash so the landing scroll is exact.
 */
export function categoryChipHref(pathname: string, type: MaLetter): string {
  const hash = `#${categorySectionId(type)}`;
  if (pathname === "/") {
    return hash;
  }
  if (pathname.startsWith("/c/")) {
    const route = categoryHref(type);
    if (pathname === route) {
      return hash;
    }
    return `${route}${hash}`;
  }
  return `${categoryHref(type)}${hash}`;
}

export function categoryCopy(type: MaLetter): { label: string; singular: string } {
  const labels = TYPE_LABELS[type];
  return { label: labels.nav, singular: labels.en };
}

/** VN + English names so search can match "áo", "tops", or "phu kien". */
export function categorySearchLabels(type: MaLetter): string {
  const labels = TYPE_LABELS[type];
  return `${labels.vn} ${labels.en} ${labels.nav}`;
}

export function categoryAriaLabel(type: MaLetter): string {
  const labels = TYPE_LABELS[type];
  return `${labels.vn} · ${labels.nav}`;
}

/** Same English names as the top menu (`TYPE_LABELS.nav`). */
export function categoryFilterLabel(type: MaLetter): string {
  switch (type) {
    case "A":
      return TYPE_LABELS.A.nav;
    case "Q":
      return TYPE_LABELS.Q.nav;
    case "V":
      return TYPE_LABELS.V.nav;
    case "D":
      return TYPE_LABELS.D.nav;
    case "S":
      return TYPE_LABELS.S.nav;
    case "K":
      return TYPE_LABELS.K.nav;
    case "P":
      return TYPE_LABELS.P.nav;
    case "G":
      return TYPE_LABELS.G.nav;
    case "B":
      return TYPE_LABELS.B.nav;
    case "H":
      return TYPE_LABELS.H.nav;
    case "J":
      return TYPE_LABELS.J.nav;
    case "O":
      return TYPE_LABELS.O.nav;
    default: {
      const _exhaustive: never = type;
      return _exhaustive;
    }
  }
}

export function categoryTileSrc(type: MaLetter): string {
  return `/editorial/${categorySlug(type)}.jpg`;
}
