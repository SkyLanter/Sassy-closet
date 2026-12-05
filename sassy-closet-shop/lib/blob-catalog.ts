import { CatalogCorruptError, isCatalogCorruptError } from "@/lib/catalog-integrity";
import {
  catalogBlobLegacyPaths,
  catalogBlobPath,
  catalogBlobProbePath,
} from "@/lib/catalog-contract";
import {
  BLOB_READBACK_DELAYS_MS,
  catalogBodyMatches,
  catalogFieldDiffs,
  catalogJsonMatches,
  roundTripMismatchError,
  waitMs,
} from "@/lib/catalog-roundtrip";
import { parseCatalogDocument, toCatalogDocumentJson } from "@/lib/product-parse";
import type { CatalogDocument } from "@/lib/types";

export function getCatalogBlobPath(): string {
  return catalogBlobPath();
}

export function getCatalogBlobProbePath(): string {
  return catalogBlobProbePath();
}

export type BlobObject = {
  pathname: string;
  url: string;
};

export type BlobPutResult = {
  url: string;
  downloadUrl?: string;
};

export type BlobCatalogPort = {
  put(pathname: string, body: string): Promise<BlobPutResult>;
  list(prefix: string): Promise<BlobObject[]>;
  fetchJson(url: string): Promise<unknown>;
  /** Read by pathname — do not depend on list() finding the file. */
  getJson(pathname: string): Promise<unknown | null>;
};

export function createMemoryBlobPort(): BlobCatalogPort & {
  store: Map<string, { body: string; url: string }>;
} {
  const store = new Map<string, { body: string; url: string }>();
  let serial = 0;
  return {
    store,
    async put(pathname, body) {
      serial += 1;
      const url = `memory://blob/${serial}/${pathname}`;
      store.set(pathname, { body, url });
      return { url };
    },
    async list(prefix) {
      const blobs: BlobObject[] = [];
      for (const [pathname, value] of store) {
        if (pathname === prefix || pathname.startsWith(prefix)) {
          blobs.push({ pathname, url: value.url });
        }
      }
      return blobs;
    },
    async fetchJson(url) {
      for (const value of store.values()) {
        if (value.url === url) {
          return JSON.parse(value.body) as unknown;
        }
      }
      throw new Error(`Memory blob missing ${url}`);
    },
    async getJson(pathname) {
      const value = store.get(pathname);
      if (!value) {
        return null;
      }
      return JSON.parse(value.body) as unknown;
    },
  };
}

export function pickCatalogBlob(blobs: BlobObject[], pathname = catalogBlobPath()): BlobObject | undefined {
  const exact = blobs.find((blob) => blob.pathname === pathname);
  if (exact) {
    return exact;
  }
  return blobs.find(
    (blob) =>
      blob.pathname.endsWith("catalog.v1.json") ||
      blob.pathname.endsWith("catalog.json") ||
      blob.pathname.endsWith("persist-probe.json"),
  );
}

function isUnreadableJson(error: unknown): boolean {
  return (
    error instanceof SyntaxError ||
    (typeof error === "object" && error !== null && "name" in error && error.name === "SyntaxError")
  );
}

export function classifyBlobGetStatus(
  statusCode: number | null | undefined,
): "ok" | "missing" | "down" {
  if (statusCode === 200) return "ok";
  if (statusCode === 404) return "missing";
  return "down";
}

/**
 * `@vercel/blob` get() returns null on a clean miss, but it may also throw a
 * not-found error (BlobNotFoundError, or "Failed to fetch blob: 404"). Callers
 * treat that throw as missing. 200 is readable. Anything else (including 304) is down.
 */
export function vercelBlobGetDisposition(
  result: { statusCode: number } | null | undefined,
): "ok" | "missing" | "down" {
  if (result == null) {
    return "missing";
  }
  return classifyBlobGetStatus(result.statusCode);
}

export function isMissingBlobError(error: unknown): boolean {
  if (typeof error !== "object" || error === null) {
    return false;
  }
  if ("name" in error && (error as { name?: unknown }).name === "BlobNotFoundError") {
    return true;
  }
  return error instanceof Error && /Failed to fetch blob:\s*404\b/i.test(error.message);
}

function corruptBlobCatalog(pathname: string, error: unknown): CatalogCorruptError {
  const detail = error instanceof Error ? error.message : "invalid JSON";
  return new CatalogCorruptError(
    `Blob catalog at ${pathname} is corrupt and will not fall back to seed. ${detail}`,
  );
}

export async function readJsonFromBlobPort(
  port: BlobCatalogPort,
  pathname: string,
): Promise<unknown | null> {
  let directFailed = false;
  try {
    const direct = await port.getJson(pathname);
    if (direct !== null) {
      return direct;
    }
  } catch (error) {
    if (isUnreadableJson(error)) {
      throw corruptBlobCatalog(pathname, error);
    }
    // Socket errors still fall through to list (older stores / list-only ports).
    directFailed = true;
  }
  let blobs: BlobObject[];
  try {
    blobs = await port.list(pathname);
  } catch {
    throw new Error("Blob catalog read failed");
  }
  const match = pickCatalogBlob(blobs, pathname);
  if (!match) {
    if (directFailed) {
      throw new Error("Blob catalog read failed");
    }
    return null;
  }
  try {
    return await port.fetchJson(match.url);
  } catch (error) {
    if (isUnreadableJson(error)) {
      throw corruptBlobCatalog(match.pathname, error);
    }
    throw new Error("Blob catalog read failed");
  }
}

