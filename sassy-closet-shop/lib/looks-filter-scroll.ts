/** How far to move after a home category tab swaps the list. */

const RAIL_GAP_PX = 8;

export type LooksFilterScrollInput = {
  scrollY: number;
  railTop: number;
  headerBottom: number;
  viewportHeight: number;
  firstCardTop: number | null;
  firstCardBottom: number | null;
};

function inViewBelowHeader(top: number, bottom: number, headerBottom: number, viewportHeight: number): boolean {
  return top >= headerBottom - 1 && bottom > headerBottom && top < viewportHeight;
}

/**
 * Scroll target after the filtered list commits.
 * Null when the rail and the first card are already on screen below the sticky header.
 * Otherwise the rail's document top, seated just under the header — never the pre-tap offset.
 */
export function looksFilterScrollTarget(input: LooksFilterScrollInput): number | null {
  const railBottom = input.railTop + 1;
  const railInView = inViewBelowHeader(input.railTop, railBottom, input.headerBottom, input.viewportHeight);
  const cardInView =
    input.firstCardTop == null || input.firstCardBottom == null
      ? true
      : inViewBelowHeader(input.firstCardTop, input.firstCardBottom, input.headerBottom, input.viewportHeight);
  if (railInView && cardInView) {
    return null;
  }
  const line = input.headerBottom + RAIL_GAP_PX;
  const target = input.scrollY + (input.railTop - line);
  return target < 0 ? 0 : target;
}

/** Instant either way. `auto` follows `html { scroll-behavior: smooth }`; reduced motion stays instant. */
export function looksFilterScrollBehavior(reducedMotion: boolean): ScrollBehavior {
  void reducedMotion;
  return "instant";
}
