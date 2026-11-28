import { ASIA_SIZE_LETTERS, type AsiaSizeLetter } from "@/lib/asia-size";

/** Letters that already appear on these looks, in Asia order. Never fills the gaps. */
export function collectShopSizes(
  products: readonly { sizes: readonly AsiaSizeLetter[] }[],
): AsiaSizeLetter[] {
  const present = new Set<string>();
  for (const product of products) {
    for (const size of product.sizes) {
      present.add(size);
    }
  }
  return ASIA_SIZE_LETTERS.filter((letter) => present.has(letter));
}

/**
 * Size chips for the Looks list. Always the whole result list, not the active tab.
 * A letter chosen on All must stay active inside a tab that has no look in that
 * letter, so the grid can show the empty size state instead of every look in the tab.
 */
export function shopResultSizeOptions(
  results: readonly { sizes: readonly AsiaSizeLetter[] }[],
): AsiaSizeLetter[] {
  return collectShopSizes(results);
}