export async function readCatalogFromBlobPort(
  port: BlobCatalogPort,
  pathname = catalogBlobPath(),
): Promise<CatalogDocument | null> {
  const candidates = [pathname, ...catalogBlobLegacyPaths()];
  const seen = new Set<string>();
  let primaryDown = false;
  for (const candidate of candidates) {
    if (seen.has(candidate)) {
      continue;
    }
    seen.add(candidate);
    let raw: unknown | null;
    try {
      raw = await readJsonFromBlobPort(port, candidate);
    } catch (error) {
      if (isCatalogCorruptError(error)) {
        throw error;
      }
      if (candidate === pathname) {
        primaryDown = true;
      }
      continue;
    }
    if (raw !== null) {
      try {
        return parseCatalogDocument(raw);
      } catch (error) {
        const detail = error instanceof Error ? error.message : "invalid catalog.v1";
        throw new CatalogCorruptError(
          `Blob catalog at ${candidate} is corrupt and will not fall back to seed. ${detail}`,
        );
      }
    }
  }
  if (primaryDown) {
    throw new Error("Blob catalog read failed");
  }
  return null;
}

function cacheBustBlobUrl(url: string, token: string): string {
  if (!/^https?:\/\//i.test(url)) {
    return url;
  }
  try {
    const next = new URL(url);
    next.searchParams.set("v", token);
    return next.toString();
  } catch {
    return url;
  }
}

async function tryFetchJson(port: BlobCatalogPort, url: string): Promise<unknown | null> {
  try {
    return await port.fetchJson(url);
  } catch {
    return null;
  }
}

function readBackSources(
  port: BlobCatalogPort,
  pathname: string,
  putUrl: string,
  downloadUrl: string | undefined,
  bustToken: string,
): Array<() => Promise<unknown | null>> {
  const urls = [putUrl];
  if (downloadUrl && downloadUrl !== putUrl) {
    urls.push(downloadUrl);
  }
  const bustedUrls = urls
    .map((url) => cacheBustBlobUrl(url, bustToken))
    .filter((url, index, list) => url !== urls[index] && !urls.includes(url) && list.indexOf(url) === index);

  return [
    async () => {
      try {
        return await port.getJson(pathname);
      } catch {
        return null;
      }
    },
    ...urls.map((url) => async () => tryFetchJson(port, url)),
    ...bustedUrls.map((url) => async () => tryFetchJson(port, url)),
    async () => {
      try {
        return await readJsonFromBlobPort(port, pathname);
      } catch (error) {
        if (isCatalogCorruptError(error)) {
          throw error;
        }
        return null;
      }
    },
  ];
}

function closestReadBack(expectedJson: string, raws: unknown[]): unknown | null {
  let best: unknown | null = raws.length > 0 ? raws[raws.length - 1] : null;
  let bestScore = Number.POSITIVE_INFINITY;
  let expected: CatalogDocument;
  try {
    expected = parseCatalogDocument(JSON.parse(expectedJson) as unknown);
  } catch {
    return best;
  }
  for (const raw of raws) {
    try {
      const score = catalogFieldDiffs(expected, parseCatalogDocument(raw)).length;
      if (score < bestScore) {
        bestScore = score;
        best = raw;
      }
    } catch {
      // Keep the last readable body for the error.
    }
  }
  return best;
}

async function readBackAfterPut(
  port: BlobCatalogPort,
  pathname: string,
  putUrl: string,
  downloadUrl: string | undefined,
  expectedJson: string,
  bustToken: string,
): Promise<{ raw: unknown | null; matched: CatalogDocument | null; bodyMatched: boolean }> {
  const sources = readBackSources(port, pathname, putUrl, downloadUrl, bustToken);
  const raws: unknown[] = [];
  let bodyMatched = false;
  for (const read of sources) {
    const raw = await read();
    if (raw === null) {
      continue;
    }
    raws.push(raw);
    if (catalogJsonMatches(expectedJson, raw)) {
      return { raw, matched: parseCatalogDocument(raw), bodyMatched: true };
    }
    if (catalogBodyMatches(expectedJson, raw)) {
      bodyMatched = true;
    }
  }
  return { raw: closestReadBack(expectedJson, raws), matched: null, bodyMatched };
}

export async function writeCatalogToBlobPort(
  port: BlobCatalogPort,
  document: CatalogDocument,
  pathname = catalogBlobPath(),
): Promise<CatalogDocument> {
  const parsed = parseCatalogDocument(document);
  const json = toCatalogDocumentJson(parsed);
  const putResult = await port.put(pathname, json);
  if (!putResult.url) {
    throw new Error("Blob put returned no URL");
  }

  let lastRaw: unknown | null = null;
  let bodyMatched = false;
  for (const [attempt, delay] of BLOB_READBACK_DELAYS_MS.entries()) {
    await waitMs(delay);
    const result = await readBackAfterPut(
      port,
      pathname,
      putResult.url,
      putResult.downloadUrl,
      json,
      `${attempt}-${Date.now()}`,
    );
    lastRaw = result.raw;
    if (result.matched) {
      return result.matched;
    }
    if (result.bodyMatched) {
      // Stale pathname get() often still has the previous `updatedAt`. The put body is the receipt.
      return parsed;
    }
    bodyMatched = bodyMatched || result.bodyMatched;
  }

  if (bodyMatched) {
    return parsed;
  }
  if (lastRaw === null) {
    throw new Error("Blob write did not round-trip: catalog was not readable after put.");
  }
  throw new Error(roundTripMismatchError(json, lastRaw));
}
