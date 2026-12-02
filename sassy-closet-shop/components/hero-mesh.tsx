import Image from "next/image";
import Link from "next/link";
import { SKIP_TO_LOOKS } from "@/lib/pdp-copy";

/** Home hero: bilingual brand type + D01/A13/A03 catalog collage. */

const HERO_TILES = [
  {
    ma: "D01",
    href: "/m/D01",
    src: "/products/D01/cover.jpg",
    captionVn: "Đầm hồng WITHMIN",
    captionEn: "Pink WITHMIN dress",
    priority: true,
    sizes: "(max-width: 1023px) 66vw, 640px",
    frame: "relative col-span-2 row-span-2 min-h-0",
    objectPosition: "object-center",
  },
  {
    ma: "A13",
    href: "/m/A13",
    src: "/products/A13/cover.jpg",
    captionVn: "Áo len mèo hoa",
    captionEn: "Pink floral kitten knit",
    priority: false,
    sizes: "(max-width: 1023px) 32vw, 320px",
    frame: "relative min-h-0",
    objectPosition: "object-center",
  },
  {
    ma: "A03",
    href: "/m/A03",
    src: "/products/A03/cover.jpg",
    captionVn: "Áo bèo kem",
    captionEn: "Ivory ruffle blouse",
    priority: false,
    sizes: "(max-width: 1023px) 32vw, 320px",
    frame: "relative min-h-0",
    objectPosition: "object-center",
  },
] as const;

export function HeroEditorial() {
  return (
    <section className="hero-editorial relative isolate overflow-hidden">
      <div className="ky-gutter mx-auto grid max-w-7xl gap-6 py-6 sm:gap-8 sm:py-8 lg:grid-cols-12 lg:items-stretch lg:gap-x-10 lg:py-10">
        <div className="order-1 lg:col-span-4 lg:col-start-1 lg:row-start-1 lg:self-start">
          <p
            className="font-sans text-[11px] font-medium uppercase tracking-[0.22em] text-gold-ink"
            translate="no"
          >
            Sassy Closet
          </p>
          <h2
            className="mt-3 font-display text-[3.25rem] font-medium leading-[0.92] tracking-[0.01em] text-balance text-ink sm:text-6xl lg:text-[4.5rem]"
            lang="vi"
          >
            Look trong tủ
          </h2>
          <p className="mt-3 max-w-[16rem] font-sans text-[15px] leading-relaxed text-ink" lang="en">
            Looks from the closet.
          </p>
        </div>
        <ul className="order-2 grid aspect-[9/8] grid-cols-3 grid-rows-2 gap-2 sm:gap-3 lg:col-span-8 lg:col-start-5 lg:row-span-2 lg:row-start-1">
          {HERO_TILES.map((tile) => (
            <li key={tile.ma} className={tile.frame}>
              <Link
                href={tile.href}
                className="group absolute inset-0 block touch-manipulation focus-visible:outline focus-visible:outline-[3px] focus-visible:outline-offset-2"
                translate="no"
              >
                <Image
                  src={tile.src}
                  alt=""
                  fill
                  draggable={false}
                  sizes={tile.sizes}
                  className={`select-none object-cover ${tile.objectPosition} motion-safe:transition-opacity motion-safe:duration-150 motion-safe:hover-hover:group-hover:opacity-[0.97]`}
                  priority={tile.priority}
                  fetchPriority={tile.priority ? "high" : "auto"}
                />
                <p className="pointer-events-none absolute inset-x-0 bottom-0 line-clamp-2 bg-paper/95 px-2 py-1.5 text-[10px] leading-snug tracking-[0.04em] text-ink sm:text-[11px]">
                  <span lang="vi">{tile.captionVn}</span>
                  <span className="text-gold-ink"> · </span>
                  <span lang="en">{tile.captionEn}</span>
                </p>
              </Link>
            </li>
          ))}
        </ul>
        <a
          href="#home-looks"
          className="order-3 inline-flex min-h-11 touch-manipulation items-center self-start font-sans text-[11px] font-medium uppercase tracking-[0.18em] text-ink underline decoration-gold/70 underline-offset-[6px] focus-visible:outline focus-visible:outline-[3px] focus-visible:outline-offset-2 motion-safe:transition-colors motion-safe:duration-150 motion-safe:hover-hover:hover:text-gold-ink lg:col-span-4 lg:col-start-1 lg:row-start-2 lg:self-end"
        >
          {SKIP_TO_LOOKS}
        </a>
      </div>
    </section>
  );
}
