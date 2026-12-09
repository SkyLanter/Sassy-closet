import { TYPE_LABELS } from "@/lib/catalog";
import { categoryFromSlug } from "@/lib/categories";

/**
 * Heading total. A category route (`/c/<slug>`) sums every type, as main does.
 * Home sums the types on screen, so a Dresses tab reads that section only.
 */
export function looksBrowseTotal<T extends string>(
  landingType: string | null,
  types: readonly T[],
  shownTypes: readonly T[],
  sectionLength: (type: T) => number,
): number {
  const counted = landingType ? types : shownTypes;
  let total = 0;
  for (const type of counted) {
    total += sectionLength(type);
  }
  return total;
}

export function lookCountLabel(count: number, more = false): string {
  const noun = count === 1 ? "look" : "looks";
  if (more) {
    return `${count} ${noun} nữa · ${count} more ${noun}`;
  }
  return `${count} ${noun}`;
}

export const FEATURED_ALL_ARIA = "Tất cả · All";

export const CATEGORY_TRENDING_HEADING = "Thịnh hành · Trending";

export const CATEGORY_ALL_CLOTHES_HEADING = "Tất cả quần áo · All clothes";

export function collectionEmptyCopy(label: string, slug?: string): { title: string; body: string } {
  if (slug === "quan") {
    return {
      title: label,
      body: "Chưa có quần trên lookbook · No pants listed.",
    };
  }
  const type = slug ? categoryFromSlug(slug) : null;
  if (type) {
    const vn = TYPE_LABELS[type].vn.toLocaleLowerCase("vi");
    return {
      title: label,
      body: `Chưa có ${vn} trên lookbook · No ${label.toLowerCase()} listed.`,
    };
  }
  return {
    title: label,
    body: "Chưa có bộ sưu tập trên lookbook · No collections listed.",
  };
}
