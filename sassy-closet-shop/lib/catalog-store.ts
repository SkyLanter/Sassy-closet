import { CATALOG_MEMO_TTL_MS, createTtlMemo } from "@/lib/cache-policy";
import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { get, list, put } from "@vercel/blob";
import { createClient } from "@vercel/kv";
import localProductFiles from "@/data/local-product-files.json";
import seedCatalog from "@/data/products.json";
import {
  getCatalogBlobPath,
  isMissingBlobError,
  readCatalogFromBlobPort,
  readJsonFromBlobPort,
  vercelBlobGetDisposition,
  writeCatalogToBlobPort,
  type BlobCatalogPort,
} from "@/lib/blob-catalog";
import { assertLiveCatalogIntegrity, CatalogCorruptError, isCatalogCorruptError } from "@/lib/catalog-integrity";
import { presentLockedBossPrices } from "@/lib/sell-contract";
import { applyHubColorNames } from "@/lib/hub-import";
import { applyRecordedHubSourceLink } from "@/lib/hub-source-links";
import { catalogShaOf, isInPlaceCoverPath } from "@/lib/catalog-sha";
import { srcBelongsToMa } from "@/lib/product-media";
import { catalogBlobPath, catalogBlobPrefix, catalogImagePrefix, catalogKvKey, isKnownSeedMa } from "@/lib/catalog-contract";
import { canonicalMaSpelling } from "@/lib/ma";
import { TYPE_LABELS } from "@/lib/catalog";
import { customerOpsVoiceHit } from "@/lib/public-safety";
import {
  BLOB_READBACK_DELAYS_MS,
  catalogFieldDiffs,
  waitMs,
} from "@/lib/catalog-roundtrip";
import {
  assertCanonicalSerializedCatalog,
  parseCatalogDocument,
  stampCatalogUpdatedAt,
  toCatalogDocumentJson,
} from "@/lib/product-parse";
import type { CatalogBackend, CatalogStorageInfo } from "@/lib/storage-info";
import type { CatalogDocument, Product } from "@/lib/types";

export type { CatalogBackend, CatalogStorageInfo };

const LOCAL_CATALOG_REL = path.join("data", "live-catalog.json");

function blobConfigured(): boolean {
  return Boolean(process.env.BLOB_READ_WRITE_TOKEN?.trim());
}

function kvClient() {
  const url = process.env.KV_REST_API_URL?.trim();
  const token = process.env.KV_REST_API_TOKEN?.trim();
  if (!url || !token) {
    return null;
  }
  return createClient({ url, token });
}

function kvConfigured(): boolean {
  return kvClient() !== null;
}

function onVercel(): boolean {
  return process.env.VERCEL === "1";
}

function localPersistAllowed(): boolean {
  return !onVercel();
}

export function getCatalogStorageInfo(): CatalogStorageInfo {
  if (blobConfigured()) {
    return { backend: "blob", canWrite: true, canUpload: true };
  }
  if (kvConfigured()) {
    return { backend: "kv", canWrite: true, canUpload: false };
  }
  if (localPersistAllowed()) {
    return { backend: "local", canWrite: true, canUpload: true };
  }
  return { backend: "seed", canWrite: false, canUpload: false };
}

export function getSeedDocument(): CatalogDocument {
  const parsed = parseCatalogDocument(seedCatalog);
  return parseCatalogDocument({
    ...parsed,
    products: applyHubColorNames(parsed.products),
  });
}

export function getSeedProducts(): Product[] {
  return getSeedDocument().products;
}

/** Seed row for this mã under S06 / S6 / s006. The stored spelling is left as written. */
function seedByCanonicalMa(): Map<string, Product> {
  return new Map(getSeedDocument().products.map((product) => [canonicalMaSpelling(product.ma), product]));
}

/**
 * Hub ten always show the real intake files in `public/products/{MA}/`.
 * Stale Blob URLs (AI covers) and another mã’s folder never win on the shop.
 * A short or padded spelling of the same hub mã (`A2`, `A002`) is still that hub.
 */
