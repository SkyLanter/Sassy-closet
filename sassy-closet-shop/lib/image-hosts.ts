/**
 * Hosts a next/image remotePatterns entry will accept. Kept in one place so
 * the config and the catalog test cannot drift. Patterns follow Next's
 * picomatch host rules: `**.example.com` matches a subdomain, not the apex.
 *
 * These hosts are not optimized. Blob, Alicdn, and Catbox URLs carry ?v=
 * that changes on every catalog write; sending them through the Vercel
 * optimizer would re-encode the whole catalog (and used to do it twice,
 * AVIF and WebP) and can exhaust the image quota until photos break.
 * Local /products, /uploads, and /editorial files are the only ones
 * shouldOptimizeImage sends through, and next.config asks for WebP only.
 *
 * Live catalog (62 mãs, 2026-09-28): *.public.blob.vercel-storage.com,
 * img.alicdn.com, litter.catbox.moe. `**.alicdn.com` also covers gw.alicdn.com
 * and the other Alicdn CDNs. files.catbox.moe is the sibling of litter.
 */
export const SHOP_REMOTE_IMAGE_PATTERNS: ReadonlyArray<{
  protocol: "https";
  hostname: string;
}> = [
  { protocol: "https", hostname: "**.public.blob.vercel-storage.com" },
  { protocol: "https", hostname: "**.blob.vercel-storage.com" },
  { protocol: "https", hostname: "**.alicdn.com" },
  { protocol: "https", hostname: "litter.catbox.moe" },
  { protocol: "https", hostname: "files.catbox.moe" },
];

function hostMatches(pattern: string, hostname: string): boolean {
  if (pattern.startsWith("**.")) {
    return hostname.endsWith(`.${pattern.slice(3)}`);
  }
  if (pattern.startsWith("*.")) {
    const suffix = pattern.slice(2);
    if (!hostname.endsWith(`.${suffix}`)) {
      return false;
    }
    const prefix = hostname.slice(0, -(suffix.length + 1));
    return prefix.length > 0 && !prefix.includes(".");
  }
  return hostname === pattern;
}

/** True when next/image remotePatterns will accept this URL. Local paths are not remote. */
export function remoteImageAllowed(src: string): boolean {
  let url: URL;
  try {
    url = new URL(src);
  } catch {
    return false;
  }
  if (url.protocol !== "https:") {
    return false;
  }
  const hostname = url.hostname.toLowerCase();
  return SHOP_REMOTE_IMAGE_PATTERNS.some(
    (pattern) => pattern.protocol === "https" && hostMatches(pattern.hostname, hostname),
  );
}

/** A declared raster type. Missing, empty, and SVG are not images. */
export function declaredRasterImageType(header: string | null): string | null {
  const raw = (header ?? "").split(";")[0]?.trim().toLowerCase() ?? "";
  if (!raw.startsWith("image/") || raw === "image/svg+xml") {
    return null;
  }
  return raw;
}

const REMOTE_IMAGE_REDIRECT_HOPS = 2;
const REMOTE_IMAGE_REDIRECT_STATUS = new Set([301, 302, 303, 307, 308]);

/** Same host, still https, still on the shop image allowlist. Anything else is not followed. */
function sameHostAllowedImage(current: string, location: string | null): string | null {
  if (!location?.trim()) {
    return null;
  }
  let from: URL;
  let next: URL;
  try {
    from = new URL(current);
    next = new URL(location, current);
  } catch {
    return null;
  }
  if (next.host !== from.host) {
    return null;
  }
  if (!remoteImageAllowed(next.href)) {
    return null;
  }
  return next.href;
}

/**
 * Fetch one allowlisted https image.
 * Redirects are manual: only a same-host https URL that `remoteImageAllowed` accepts is followed.
 */
export async function fetchAllowedRemoteImage(
  src: string,
  init: RequestInit = {},
  fetchImpl: typeof fetch = fetch,
): Promise<Response | null> {
  if (!remoteImageAllowed(src)) {
    return null;
  }
  let current = src;
  for (let hop = 0; hop <= REMOTE_IMAGE_REDIRECT_HOPS; hop += 1) {
    const response = await fetchImpl(current, { ...init, redirect: "manual" });
    if (!REMOTE_IMAGE_REDIRECT_STATUS.has(response.status)) {
      return response;
    }
    const next = sameHostAllowedImage(current, response.headers.get("location"));
    if (!next) {
      return null;
    }
    current = next;
  }
  return null;
}

/** Same-origin paths only. Remote catalog URLs stay a plain img. */
export function shouldOptimizeImage(src: string): boolean {
  return src.startsWith("/") && !src.startsWith("//");
}

export function hostnameOfImageSrc(src: string): string | null {
  if (!src.startsWith("http://") && !src.startsWith("https://")) {
    return null;
  }
  try {
    return new URL(src).hostname.toLowerCase();
  } catch {
    return null;
  }
}
