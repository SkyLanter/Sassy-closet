import { HeroCollage } from "@/components/hero-collage";
import { buildHeroCovers } from "@/components/hero-covers";
import type { getProducts } from "@/lib/products";

/** Home hero: bilingual headline + CTA, rotating catalog-cover collage (D01/A07/A03 start). */

type HeroProducts = Awaited<ReturnType<typeof getProducts>>;

/** The one hero button. Visible and accessible text: "Xem tủ đồ · Shop the closet". */
export function HeroShopCta() {
  return (
    <a
      href="#home-looks"
      data-hero-cta
      className="mt-4 inline-flex h-11 touch-manipulation items-center rounded-full bg-ink px-6 font-sans text-[0.8125rem] font-medium leading-none tracking-[0.05em] text-paper focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[color:var(--gold-deep)] focus-visible:ring-offset-2 focus-visible:ring-offset-[color:var(--paper)] motion-safe:transition-opacity motion-safe:duration-150 motion-safe:ease-[var(--sc-ease)] hover:opacity-90 lg:mt-8 lg:h-12 lg:px-7 lg:text-[0.875rem]"
    >
      <span>
        <span lang="vi">Xem tủ đồ</span>
        {" · "}
        <span lang="en">Shop the closet</span>
      </span>
    </a>
  );
}

export function HeroEditorial({ products }: { products: HeroProducts }) {
  const covers = buildHeroCovers(products);
  return (
    <section
      className="hero-editorial relative isolate overflow-hidden bg-paper"
      aria-labelledby="home-hero-title"
    >
      <div className="mx-auto max-w-7xl px-4 pt-6 pb-6 lg:grid lg:grid-cols-12 lg:items-center lg:gap-12 lg:px-8 lg:pt-12 lg:pb-12">
        <div className="mb-6 lg:col-span-5 lg:mb-0">
          <h2
            id="home-hero-title"
            className="mt-0 font-display text-[clamp(2.625rem,1.9rem+3vw,4.5rem)] font-medium leading-[1] tracking-[-0.012em] text-balance text-ink"
          >
            <span lang="vi">Xinh mỗi ngày.</span>
            <span
              lang="en"
              className="mt-2 block font-display text-[clamp(1.5rem,1.2rem+1vw,2rem)] font-normal italic leading-[1.15] tracking-[0] text-[color:var(--gold-ink)] lg:mt-3"
            >
              Pretty, every day.
            </span>
          </h2>
          <HeroShopCta />
        </div>
        {covers.starters ? <HeroCollage starters={covers.starters} pool={covers.pool} /> : null}
      </div>
      <span id="home-looks" aria-hidden="true" className="block scroll-mt-28" />
    </section>
  );
}