export function overlaySeedHubGalleries(document: CatalogDocument): CatalogDocument {
  const seedByMa = seedByCanonicalMa();
  return {
    ...document,
    products: document.products.map((product) => {
      const ownImages = product.images.filter((image) => srcBelongsToMa(image.src, product.ma));
      const next =
        ownImages.length === product.images.length ? product : { ...product, images: ownImages };
      const key = canonicalMaSpelling(product.ma);
      const seed = seedByMa.get(key);
      if (seed && isKnownSeedMa(key) && seed.images.length > 0) {
        return { ...next, images: seed.images };
      }
      return next;
    }),
  };
}

function extraDescriptionIsPlaceholder(product: Product): boolean {
  const labels = TYPE_LABELS[product.type];
  const en = product.descriptionEn.trim();
  const vn = product.descriptionVn.trim();
  if (!en && !vn) {
    return false;
  }
  if (en === labels.en && (vn === labels.vn || vn === "")) {
    return true;
  }
  if (vn === labels.vn && (en === labels.en || en === "")) {
    return true;
  }
  return false;
}

/** A stored title or description wins. Seed copy fills a blank field only. */
function storedCopyOrSeed(stored: string, seedCopy: string): string {
  if (stored.trim()) {
    return stored;
  }
  return seedCopy;
}

/** Known seed mãs keep Blob title and description. Seed fills a blank. Extra mãs drop ops / filler — blank if nothing real. */
export function overlayCustomerStockVoice(document: CatalogDocument): CatalogDocument {
  const seedByMa = seedByCanonicalMa();
  return {
    ...document,
    products: document.products.map((product) => {
      const key = canonicalMaSpelling(product.ma);
      const seed = seedByMa.get(key);
      if (seed && isKnownSeedMa(key)) {
        const titleEn = storedCopyOrSeed(product.titleEn, seed.titleEn);
        const titleVn = storedCopyOrSeed(product.titleVn, seed.titleVn);
        const descriptionEn = storedCopyOrSeed(product.descriptionEn, seed.descriptionEn);
        const descriptionVn = storedCopyOrSeed(product.descriptionVn, seed.descriptionVn);
        if (
          titleEn === product.titleEn &&
          titleVn === product.titleVn &&
          descriptionEn === product.descriptionEn &&
          descriptionVn === product.descriptionVn
        ) {
          return product;
        }
        return {
          ...product,
          titleEn,
          titleVn,
          descriptionEn,
          descriptionVn,
        };
      }
      const liveCopy = `${product.titleEn} ${product.titleVn} ${product.descriptionEn} ${product.descriptionVn}`;
      if (!customerOpsVoiceHit(liveCopy) && !extraDescriptionIsPlaceholder(product)) {
        return product;
      }
      return {
        ...product,
        descriptionEn: "",
        descriptionVn: "",
      };
    }),
  };
}

const CLEANED_LOCAL_COVERS = ["A16", "D04", "S09", "V01"] as const;

/**
 * Files under public/products, written at build time.
 * Vercel serverless functions do not have that folder on disk, so reading
 * it during a request would hide photos the deployment actually serves.
 */
const LOCAL_PRODUCT_FILES = new Set<string>(localProductFiles);

/**
 * These extras live on Blob covers. The cleaned JPEGs are in
 * public/products, so the shop src becomes that local cover only.
 */
export function overlayCleanedExtraCovers(document: CatalogDocument): CatalogDocument {
  return {
    ...document,
    products: document.products.map((product) => {
      if (!(CLEANED_LOCAL_COVERS as readonly string[]).includes(product.ma)) {
        return product;
      }
      const local = `/products/${product.ma}/cover.jpg`;
      if (!LOCAL_PRODUCT_FILES.has(`${product.ma}/cover.jpg`)) {
        return product;
      }
      let changed = false;
      const images = product.images.map((image) => {
        const pathOnly = (image.src.split("?")[0] ?? image.src).trim();
        const isThisCover =
          pathOnly.endsWith(`/${product.ma}/cover.jpg`) ||
          pathOnly.endsWith(`/${product.ma}/cover.jpeg`);
        if (!isThisCover || pathOnly === local) {
          return image;
        }
        changed = true;
        return { ...image, src: local };
      });
      if (!changed) {
        return product;
      }
      return { ...product, images };
    }),
  };
}

