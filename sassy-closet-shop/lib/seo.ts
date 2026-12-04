import type { Metadata } from "next";
import { categoryCopy, categorySlug } from "@/lib/categories";
import { SITE } from "@/lib/site";
import { siteMode } from "@/lib/site-runtime";
import { resolvableShopOrigin } from "@/lib/shop-origin";
import {
  categoryShareDescription,
  HOME_DESCRIPTION,
  HOME_OG_TITLE,
  HOME_TITLE,
  productOgAlt,
  productShareDescription,
  productShareTitle,
} from "@/lib/trust-copy";
import { canonicalMaSpelling, type MaLetter } from "@/lib/ma";
import type { ShopLook } from "@/lib/shop-look";

export function shopRobots(): Metadata["robots"] {
  return siteMode() === "official"
    ? { index: true, follow: true }
    : { index: false, follow: false };
}

export function shopOrigin(): string {
  return resolvableShopOrigin();
}

export function shopCanonical(path = "/"): string | undefined {
  const origin = shopOrigin();
  if (!origin) {
    return undefined;
  }
  if (path === "/") {
    return origin;
  }
  return `${origin}${path.startsWith("/") ? path : `/${path}`}`;
}

export function absoluteMedia(src: string): string {
  if (src.startsWith("http://") || src.startsWith("https://")) {
    return src;
  }
  const origin = shopOrigin();
  if (!origin) {
    return src;
  }
  return `${origin}${src.startsWith("/") ? src : `/${src}`}`;
}

const OG_LOCALE = {
  locale: "vi_VN",
  alternateLocale: "en_US",
} as const;

function shareImage(path: string, alt: string): NonNullable<Metadata["openGraph"]>["images"] {
  return [
    {
      url: shopCanonical(path) ?? path,
      width: 1200,
      height: 630,
      alt,
      type: "image/jpeg",
    },
  ];
}

export function rootSeo(version?: string): Metadata {
  const origin = shopOrigin();
  const canonical = shopCanonical("/");
  const images = shareImage(withShareVersion("/opengraph-image", version), "Sassy Closet lookbook");
  return {
    metadataBase: origin ? new URL(origin) : undefined,
    title: {
      default: HOME_TITLE,
      template: `%s · ${SITE.name}`,
    },
    description: HOME_DESCRIPTION,
    robots: shopRobots(),
    alternates: canonical ? { canonical } : undefined,
    openGraph: {
      type: "website",
      ...OG_LOCALE,
      siteName: SITE.name,
      title: HOME_OG_TITLE,
      description: HOME_DESCRIPTION,
      url: canonical,
      images,
    },
    twitter: {
      card: "summary_large_image",
      title: HOME_OG_TITLE,
      description: HOME_DESCRIPTION,
      images: images,
    },
    appleWebApp: {
      statusBarStyle: "default",
      title: SITE.name,
    },
    other: {
      "format-detection": "telephone=no, date=no, address=no, email=no",
    },
  };
}

/** Share image path plus ?v=<catalog version>, so a crawler that caches per URL re-fetches after a catalog change. */
function withShareVersion(path: string, version?: string): string {
  const token = version?.trim();
  return token ? `${path}?v=${encodeURIComponent(token)}` : path;
}

function productShareImages(
  product: ShopLook,
  version?: string,
): NonNullable<Metadata["openGraph"]>["images"] {
  return shareImage(withShareVersion(`/share/m/${product.ma}`, version), productOgAlt(product));
}

export function productSeo(product: ShopLook, version?: string): Metadata {
  const ma = canonicalMaSpelling(product.ma);
  const titled = ma === product.ma ? product : { ...product, ma };
  const title = productShareTitle(titled);
  const description = productShareDescription(titled);
  const canonical = shopCanonical(`/m/${ma}`);
  const images = productShareImages(titled, version);
  return {
    title,
    description,
    robots: shopRobots(),
    alternates: canonical ? { canonical } : undefined,
    openGraph: {
      type: "website",
      ...OG_LOCALE,
      siteName: SITE.name,
      title,
      description,
      url: canonical,
      images,
    },
    twitter: {
      card: "summary_large_image",
      title,
      description,
      images,
    },
  };
}

