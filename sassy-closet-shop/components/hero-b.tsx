import { heroBCovers, type HeroBSource } from "@/components/hero-b-covers";
import { HeroShowcaseClient } from "@/components/hero-b-showcase";

/**
 * Home hero B (server): picks the live covers here so only { ma, src, alt } reach the
 * client — never prices, sizes, or the whole catalog.
 */
export function HeroShowcase({ products }: { products: readonly HeroBSource[] }) {
  return <HeroShowcaseClient covers={heroBCovers(products)} />;
}