/**
 * B01 is not a hub mã, so the live record keeps its price, names, and files.
 * Seed color tags still win on the same filename (cover Pink, photo-4 Blue).
 */
const SEED_PHOTO_COLOR_TAG_MAS = ["B01"] as const;

export function overlaySeedPhotoColorTags(document: CatalogDocument): CatalogDocument {
  const seedByMa = seedByCanonicalMa();
  return {
    ...document,
    products: document.products.map((product) => {
      const key = canonicalMaSpelling(product.ma);
      if (!(SEED_PHOTO_COLOR_TAG_MAS as readonly string[]).includes(key)) {
        return product;
      }
      const seed = seedByMa.get(key);
      if (!seed) {
        return product;
      }
      const allowed = new Set(product.colors.map((color) => color.id));
      const seedColorByFile = new Map(
        seed.images.map((image) => [imageFileName(image.src), image.colorId]),
      );
      let changed = false;
      const images = product.images.map((image) => {
        const seedColorId = seedColorByFile.get(imageFileName(image.src));
        if (seedColorId === undefined) {
          return image;
        }
        if (seedColorId !== null && !allowed.has(seedColorId)) {
          return image;
        }
        if (image.colorId === seedColorId) {
          return image;
        }
        changed = true;
        return { ...image, colorId: seedColorId };
      });
      if (!changed) {
        return product;
      }
      return { ...product, images };
    }),
  };
}

function imageFileName(src: string): string {
  const pathOnly = (src.split("?")[0] ?? src).trim();
  return pathOnly.split("/").pop() ?? pathOnly;
}

/** Drop /products/mã/file slides missing from the build-time file list, so a removed duplicate does not 404. */
function omitMissingLocalPhotos(document: CatalogDocument): CatalogDocument {
  return {
    ...document,
    products: document.products.map((product) => {
      const images = product.images.filter((image) => localProductFileExists(image.src));
      if (images.length === product.images.length) {
        return product;
      }
      return {
        ...product,
        images: images.map((image, index) => ({ ...image, order: index + 1 })),
      };
    }),
  };
}

function localProductFileExists(src: string): boolean {
  const pathOnly = (src.split("?")[0] ?? "").trim();
  const match = pathOnly.match(/^\/products\/([^/]+)\/([^/]+)$/);
  if (!match) {
    return true;
  }
  const folder = match[1] ?? "";
  const file = match[2] ?? "";
  if (folder.includes("..") || file.includes("..") || file !== path.basename(file)) {
    return true;
  }
  return LOCAL_PRODUCT_FILES.has(`${folder}/${file}`);
}

function hydrateLiveCatalog(document: CatalogDocument): CatalogDocument {
  const withSeedPhotos = overlaySeedHubGalleries(document);
  const withLocalCovers = overlayCleanedExtraCovers(withSeedPhotos);
  const withFiles = omitMissingLocalPhotos(withLocalCovers);
  const withPhotoTags = overlaySeedPhotoColorTags(withFiles);
  const withSeedCopy = overlayCustomerStockVoice(withPhotoTags);
  return parseCatalogDocument({
    ...withSeedCopy,
    products: applyHubColorNames(withSeedCopy.products).map(applyRecordedHubSourceLink),
  });
}

function localCatalogPath(): string {
  return path.join(process.cwd(), LOCAL_CATALOG_REL);
}

type VercelBlobClient = {
  get: typeof get;
  list: typeof list;
  put: typeof put;
};

