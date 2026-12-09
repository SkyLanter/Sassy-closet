import { HeroCollage } from "@/components/hero-collage";
import { buildHeroCovers } from "@/components/hero-covers";
import type { getProducts } from "@/lib/products";

/** Home hero: bilingual headline + CTA, rotating catalog-cover collage (D01/A07/A03 start). */

type HeroProducts = Awaited<ReturnType<typeof getProducts>>;

export function HeroEditorial({ products }: { products: HeroProducts }) {
  const covers = buildHeroCovers(products);
  return (
    <section
      className="hero-editorial relative isolate overflow-hidden bg-paper"
      aria-labelledby="home-hero-title"
    >
      <div className="mx-auto max-w-7xl px-4 pt-6 pb-6 lg:grid lg:grid-cols-12 lg:items-center lg:gap-10 lg:px-8 lg:pt-12 lg:pb-12">
        <div className="mb-4 lg:col-span-5 lg:mb-0">
          <h2
            id="home-hero-title"
            className="mt-0 font-display text-[2.75rem] font-medium leading-[1.02] text-ink lg:text-[4.5rem]"
          >
            <span lang="vi">Xinh mỗi ngày.</span>
            <span
              lang="en"
              className="mt-1 block font-display text-[1.5rem] font-normal italic leading-tight text-[color:var(--gold-ink)] lg:text-[2rem]"
            >
              Pretty, every day.
            </span>
          </h2>
          <a
            href="#home-looks"
            className="mt-4 inline-flex h-11 items-center gap-2 rounded-full bg-ink px-6 font-sans text-[0.8125rem] font-medium tracking-[0.06em] text-paper focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[color:var(--gold-deep)] focus-visible:ring-offset-2 focus-visible:ring-offset-[color:var(--paper)] motion-safe:transition-opacity motion-safe:duration-150 hover:opacity-90"
          >
            <span>
              <span lang="vi">Xem tủ đồ</span>
              {" · "}
              <span lang="en">Shop the closet</span>
            </span>
          </a>
        </div>
        {covers.starters ? <HeroCollage starters={covers.starters} pool={covers.pool} /> : null}
      </div>
      <span id="home-looks" aria-hidden="true" className="block scroll-mt-28" />
    </section>
  );
}
