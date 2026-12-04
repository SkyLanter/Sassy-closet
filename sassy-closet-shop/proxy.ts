import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { customerAdminProxyDecision } from "@/lib/customer-admin-closed";
import { undecodablePathname } from "@/lib/encoded-path";
import { isOffLiveSell } from "@/lib/held-incomplete";
import { encodeShopSearchHeader, SHOP_SEARCH_HEADER } from "@/lib/look-search";
import { canonicalCategoryPath, canonicalMaPath } from "@/lib/ma-url";
import { isShopPrivateSurface, PRIVATE_ROBOTS_TAG } from "@/lib/private-robots";

export function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;
  if (customerAdminProxyDecision(pathname) === "not-found") {
    return new NextResponse(null, {
      status: 404,
      headers: {
        "Cache-Control": "private, no-store, no-cache, max-age=0, must-revalidate",
        "CDN-Cache-Control": "private, no-store",
        "Vercel-CDN-Cache-Control": "private, no-store",
        "X-Robots-Tag": PRIVATE_ROBOTS_TAG,
      },
    });
  }
  // A percent escape that cannot decode is not a page. Answer 404 here so the
  // router never decodes the segment (which throws and becomes a 500).
  if (undecodablePathname(pathname)) {
    return new NextResponse("Not found", {
      status: 404,
      headers: {
        "Cache-Control": "private, no-store, no-cache, max-age=0, must-revalidate",
        "CDN-Cache-Control": "private, no-store",
        "Vercel-CDN-Cache-Control": "private, no-store",
        "Content-Type": "text/plain; charset=utf-8",
        "X-Robots-Tag": PRIVATE_ROBOTS_TAG,
      },
    });
  }
  const maCanon = canonicalMaPath(pathname);
  if (maCanon) {
    // A held / never-listed mã must not reveal itself through a redirect.
    const maMatch = maCanon.match(/^(?:\/share)?\/m\/([^/]+)/);
    if (maMatch && isOffLiveSell(maMatch[1] ?? "")) {
      return new NextResponse("Not found", {
        status: 404,
        headers: {
          "Cache-Control": "private, no-store, no-cache, max-age=0, must-revalidate",
          "CDN-Cache-Control": "private, no-store",
          "Vercel-CDN-Cache-Control": "private, no-store",
          "Content-Type": "text/plain; charset=utf-8",
          "X-Robots-Tag": PRIVATE_ROBOTS_TAG,
        },
      });
    }
    const url = request.nextUrl.clone();
    url.pathname = maCanon;
    return NextResponse.redirect(url, 308);
  }
  const categoryCanon = canonicalCategoryPath(pathname);
  if (categoryCanon) {
    const url = request.nextUrl.clone();
    url.pathname = categoryCanon;
    return NextResponse.redirect(url, 308);
  }

  const requestHeaders = new Headers(request.headers);
  const query = pathname === "/" ? (request.nextUrl.searchParams.get("q") ?? "").trim() : "";
  if (query) {
    requestHeaders.set(SHOP_SEARCH_HEADER, encodeShopSearchHeader(query));
  } else {
    requestHeaders.delete(SHOP_SEARCH_HEADER);
  }

  const response = NextResponse.next({
    request: { headers: requestHeaders },
  });
  response.headers.set("Cache-Control", "private, no-store, no-cache, max-age=0, must-revalidate");
  response.headers.set("CDN-Cache-Control", "private, no-store");
  response.headers.set("Vercel-CDN-Cache-Control", "private, no-store");
  if (isShopPrivateSurface(pathname)) {
    response.headers.set("X-Robots-Tag", PRIVATE_ROBOTS_TAG);
  }
  return response;
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|icon.svg|editorial/|uploads/).*)"],
};