export function createVercelBlobPort(
  client: VercelBlobClient = { get, list, put },
): BlobCatalogPort {
  return {
    async put(pathname, body) {
      const blob = await client.put(pathname, body, {
        access: "public",
        addRandomSuffix: false,
        allowOverwrite: true,
        contentType: "application/json",
        cacheControlMaxAge: 0,
      });
      return { url: blob.url, downloadUrl: blob.downloadUrl };
    },
    async list(prefix) {
      const blobs: { pathname: string; url: string }[] = [];
      let cursor: string | undefined;
      let pages = 0;
      do {
        const page = await client.list({ prefix, limit: 100, cursor });
        for (const blob of page.blobs) {
          blobs.push({ pathname: blob.pathname, url: blob.url });
        }
        cursor = page.hasMore ? page.cursor : undefined;
        pages += 1;
      } while (cursor && pages < 8);
      return blobs;
    },
    async fetchJson(url) {
      const response = await fetch(url, {
        cache: "no-store",
        headers: { "Cache-Control": "no-cache", Pragma: "no-cache" },
      });
      if (!response.ok) {
        throw new Error(`Blob catalog fetch failed (${response.status})`);
      }
      return response.json();
    },
    async getJson(pathname) {
      let result: Awaited<ReturnType<typeof get>>;
      try {
        result = await client.get(pathname, { access: "public", useCache: false });
      } catch (error) {
        if (isMissingBlobError(error)) {
          return null;
        }
        throw error;
      }
      const disposition = vercelBlobGetDisposition(result);
      switch (disposition) {
        case "missing":
          return null;
        case "ok": {
          if (!result || result.statusCode !== 200 || !result.stream) {
            throw new Error("Blob catalog read failed");
          }
          const text = await new Response(result.stream).text();
          return JSON.parse(text) as unknown;
        }
        case "down":
          throw new Error("Blob catalog read failed");
        default: {
          const _exhaustive: never = disposition;
          throw new Error(_exhaustive);
        }
      }
    },
  };
}

async function readBlobCatalog(): Promise<CatalogDocument | null> {
  if (!blobConfigured()) {
    return null;
  }
  const document = await readCatalogFromBlobPort(createVercelBlobPort());
  return document ? presentLockedBossPrices(hydrateLiveCatalog(document)) : null;
}

async function readKvCatalog(): Promise<CatalogDocument | null> {
  const client = kvClient();
  if (!client) {
    return null;
  }
  const raw = await client.get<unknown>(catalogKvKey());
  if (raw === null || raw === undefined) {
    return null;
  }
  try {
    return presentLockedBossPrices(hydrateLiveCatalog(parseCatalogDocument(raw)));
  } catch (error) {
    const detail = error instanceof Error ? error.message : "invalid catalog.v1";
    throw new CatalogCorruptError(`KV catalog is corrupt and will not fall back to seed. ${detail}`);
  }
}

async function readLocalCatalog(): Promise<CatalogDocument | null> {
  if (!localPersistAllowed()) {
    return null;
  }
  try {
    const text = await readFile(localCatalogPath(), "utf8");
    const raw: unknown = JSON.parse(text);
    try {
      return presentLockedBossPrices(hydrateLiveCatalog(parseCatalogDocument(raw)));
    } catch (error) {
      const detail = error instanceof Error ? error.message : "invalid catalog.v1";
      throw new CatalogCorruptError(
        `Live catalog file is corrupt and will not fall back to seed. ${detail}`,
      );
    }
  } catch (error) {
    if (error && typeof error === "object" && "code" in error && error.code === "ENOENT") {
      return null;
    }
    if (isCatalogCorruptError(error)) {
      throw error;
    }
    throw new CatalogCorruptError(
      `Live catalog file could not be read and will not fall back to seed. ${
        error instanceof Error ? error.message : "read failed"
      }`,
    );
  }
}

async function writeLocalCatalogFile(json: string): Promise<void> {
  const file = localCatalogPath();
  await mkdir(path.dirname(file), { recursive: true });
  await writeFile(file, json, "utf8");
}

function documentsMatch(left: CatalogDocument, right: CatalogDocument): boolean {
  return toCatalogDocumentJson(left) === toCatalogDocumentJson(right);
}

function persistMismatchError(
  prefix: string,
  expected: CatalogDocument,
  actual: CatalogDocument,
): string {
  const diffs = catalogFieldDiffs(expected, actual);
  const detail = diffs.length > 0 ? diffs.join("; ") : "serialized JSON differed";
  return `${prefix} ${detail}`;
}

export type CatalogReadRecord = {
  document: CatalogDocument;
  source: CatalogBackend;
};

