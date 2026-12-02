/**
 * Home hero B: copy, timing, and rotation rules. No imports, so the client bundle
 * never pulls catalog or held data in through the hero.
 */

/** The only visible hero text: one headline (VN / EN) and one CTA. */
export const HERO_B_HEADLINE_VN = "Xinh mỗi ngày.";
export const HERO_B_HEADLINE_EN = "Pretty, every day.";
export const HERO_B_CTA_VN = "Xem tủ đồ";
export const HERO_B_CTA_EN = "Shop the closet";
/** Exact CTA text as rendered and read aloud. */
export const HERO_B_CTA_TEXT = `${HERO_B_CTA_VN} · ${HERO_B_CTA_EN}`;
/** Looks section id in featured-board.tsx. */
export const HERO_B_LOOKS_ANCHOR = "#featured-collection";

export const HERO_B_INTERVAL_MS = 4500;

export type HeroBCover = {
  ma: string;
  src: string;
  alt: string;
};

/** Next slide, wrapping to 0. Empty or single pools stay put. */
export function heroBNextIndex(index: number, count: number): number {
  if (count <= 1) {
    return 0;
  }
  return (((index + 1) % count) + count) % count;
}

/** Next slide that has not failed to load, wrapping. Stays put when nothing else is usable. */
export function heroBNextLive(index: number, count: number, failed: readonly number[]): number {
  let at = index;
  for (let step = 0; step < count; step += 1) {
    at = heroBNextIndex(at, count);
    if (at === index) {
      return index;
    }
    if (!failed.includes(at)) {
      return at;
    }
  }
  return index;
}

export type HeroBMotionState = {
  count: number;
  reducedMotion: boolean;
  userPaused: boolean;
  hovering: boolean;
  focusWithin: boolean;
  tabHidden: boolean;
};

/** Auto-advance only when motion is allowed, nothing holds it, and there is somewhere to go. */
export function heroBAutoRotates(state: HeroBMotionState): boolean {
  return (
    state.count > 1 &&
    !state.reducedMotion &&
    !state.userPaused &&
    !state.hovering &&
    !state.focusWithin &&
    !state.tabHidden
  );
}

/** Screen readers hear slide changes only when nothing is auto-rotating. */
export function heroBLiveMode(rotating: boolean): "off" | "polite" {
  return rotating ? "off" : "polite";
}

/** "01 / 05" — two-digit editorial index. */
export function heroBIndexLabel(index: number, count: number): string {
  const total = Math.max(count, 1);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${pad(Math.min(Math.max(index, 0) + 1, total))} / ${pad(total)}`;
}
