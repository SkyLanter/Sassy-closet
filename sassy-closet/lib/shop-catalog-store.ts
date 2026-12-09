import { readFile, writeFile } from "node:fs/promises";
import { BlobPreconditionFailedError, get, put } from "@vercel/blob";
import {
  SHOP_CATALOG_BLOB_PATH,
  ShopCatalogConflictError,
  listShopCatalog,
  type ShopCatalogList,
  type ShopCatalogPort,
} from "@/lib/shop-catalog";
import { isMissingBlobError } from "@/lib/store-backend";

type ShopBlobSdk = { get: typeof get; put: typeof put };

function isMissingFile(error: unknown): boolean {
  return typeof error === "object" && error !== null && "code" in error && error.code === "ENOENT";
}

export function createFileShopCatalogPort(filePath: string): ShopCatalogPort {
  return {
    async read() {
      try {
        const text = await readFile(filePath, "utf8");
        return JSON.parse(text) as unknown;
      } catch (error) {
        if (isMissingFile(error)) {
          return null;
        }
        throw error;
      }
    },
    async write(body) {
      await writeFile(filePath, body, "utf8");
      return { url: `file://${filePath}` };
    },
  };
}

/**
 * Uses SHOP_BLOB_READ_WRITE_TOKEN only. The SDK `token` option wins over the
 * intake project's BLOB_READ_WRITE_TOKEN / BLOB_STORE_ID, so this writes the
 * shop store at sassy-closet-shop/catalog.v1.json.
 * Writes use Blob ifMatch on the ETag of the last read, because a public get can
 * come from the CDN for up to ~60 s after an overwrite (useCache:false is ignored
 * for public blobs). One port per request. `sdk` is a test seam only.
 */
export function createVercelShopCatalogPort(token: string, sdk: ShopBlobSdk = { get, put }): ShopCatalogPort {
  let readEtag: string | null = null;
  return {
    async read() {
      readEtag = null;
      try {
        const result = await sdk.get(SHOP_CATALOG_BLOB_PATH, {
          access: "public",
          token,
          useCache: false,
        });
        if (!result || result.statusCode !== 200 || !result.stream) {
          return null;
        }
        const text = await new Response(result.stream).text();
        const document = JSON.parse(text) as unknown;
        readEtag = result.blob.etag || null;
        return document;
      } catch (error) {
        const status =
          typeof error === "object" && error !== null && "statusCode" in error
            ? Number(error.statusCode)
            : 0;
        if (status === 404 || isMissingBlobError(error)) {
          return null;
        }
        throw error;
      }
    },
    async write(body) {
      const ifMatch = readEtag;
      readEtag = null;
      if (!ifMatch) {
        throw new ShopCatalogConflictError();
      }
      let blob: Awaited<ReturnType<ShopBlobSdk["put"]>>;
      try {
        blob = await sdk.put(SHOP_CATALOG_BLOB_PATH, body, {
          access: "public",
          token,
          addRandomSuffix: false,
          allowOverwrite: true,
          contentType: "application/json",
          cacheControlMaxAge: 0,
          ifMatch,
        });
      } catch (error) {
        if (error instanceof BlobPreconditionFailedError) {
          throw new ShopCatalogConflictError();
        }
        throw error;
      }
      if (!blob.url) {
        throw new Error("Blob put returned no URL");
      }
      return { url: blob.url };
    },
  };
}

export function shopCatalogPortFromEnv(): { ok: true; port: ShopCatalogPort } | { ok: false; error: string } {
  const token = process.env.SHOP_BLOB_READ_WRITE_TOKEN?.trim() ?? "";
  if (token) {
    return { ok: true, port: createVercelShopCatalogPort(token) };
  }
  if (process.env.VERCEL === "1") {
    return { ok: false, error: "Shop catalog storage is not configured." };
  }
  const file = process.env.SHOP_CATALOG_FILE?.trim() ?? "";
  if (file) {
    return { ok: true, port: createFileShopCatalogPort(file) };
  }
  return { ok: false, error: "Shop catalog storage is not configured." };
}

export async function loadShopCatalogForAdmin(): Promise<ShopCatalogList> {
  const selected = shopCatalogPortFromEnv();
  if (!selected.ok) {
    return selected;
  }
  let document: unknown;
  try {
    document = await selected.port.read();
  } catch {
    return { ok: false, error: "Shop catalog storage could not be reached." };
  }
  if (document === null) {
    return { ok: false, error: "Shop catalog is missing." };
  }
  return listShopCatalog(document);
}
