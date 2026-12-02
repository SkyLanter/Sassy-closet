import Image from "next/image";
import Link from "next/link";

/** Home hero: bilingual brand type + D01/A13/A03 catalog collage. */

const HERO_TILES = [
  {
    ma: "D01",
    src: "/products/D01/cover.jpg",
    titleVn: "Đầm hồng WITHMIN",
    titleEn: "Pink WITHMIN dress",
  },
  {
    ma: "A13",
    src: "/products/A13/cover.jpg",
    titleVn: "Áo len mèo hoa",
    titleEn: "Pink floral kitten knit",
  },
  {
    ma: "A03",
    src: "/products/A03/cover.jpg",
    titleVn: "Áo bèo kem",
    titleEn: "Ivory ruffle blouse",
  },
] as const;

const HERO_LABEL = {
  D01: "Sassy Closet · Đầm hồng WITHMIN · Pink WITHMIN dress",
  A13: "Sassy Closet · Áo len mèo hoa · Pink floral kitten knit",
  A03: "Sassy Closet · Áo bèo kem · Ivory ruffle blouse",
} as const;

export function HeroEditorial() {
  return (
    <section
      className="hero-editorial relative isolate overflow-hidden bg-paper"
      aria-labelledby="home-hero-title"
    >
      <div className="mx-auto max-w-7xl px-4 pt-6 pb-6 lg:grid lg:grid-cols-12 lg:items-center lg:gap-10 lg:px-8 lg:pt-12 lg:pb-12">
        <div className="mb-5 lg:col-span-5 lg:mb-0">
          <p className="font-sans text-[length:var(--sc-type-eyebrow)] font-medium uppercase tracking-[0.22em] text-[color:var(--gold-ink)]">
            Sassy Closet · Bay Area
          </p>
          <h2
            id="home-hero-title"
            className="mt-3 font-display text-[2.75rem] font-medium leading-[1.02] text-ink lg:text-[4.5rem]"
          >
            <span lang="vi">Xinh mỗi ngày.</span>
            <span
              lang="en"
              className="mt-1 block font-display text-[1.5rem] font-normal italic leading-tight text-[color:var(--gold-ink)] lg:text-[2rem]"
            >
              Pretty, every day.
            </span>
          </h2>
          <p className="mt-3 max-w-[34ch] font-sans text-[length:var(--sc-type-body)] leading-relaxed text-muted lg:text-[0.9375rem]">
            <span lang="vi" className="block">
              Ren mềm, len xinh, chấm bi và những món nhỏ đáng yêu — chọn riêng cho nàng ở Bay Area.
            </span>
            <span lang="en" className="mt-1 block">
              Soft lace, sweet knits, polka dots and little treats — picked for you in the Bay Area.
            </span>
          </p>
          <a
            href="#home-looks"
            className="mt-5 inline-flex h-11 items-center gap-2 rounded-full bg-ink px-6 font-sans text-[0.8125rem] font-medium tracking-[0.06em] text-paper focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[color:var(--gold-deep)] focus-visible:ring-offset-2 focus-visible:ring-offset-[color:var(--paper)] motion-safe:transition-opacity motion-safe:duration-150 hover:opacity-90"
          >
            <span lang="vi">Xem tủ đồ</span>
            {" · "}
            <span lang="en">Shop the closet</span>
          </a>
        </div>
        <div className="grid h-[300px] grid-cols-[1.35fr_1fr] grid-rows-2 gap-2 lg:col-span-7 lg:h-[540px] lg:gap-3">
          {HERO_TILES.map((tile) => {
            const large = tile.ma === "D01";
            return (
              <Link
                key={tile.ma}
                href={`/m/${tile.ma}`}
                aria-label={HERO_LABEL[tile.ma]}
                className={`group relative block overflow-hidden rounded-[var(--sc-photo-radius)] bg-blush touch-manipulation focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[color:var(--gold-deep)] focus-visible:ring-offset-2 focus-visible:ring-offset-[color:var(--paper)]${large ? " row-span-2" : ""}`}
              >
                <Image
                  src={tile.src}
                  alt=""
                  fill
                  draggable={false}
                  sizes={large ? "(max-width: 1023px) 56vw, 400px" : "(max-width: 1023px) 38vw, 300px"}
                  className="select-none object-cover object-center motion-safe:transition-transform motion-safe:duration-300 motion-safe:group-hover:scale-[1.03]"
                  {...(large ? { priority: true, fetchPriority: "high" as const } : {})}
                />
                <span
                  lang="vi"
                  aria-hidden="true"
                  className="pointer-events-none absolute bottom-2 left-2 rounded-full bg-paper/90 px-2.5 py-1 font-sans text-[0.6875rem] font-medium text-ink"
                >
                  {tile.titleVn}
                </span>
              </Link>
            );
          })}
        </div>
      </div>
      <span id="home-looks" aria-hidden="true" className="block scroll-mt-28" />
    </section>
  );
}