/**
 * One catalog. Seed is bootstrap only — if a live document exists (Blob, KV, or
 * local file), that document is the shop and admin source of truth, even when
 * it differs from data/products.json.
 */

/**
 * Stored catalog bytes only (Blob/KV/local) — no shop hydrate overlays.
 * Hub copy / backups must use this so seed photos/prices never stamp live identity.
 * When Blob is configured, a Blob read error throws: KV and data/live-catalog.json
 * are older copies, and a write script must never edit one and push it over live.
 * A real Blob miss (null) still falls through. `blobPort` is a test seam only.
 */
export async function readStoredCatalogRecord(
  options: { blobPort?: BlobCatalogPort } = {},
): Promise<CatalogReadRecord | null> {
  if (blobConfigured()) {
    try {
      const document = await readCatalogFromBlobPort(options.blobPort ?? createVercelBlobPort());
      if (document) {
        return { document: parseCatalogDocument(document), source: "blob" };
      }
    } catch (error) {
      if (isCatalogCorruptError(error)) {
        throw error;
      }
      console.error("Stored Blob catalog read failed.", error);
      throw new Error(
        "Stored Blob catalog read failed; not falling back to KV or the local file. Retry when Blob is reachable.",
        { cause: error },
      );
    }
  }

  const client = kvClient();
  if (client) {
    try {
      const raw = await client.get<unknown>(catalogKvKey());
      if (raw !== null && raw !== undefined) {
        try {
          return { document: parseCatalogDocument(raw), source: "kv" };
        } catch (error) {
          const detail = error instanceof Error ? error.message : "invalid catalog.v1";
          throw new CatalogCorruptError(`Stored KV catalog is corrupt and will not fall back. ${detail}`);
        }
      }
    } catch (error) {
      if (isCatalogCorruptError(error)) {
        throw error;
      }
      console.error("Stored KV catalog read failed.", error);
    }
  }

  if (localPersistAllowed()) {
    try {
      const text = await readFile(localCatalogPath(), "utf8");
      try {
        return { document: parseCatalogDocument(JSON.parse(text) as unknown), source: "local" };
      } catch (error) {
        const detail = error instanceof Error ? error.message : "invalid catalog.v1";
        throw new CatalogCorruptError(
          `Stored local catalog file is corrupt and will not fall back. ${detail}`,
        );
      }
    } catch (error) {
      if (error && typeof error === "object" && "code" in error && (error as { code?: string }).code === "ENOENT") {
        return null;
      }
      if (isCatalogCorruptError(error)) {
        throw error;
      }
      console.error("Stored local catalog read failed.", error);
    }
  }

  return null;
}

export function afterBlobReadError(kind: "corrupt" | "down"): "rethrow" | "generic-fail" {
  switch (kind) {
    case "corrupt":
      return "rethrow";
    case "down":
      return "generic-fail";
    default: {
      const _exhaustive: never = kind;
      return _exhaustive;
    }
  }
}

async function readLiveCatalogRecordFresh(): Promise<CatalogReadRecord> {
  try {
    const fromBlob = await readBlobCatalog();
    if (fromBlob) {
      return { document: fromBlob, source: "blob" };
    }
  } catch (error) {
    const decision = afterBlobReadError(isCatalogCorruptError(error) ? "corrupt" : "down");
    switch (decision) {
      case "rethrow":
        throw error;
      case "generic-fail":
        console.error("Live Blob catalog read failed; not serving seed.");
        throw new Error("Catalog read failed");
      default: {
        const _exhaustive: never = decision;
        throw new Error(_exhaustive);
      }
    }
  }

  try {
    const fromKv = await readKvCatalog();
    if (fromKv) {
      return { document: fromKv, source: "kv" };
    }
  } catch (error) {
    if (isCatalogCorruptError(error)) {
      throw error;
    }
    console.error("Live KV catalog read failed; trying local/seed.", error);
  }

  try {
    const fromLocal = await readLocalCatalog();
    if (fromLocal) {
      return { document: fromLocal, source: "local" };
    }
  } catch (error) {
    if (isCatalogCorruptError(error)) {
      throw error;
    }
    console.error("Live local catalog read failed; using seed.", error);
  }

  return { document: presentLockedBossPrices(getSeedDocument()), source: "seed" };
}

