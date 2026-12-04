import type { AsiaSizeLetter } from "@/lib/asia-size";
import { sortShopLooks, type ShopSortId } from "@/lib/fb-rank";
import type { MaLetter } from "@/lib/ma";
import { popularScore, sortByPopular } from "@/lib/popular-rank";

export const TRENDING_LIMIT = 8;

type SizedLook = {
  ma: string;
  type: MaLetter;
  sizes: readonly AsiaSizeLetter[];
};

/** Looks under a landed category: popular head, then the rest of the shop-visible set. */
export function categoryBottomSections<T extends SizedLook>(
  products: readonly T[],
  landingType: MaLetter,
  options: { sort: ShopSortId; size: AsiaSizeLetter | null },
): { trending: T[]; allClothes: T[] } {
  const outside = products.filter((product) => product.type !== landingType);
  const sized = options.size
    ? outside.filter((product) => product.sizes.includes(options.size as AsiaSizeLetter))
    : outside;
  const trending = sortByPopular(sized.filter((product) => popularScore(product.ma) > 0)).slice(
    0,
    TRENDING_LIMIT,
  );
  const allClothes = sortShopLooks(sized, options.sort);
  return { trending, allClothes };
}