export function categorySeo(type: MaLetter, lookCount?: number, version?: string): Metadata {
  const { label } = categoryCopy(type);
  const slug = categorySlug(type);
  const description = categoryShareDescription(type, lookCount);
  const canonical = shopCanonical(`/c/${slug}`);
  const ogTitle = `${label} · ${SITE.name}`;
  const images = shareImage(withShareVersion(`/share/c/${slug}`, version), ogTitle);
  return {
    title: label,
    description,
    robots: shopRobots(),
    alternates: canonical ? { canonical } : undefined,
    openGraph: {
      type: "website",
      ...OG_LOCALE,
      siteName: SITE.name,
      title: ogTitle,
      description,
      url: canonical,
      images,
    },
    twitter: {
      card: "summary_large_image",
      title: ogTitle,
      description,
      images,
    },
  };
}

export function trustPageSeo(title: string, description: string, path: string, version?: string): Metadata {
  const canonical = shopCanonical(path);
  const images = shareImage(withShareVersion("/opengraph-image", version), `${title} · ${SITE.name}`);
  return {
    title,
    description,
    robots: shopRobots(),
    alternates: canonical ? { canonical } : undefined,
    openGraph: {
      type: "website",
      ...OG_LOCALE,
      siteName: SITE.name,
      title,
      description,
      url: canonical,
      images,
    },
    twitter: {
      card: "summary_large_image",
      title,
      description,
      images,
    },
  };
}

export function categoryJsonLd(
  label: string,
  slug: string,
  products: ShopLook[],
): Record<string, unknown> {
  const canonical = shopCanonical(`/c/${slug}`);
  const itemListElement = products.map((product, index) => {
    const item: Record<string, unknown> = {
      "@type": "ListItem",
      position: index + 1,
      name: productShareTitle(product),
    };
    const url = shopCanonical(`/m/${product.ma}`);
    if (url) {
      item.url = url;
    }
    return item;
  });
  const jsonLd: Record<string, unknown> = {
    "@context": "https://schema.org",
    "@type": "ItemList",
    name: `${label} · ${SITE.name}`,
    numberOfItems: products.length,
    itemListElement,
  };
  if (canonical) {
    jsonLd.url = canonical;
  }
  return jsonLd;
}

/**
 * JSON-LD for a script tag. `<` is written as `\u003c` so a title or URL
 * cannot end the script element. The parsed JSON is unchanged.
 */
export function jsonLdScriptHtml(data: Record<string, unknown>): string {
  return JSON.stringify(data).replace(/</g, "\\u003c");
}

export function notFoundSeo(): Metadata {
  return {
    title: "Not found",
    robots: null,
    alternates: { canonical: null },
  };
}

export function productJsonLd(product: ShopLook): Record<string, unknown> {
  const ma = canonicalMaSpelling(product.ma);
  const titled = ma === product.ma ? product : { ...product, ma };
  const canonical = shopCanonical(`/m/${ma}`);
  const photos = product.images
    .map((image) => absoluteMedia(image.src.trim()))
    .filter((src) => src.length > 0);
  const offer: Record<string, unknown> = {
    "@type": "Offer",
    url: canonical,
  };
  if (product.priceUsd !== null) {
    offer.priceCurrency = "USD";
    offer.price = product.priceUsd.toFixed(2);
  }
  const jsonLd: Record<string, unknown> = {
    "@context": "https://schema.org",
    "@type": "Product",
    name: productShareTitle(titled),
    description: productShareDescription(titled),
    sku: ma,
    inLanguage: "en",
    brand: {
      "@type": "Brand",
      name: SITE.name,
    },
    image: photos.length > 0 ? photos : undefined,
    offers: offer,
  };
  if (canonical) {
    jsonLd.url = canonical;
  }
  return jsonLd;
}

export function organizationJsonLd(facebookPageUrl: string): Record<string, unknown> {
  const canonical = shopCanonical("/");
  const jsonLd: Record<string, unknown> = {
    "@context": "https://schema.org",
    "@type": "Organization",
    name: SITE.name,
    sameAs: [facebookPageUrl],
  };
  if (canonical) {
    jsonLd.url = canonical;
  }
  const logo = shopCanonical("/opengraph-image");
  if (logo) {
    jsonLd.logo = logo;
  }
  return jsonLd;
}