const liveCatalogMemo = createTtlMemo<CatalogReadRecord>(CATALOG_MEMO_TTL_MS);

/** Drop the per-instance catalog memo (after any write / refreshShop). */
export function invalidateLiveCatalogMemo(): void {
  liveCatalogMemo.clear();
}

/** Always-fresh read (admin, save, rename, import). */
export async function readLiveCatalogRecord(): Promise<CatalogReadRecord> {
  return readLiveCatalogRecordFresh();
}

/**
 * Shop read: at most one Blob/KV catalog read per instance per
 * CATALOG_MEMO_TTL_MS. Same document, same prices — only fewer fetches.
 */
export async function readLiveCatalogRecordForShop(): Promise<CatalogReadRecord> {
  return liveCatalogMemo.get(readLiveCatalogRecordFresh);
}

export async function readLiveCatalogDocumentForShop(): Promise<CatalogDocument> {
  const record = await readLiveCatalogRecordForShop();
  return record.document;
}

export async function readLiveCatalogDocument(): Promise<CatalogDocument> {
  const record = await readLiveCatalogRecord();
  return record.document;
}

export async function readLiveCatalog(): Promise<Product[]> {
  const document = await readLiveCatalogDocument();
  return document.products;
}

export type CatalogWriteResult = {
  document: CatalogDocument;
  catalogSha: string;
  updatedAt: string;
  backend: CatalogBackend;
  blobWritten: boolean;
};

function writeResult(document: CatalogDocument, backend: CatalogBackend): CatalogWriteResult {
  const updatedAt = document.updatedAt;
  if (!updatedAt) {
    throw new Error("Live catalog write missing updatedAt.");
  }
  return {
    document,
    catalogSha: catalogShaOf(document),
    updatedAt,
    backend,
    blobWritten: backend === "blob" || backend === "kv" || backend === "local",
  };
}

export async function writeLiveCatalogDocument(document: CatalogDocument): Promise<CatalogWriteResult> {
  invalidateLiveCatalogMemo();
  const parsed = stampCatalogUpdatedAt(hydrateLiveCatalog(document));
  const info = getCatalogStorageInfo();
  if (!info.canWrite) {
    throw new Error(
      "Catalog storage is not configured. Set BLOB_READ_WRITE_TOKEN (preferred) or KV_REST_API_URL + KV_REST_API_TOKEN on Vercel.",
    );
  }

  const json = toCatalogDocumentJson(parsed);
  assertCanonicalSerializedCatalog(json);
  assertLiveCatalogIntegrity(parsed.products);

  if (info.backend === "blob") {
    const verified = await writeCatalogToBlobPort(createVercelBlobPort(), parsed, getCatalogBlobPath());
    if (localPersistAllowed()) {
      try {
        await writeLocalCatalogFile(json);
      } catch (error) {
        console.error("Local catalog backup after Blob write failed.", error);
      }
    }
    let record = await readLiveCatalogRecord();
    if (record.source === "seed") {
      for (const delay of BLOB_READBACK_DELAYS_MS) {
        await waitMs(delay === 0 ? 80 : delay);
        record = await readLiveCatalogRecord();
        if (record.source !== "seed") {
          break;
        }
      }
    }
    if (record.source === "seed") {
      throw new Error(
        "Blob write succeeded but the shop is still reading seed. Catalog.v1 was not readable by pathname.",
      );
    }
    if (documentsMatch(parsed, record.document)) {
      return writeResult(record.document, "blob");
    }
    // Pathname get() can lag after overwrite. Put already matched canonical (or clock-stale) bytes.
    return writeResult(verified, "blob");
  }

  if (info.backend === "kv") {
    const client = kvClient();
    if (!client) {
      throw new Error("KV is not configured.");
    }
    await client.set(catalogKvKey(), parsed);
    const verified = await readKvCatalog();
    if (!verified || !documentsMatch(parsed, verified)) {
      throw new Error(
        verified
          ? persistMismatchError("KV write did not round-trip. Catalog was not saved.", parsed, verified)
          : "KV write did not round-trip. Catalog was not saved.",
      );
    }
    return writeResult(verified, "kv");
  }

  if (info.backend === "local") {
    await writeLocalCatalogFile(json);
    const verified = await readLocalCatalog();
    if (!verified || !documentsMatch(parsed, verified)) {
      throw new Error(
        verified
          ? persistMismatchError(
              "Local catalog write did not round-trip. Catalog was not saved.",
              parsed,
              verified,
            )
          : "Local catalog write did not round-trip. Catalog was not saved.",
      );
    }
    return writeResult(verified, "local");
  }

  throw new Error("Catalog storage is not configured.");
}

