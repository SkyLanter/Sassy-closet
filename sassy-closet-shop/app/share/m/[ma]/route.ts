import { permanentRedirect } from "next/navigation";
import { coverSrc } from "@/lib/product-media";
import { decideMaRoute } from "@/lib/ma-url";
import { findShopProduct, getCatalogDocument } from "@/lib/products";
import { renderShareCard } from "@/lib/og-card";
import { productShareCardCopy } from "@/lib/share-card";
import { loadSharePhoto } from "@/lib/share-photo";
import { shopVisibleLooks } from "@/lib/site-settings";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(
  request: Request,
  context: { params: Promise<{ ma: string }> },
) {
  let redirectTo: string | null = null;
  try {
    const { ma } = await context.params;
    const document = await getCatalogDocument();
    const decision = decideMaRoute(
      `/share/m/${ma}`,
      document.products.map((item) => item.ma),
    );
    if (decision?.kind === "redirect") {
      redirectTo = decision.location;
    } else {
      const product = findShopProduct(shopVisibleLooks(document.products), ma);
      if (!product) {
        return new Response("Not found", {
          status: 404,
          headers: { "content-type": "text/plain; charset=utf-8" },
        });
      }
      const photo = await loadSharePhoto(coverSrc(product), { requestUrl: request.url });
      return await renderShareCard({ ...productShareCardCopy(product), photo });
    }
  } catch (error) {
    console.error("share product card failed", error instanceof Error ? error.message : "error");
    return new Response(null, {
      status: 503,
      headers: {
        "Cache-Control": "no-store",
        "Retry-After": "300",
      },
    });
  }
  if (redirectTo) {
    permanentRedirect(redirectTo);
  }
  return renderShareCard({ ...homeShareCardFields(), photo: null });
}
