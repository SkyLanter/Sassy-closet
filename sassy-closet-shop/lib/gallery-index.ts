import type { GalleryReelSlide } from "@/lib/gallery-reel";

type ColorSlide = { colorId: string | null };

/**
 * Index to show after the selected color changes.
 * A photo that is already that color stays — a thumb or flick onto a later
 * shot of the same color must not snap back to the first one.
 * Any other slide (another color, or a shared photo) rolls to that color's start.
 */
export function galleryIndexAfterColorChange(
  slides: readonly ColorSlide[],
  colorId: string | null,
  current: number,
  clampToColor: (slides: GalleryReelSlide[], colorId: string | null) => number,
): number {
  const slide = slides[current];
  if (colorId !== null && slide?.colorId === colorId) {
    return current;
  }
  return clampToColor(slides as GalleryReelSlide[], colorId);
}
