import { NextResponse } from "next/server";
import { NO_STORE_HEADERS } from "@/lib/http-no-store";
import { PRIVATE_ROBOTS_TAG } from "@/lib/private-robots";

/**
 * Customer shop does not serve catalog admin.
 * Intake writes `sassy-closet-shop/catalog.v1.json` and asks this app to revalidate.
 * The `null` branch is unused. Callers keep their previous bodies so those
 * modules stay typechecked; every HTTP handler returns 404.
 */
export function customerAdminApiClosed(): NextResponse | null {
  return NextResponse.json(
    { ok: false, error: "Not found." },
    {
      status: 404,
      headers: {
        ...NO_STORE_HEADERS,
        "X-Robots-Tag": PRIVATE_ROBOTS_TAG,
      },
    },
  );
}

/**
 * Server actions in app/admin/actions.ts answer this before doing anything.
 * The admin pages already 404; an action id must not write the catalog either.
 * The `null` branch is unused, so action bodies stay typechecked (same as the API).
 */
export function customerAdminActionClosed(): { ok: false; error: string } | null {
  return { ok: false, error: "Not found." };
}

export type CustomerAdminProxyDecision = "continue" | "not-found";

/** Pages and admin APIs 404. POST /api/admin/revalidate stays, and checks a secret. */
export function customerAdminProxyDecision(pathname: string): CustomerAdminProxyDecision {
  if (pathname === "/admin" || pathname.startsWith("/admin/")) {
    return "not-found";
  }
  if (pathname === "/api/admin/revalidate") {
    return "continue";
  }
  if (pathname === "/api/admin" || pathname.startsWith("/api/admin/")) {
    return "not-found";
  }
  return "continue";
}
