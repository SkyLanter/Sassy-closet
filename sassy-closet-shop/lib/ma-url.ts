import { categoryFromSlug } from "@/lib/categories";
import {
  canonicalMaSpelling,
  isRetiredMa,
  isValidMa,
  retiredMaSources,
  retiredMaTarget,
} from "@/lib/ma";

export { isRetiredMa, retiredMaSources, retiredMaTarget };

/**
 * Old Hair slug from before the category was `toc`.
 * Accessories stay `phu-kien`. Do not add other aliases.
 */
const STALE_CATEGORY_SLUGS: Readonly<Record<string, string>> = {
  "phu-kien-toc": "toc",
};

function safeDecode(segment: string): string | null {
  try {
    return decodeURIComponent(segment);
  } catch {
    return null;
  }
}

/** `/m/a01`, `/m/A001`, `/m/a1` → `/m/A01`. Null when already canonical or not a mã path. */
export function canonicalMaPath(pathname: string): string | null {
  const match = pathname.match(/^((?:\/share)?)\/m\/([^/]+)(\/.*)?$/);
  if (!match) {
    return null;
  }
  const prefix = match[1] ?? "";
  const raw = safeDecode(match[2] ?? "");
  if (raw === null) {
    return null;
  }
  const rest = match[3] ?? "";
  const canon = canonicalMaSpelling(raw);
  if (!isValidMa(canon) || raw === canon) {
    return null;
  }
  // Retired mãs are not rewritten here. The PDP redirects only after a catalog
  // miss, so /m/A16 stays 200 until the Blob row is renamed, and /m/a16 can
  // reach the new mã in one hop instead of stopping at /m/A16 first.
  if (isRetiredMa(canon)) {
    return null;
  }
  return `${prefix}/m/${canon}${rest}`;
}

export type MaRouteDecision =
  | { kind: "serve"; status: 200 }
  | { kind: "redirect"; status: 308; location: string };

/**
 * Catalog-aware route for a retired mã.
 * Null when the path is not a retired mã (the caller keeps the normal 200 / 404).
 * In the catalog: canonical spelling serves, any other spelling 308s to it.
 * Missing from the catalog: 308 to the new mã, including a lowercase request
 * in one hop. Trailing path segments are kept.
 */
export function decideMaRoute(pathname: string, catalogMas: readonly string[]): MaRouteDecision | null {
  const match = pathname.match(/^((?:\/share)?)\/m\/([^/]+)(\/.*)?$/);
  if (!match) {
    return null;
  }
  const prefix = match[1] ?? "";
  const raw = safeDecode(match[2] ?? "");
  if (raw === null) {
    return null;
  }
  const rest = match[3] ?? "";
  const canon = canonicalMaSpelling(raw);
  if (!isValidMa(canon) || !isRetiredMa(canon)) {
    return null;
  }
  const inCatalog = catalogMas.some((ma) => canonicalMaSpelling(ma) === canon);
  if (inCatalog) {
    if (raw === canon) {
      return { kind: "serve", status: 200 };
    }
    return { kind: "redirect", status: 308, location: `${prefix}/m/${canon}${rest}` };
  }
  const target = retiredMaTarget(canon);
  if (!target) {
    return null;
  }
  return { kind: "redirect", status: 308, location: `${prefix}/m/${target}${rest}` };
}

/**
 * `/c/Ao` → `/c/ao`. `/c/phu-kien-toc` → `/c/toc`.
 * Same for `/share/c/…`. Null when already canonical or unknown.
 */
export function canonicalCategoryPath(pathname: string): string | null {
  const match = pathname.match(/^((?:\/share)?)\/c\/([^/]+)\/?$/);
  if (!match) {
    return null;
  }
  const prefix = match[1] ?? "";
  const raw = safeDecode(match[2] ?? "");
  if (raw === null) {
    return null;
  }
  const lower = raw.toLowerCase();
  const stale = STALE_CATEGORY_SLUGS[lower];
  if (stale) {
    return `${prefix}/c/${stale}`;
  }
  if (raw === lower || !categoryFromSlug(lower)) {
    return null;
  }
  return `${prefix}/c/${lower}`;
}