export async function writeLiveCatalog(products: Product[]): Promise<CatalogWriteResult> {
  const current = await readLiveCatalogDocument();
  return writeLiveCatalogDocument({
    schema: current.schema,
    version: 1,
    siteId: current.siteId,
    products,
    settings: current.settings,
  });
}

function hashedImageFileName(file: File, bytes: Buffer): string {
  const digest = createHash("sha256").update(bytes).digest("hex").slice(0, 12);
  const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, "-").slice(-80) || "image";
  const coverSafe = safeName.replace(/^cover\.(jpe?g|png|webp|svg)$/i, `cover-${digest}.$1`);
  return `${Date.now()}-${digest}-${coverSafe}`;
}

export async function uploadCatalogImage(ma: string, file: File): Promise<string> {
  const info = getCatalogStorageInfo();
  const bytes = Buffer.from(await file.arrayBuffer());
  const stamp = hashedImageFileName(file, bytes);
  if (isInPlaceCoverPath(stamp)) {
    throw new Error("Refusing in-place cover.jpg overwrite. Upload a hashed cover path.");
  }

  if (info.backend === "blob") {
    const pathname = `${catalogImagePrefix(ma)}/${stamp}`;
    const blob = await put(pathname, bytes, {
      access: "public",
      addRandomSuffix: true,
      contentType: file.type || "application/octet-stream",
    });
    return blob.url;
  }

  if (info.backend === "local") {
    const relative = path.join("uploads", ma, stamp);
    const dest = path.join(process.cwd(), "public", relative);
    await mkdir(path.dirname(dest), { recursive: true });
    await writeFile(dest, bytes);
    return `/${relative.split(path.sep).join("/")}`;
  }

  throw new Error("Image upload needs BLOB_READ_WRITE_TOKEN. Paste an image URL instead.");
}

export function storageWriteErrorMessage(): string {
  return "Cannot save: storage is not configured. On Vercel set BLOB_READ_WRITE_TOKEN (or KV). Locally, saves write to data/live-catalog.json.";
}

export type BlobStoreHealth = {
  configured: boolean;
  prefix: string;
  path: string;
  schema: string | null;
  catalogSiteId: string | null;
  readable: boolean;
};

/**
 * Read-only check of catalog.v1.json by path. No folder list: list calls are
 * metered and rate limited, and the result was never public. Never writes
 * persist-probe or catalog.v1. `port` is a test seam only.
 */
export async function inspectBlobStoreHealth(
  options: { port?: BlobCatalogPort } = {},
): Promise<BlobStoreHealth> {
  const prefix = catalogBlobPrefix();
  const catalogPath = catalogBlobPath();
  const empty: BlobStoreHealth = {
    configured: blobConfigured(),
    prefix,
    path: catalogPath,
    schema: null,
    catalogSiteId: null,
    readable: false,
  };
  if (!blobConfigured()) {
    return empty;
  }
  try {
    const port = options.port ?? createVercelBlobPort();
    const raw = await readJsonFromBlobPort(port, catalogPath);
    if (raw === null) {
      return { ...empty, configured: true };
    }
    const document = parseCatalogDocument(raw);
    return {
      configured: true,
      prefix,
      path: catalogPath,
      schema: document.schema,
      catalogSiteId: document.siteId,
      readable: true,
    };
  } catch (error) {
    console.error("Blob health inspect failed.", error);
    return { ...empty, configured: true };
  }
}
