/**
 * Which covers a migrate-covers run may touch.
 * Held and never-list mãs stay out. A live rewrite is allowed only when the
 * catalog was read from Blob. This module does not fetch, upload, or write.
 */
import { isOffLiveSell } from "@/lib/held-incomplete";
import { normalizeMa } from "@/lib/ma";
import { isExternalCoverUrl } from "@/lib/photo-migrate";
import type { CatalogDocument, Product } from "@/lib/types";

export type CoverMigrationExternal = {
  ma: string;
  src: string;
};

export type CoverMigrationScope = {
  products: Product[];
  externals: CoverMigrationExternal[];
  skippedHeld: string[];
};

/** Null only when the stored catalog was read from Blob. Any other source is refused. */
export function liveSourceError(source: string): string | null {
  if (source === "blob") {
    return null;
  }
  return `refusing --live: catalog source is "${source}", not blob`;
}

/**
 * Products this migration may rewrite.
 * `onlyMas` is the `--ma` filter (an empty list means every product). Comparison
 * uses `normalizeMa`. A blank entry still counts as a filter and matches nothing.
 * Products `isOffLiveSell` keeps off the sell site are excluded.
 */
export function coverMigrationScope(
  document: CatalogDocument,
  onlyMas: readonly string[] = [],
): CoverMigrationScope {
  const filter = new Set(onlyMas.map((ma) => normalizeMa(ma)).filter((ma) => ma.length > 0));
  const products: Product[] = [];
  const skippedHeld: string[] = [];
  for (const product of document.products) {
    if (onlyMas.length > 0 && !filter.has(normalizeMa(product.ma))) {
      continue;
    }
    if (isOffLiveSell(product.ma)) {
      skippedHeld.push(product.ma);
      continue;
    }
    products.push(product);
  }
  const externals: CoverMigrationExternal[] = [];
  for (const product of products) {
    for (const image of product.images) {
      if (isExternalCoverUrl(image.src)) {
        externals.push({ ma: product.ma, src: image.src });
      }
    }
  }
  return { products, externals, skippedHeld };
}
