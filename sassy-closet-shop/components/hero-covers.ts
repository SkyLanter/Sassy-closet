import { isOffLiveSell } from "@/lib/held-incomplete";

/** One catalog cover the hero can show. Plain data so the client island can take it. */
export type HeroTile = {
  ma: string;
  src: string;
  titleVn: string;
  titleEn: string;
};

/**
 * Preferred mãs per slot. Tile 2 walks the lace chain. Tiles 1 and 3 do not.
 * D03 and A01 left the chain: they are excluded below (cartoon / printed text on the cover).
 */
export const HERO_STARTER_PREFS = [["D01"], ["A07", "A12", "A05"], ["A03"]] as const;

/**
 * Never in the hero (held mãs are dropped separately via data/held.json):
 * - A13: packaged flat-lay (the weak cover Boss asked to swap out).
 * - D02: the old white-dress diptych Boss called meh.
 * - A16: being recoded.
 * - D03, B01, Q01, A01, S02, S03: third-party text, cartoon characters, or multi-photo
 *   collages on the cover (D03 Hello Kitty sticker; B01 "MISS GAL" / "CARIT KOTY" print;
 *   Q01 four-photo collage with a "THE MURRAY" sign; A01 cartoon dogs + magazine text;
 *   S02 cartoon cat + "CATS" patch; S03 "JUST FOR YOU" ribbons + cartoon print). The hero
 *   shows no copy beyond the headline + CTA, so those covers stay in the catalog grid only.
 */
export const HERO_EXCLUDED = ["A13", "D02", "A16", "D03", "B01", "Q01", "A01", "S02", "S03"] as const;

/** Tops, dresses, sets, outerwear, bottoms, skirts. Matched on the first letter of the mã. */
export const HERO_APPAREL_TYPES = ["A", "D", "S", "K", "Q", "V"] as const;

export const HERO_POOL_MAX = 12;

const TILE_COUNT = 3;
const APPAREL_MIN = 6;
const COLLAGE_MIN = 3;

type HeroCoverSource = {
  ma: string;
  titleVn: string;
  titleEn: string;
  images: ReadonlyArray<{ src: string }>;
  /** Admin rows carry status; shop looks (ShopLook) strip it. Unknown strings are rejected. */
  status?: string;
  /** Read server-side only as a live-sell gate; never copied onto a tile. */
  priceUsd?: number | null;
};

const EXCLUDED = new Set<string>(HERO_EXCLUDED);
const APPAREL = new Set<string>(HERO_APPAREL_TYPES);

function coverSrc(ma: string): string {
  return `/products/${ma}/cover.jpg`;
}

function hasUsablePrice(priceUsd: number | null | undefined): boolean {
  return typeof priceUsd === "number" && Number.isFinite(priceUsd) && priceUsd > 0;
}

/**
 * Fail closed: a row is hero-eligible only when it is clearly live for sale.
 * The home path feeds ShopLooks, which strip `status` and keep `hold` (inbox-price)
 * looks with `priceUsd: null`. So "status missing" cannot mean "available"; a missing
 * status is only safe together with a usable price (finite, > 0). Requiring `status`
 * instead would empty the hero, since real home-path looks never carry it.
 */
export function isHeroEligible(product: HeroCoverSource): boolean {
  if (EXCLUDED.has(product.ma) || isOffLiveSell(product.ma)) {
    return false;
  }
  if (!hasUsablePrice(product.priceUsd)) {
    return false;
  }
  return product.status === undefined || product.status === "available";
}

function isApparelMa(ma: string): boolean {
  return APPAREL.has(ma.charAt(0));
}

function isWidenedMa(ma: string): boolean {
  const letter = ma.charAt(0);
  return letter !== "P" && letter !== "O";
}

function toTile(product: HeroCoverSource): HeroTile {
  return {
    ma: product.ma,
    src: coverSrc(product.ma),
    titleVn: product.titleVn,
    titleEn: product.titleEn,
  };
}

function eligibleCovers(products: readonly HeroCoverSource[]): HeroCoverSource[] {
  const seen = new Set<string>();
  const covers: HeroCoverSource[] = [];
  for (const product of products) {
    if (seen.has(product.ma) || !isHeroEligible(product)) {
      continue;
    }
    const src = coverSrc(product.ma);
    if (!product.images.some((image) => image.src === src)) {
      continue;
    }
    seen.add(product.ma);
    covers.push(product);
  }
  return covers;
}

/**
 * Starters plus the rotation pool, in the order the home page already loaded.
 * Fewer than three eligible covers means no collage, decided here on the server.
 */
export function buildHeroCovers(products: readonly HeroCoverSource[]): {
  starters: [HeroTile, HeroTile, HeroTile] | null;
  pool: HeroTile[];
} {
  const covers = eligibleCovers(products);
  const apparel = covers.filter((product) => isApparelMa(product.ma));
  const widened = covers.filter((product) => isWidenedMa(product.ma));
  const ordered = apparel.length >= APPAREL_MIN ? apparel : widened;
  if (ordered.length < COLLAGE_MIN) {
    return { starters: null, pool: [] };
  }

  const byMa = new Map(ordered.map((product) => [product.ma, product]));
  const picked: Array<HeroCoverSource | undefined> = [undefined, undefined, undefined];
  const used = new Set<string>();

  for (let slot = 0; slot < TILE_COUNT; slot += 1) {
    for (const ma of HERO_STARTER_PREFS[slot]) {
      const product = byMa.get(ma);
      if (product && !used.has(ma)) {
        picked[slot] = product;
        used.add(ma);
        break;
      }
    }
  }

  for (let slot = 0; slot < TILE_COUNT; slot += 1) {
    if (picked[slot]) {
      continue;
    }
    const fill =
      apparel.find((product) => !used.has(product.ma)) ?? ordered.find((product) => !used.has(product.ma));
    if (!fill) {
      return { starters: null, pool: [] };
    }
    picked[slot] = fill;
    used.add(fill.ma);
  }

  const starters = picked.map((product) => toTile(product as HeroCoverSource)) as [
    HeroTile,
    HeroTile,
    HeroTile,
  ];
  const rest = ordered.filter((product) => !used.has(product.ma)).map(toTile);
  return { starters, pool: [...starters, ...rest].slice(0, HERO_POOL_MAX) };
}

/** A cover queued on one tile; it shows once it is both armed and loaded. */
export type HeroLaneTile = HeroTile & { armed: boolean; loaded: boolean };

/** The cover a tile is showing: the newest armed+loaded overlay, else the starter. */
export function shownHeroTile(starter: HeroTile, lane: readonly HeroLaneTile[]): HeroTile {
  const incoming = [...lane].reverse().find((overlay) => overlay.armed && overlay.loaded);
  if (!incoming) {
    return starter;
  }
  return { ma: incoming.ma, src: incoming.src, titleVn: incoming.titleVn, titleEn: incoming.titleEn };
}

/** Product page for the shown tile. Only pool mãs reach a tile, so held mãs never link. */
export function heroTileHref(tile: HeroTile): string {
  return `/m/${tile.ma}`;
}

/** Accessible tile name: mã first, then the bilingual title. */
export function heroTileName(tile: HeroTile): string {
  return `Xem ${tile.ma} · ${tile.titleVn} · ${tile.titleEn}`;
}
