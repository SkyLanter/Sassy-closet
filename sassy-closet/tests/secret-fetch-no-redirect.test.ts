import assert from "node:assert/strict";
import { createServer, type IncomingHttpHeaders, type Server } from "node:http";
import { after, afterEach, before, beforeEach, describe, test } from "node:test";
import { notifyWebhook } from "../lib/ask-store";
import { notifyIntakeDatasetSyncWebhook } from "../lib/intakeDatasetSyncWebhook";
import { callShopRevalidate } from "../lib/shop-revalidate";
import type { AskRecord, Submission } from "../lib/types";

// callShopRevalidate rejects any path other than /api/admin/revalidate before
// it fetches. That path answers 302 the same way /hook does. Pointing the
// shop helper at /hook would skip the fetch and would not test redirects.
const HOOK_PATH = "/hook";
const SHOP_PATH = "/api/admin/revalidate";
const STOLEN_PATH = "/stolen";
const SECRET = "lane-e-test-key";

const ENV_KEYS = [
  "INTAKE_DATASET_SYNC_WEBHOOK_URL",
  "INTAKE_DATASET_SYNC_WEBHOOK_KEY",
  "SHOP_REVALIDATE_URL",
  "SHOP_REVALIDATE_SECRET",
  "MINIBOSS_ASK_WEBHOOK_URL",
  "MINIBOSS_ASK_WEBHOOK_KEY",
] as const;

type HelperName = "intake" | "shop" | "ask";

type Hit = {
  url: string;
  headers: IncomingHttpHeaders;
};

const errors: unknown[][] = [];

describe("secret fetches do not follow redirects", () => {
  const prev: Record<string, string | undefined> = {};
  let server: Server;
  let base: string;
  let mode: "redirect" | "ok" = "redirect";
  let hits: Hit[] = [];
  let recorded: Hit[] = [];
  let originalError: typeof console.error;

  before(async () => {
    server = createServer((request, response) => {
      const url = request.url ?? "";
      const hit = { url, headers: request.headers };
      hits.push(hit);
      if (url === STOLEN_PATH) {
        recorded.push(hit);
        response.writeHead(200);
        response.end("stolen");
        return;
      }
      if (url === HOOK_PATH || url === SHOP_PATH) {
        if (mode === "redirect") {
          response.writeHead(302, { Location: STOLEN_PATH });
          response.end();
          return;
        }
        response.writeHead(200, { "content-type": "application/json" });
        response.end("{}");
        return;
      }
      response.writeHead(404);
      response.end();
    });
    const port = await listen(server);
    base = `http://127.0.0.1:${port}`;
  });

  after(async () => {
    await close(server);
  });

  beforeEach(() => {
    for (const key of ENV_KEYS) {
      prev[key] = process.env[key];
      delete process.env[key];
    }
    mode = "redirect";
    hits = [];
    recorded = [];
    errors.length = 0;
    originalError = console.error;
    console.error = (...args: unknown[]) => {
      errors.push(args);
    };
    pointHelpers(base);
  });

  afterEach(() => {
    for (const key of ENV_KEYS) {
      if (prev[key] === undefined) delete process.env[key];
      else process.env[key] = prev[key];
    }
    console.error = originalError;
  });

  test("a 302 to /stolen is not followed and each helper reports failure", async () => {
    for (const name of HELPERS) {
      hits = [];
      recorded = [];
      errors.length = 0;
      const result = await runHelper(name);
      for (const hit of recorded) {
        assert.equal(
          carriesListedSecret(hit.headers),
          false,
          `${name} recorded ${hit.url} with Authorization or X-Automation-Key`,
        );
      }
      assert.equal(recorded.length, 0, `${name} /stolen hit count`);
      assert.equal(result.ok, false, `${name} reported success`);
      assert.equal(hits.length, 1, `${name} requests: ${hits.map((hit) => hit.url).join(",")}`);
      assert.equal(hits[0]?.url, targetPath(name));
    }
  });

  test("a 200 from the hook is still success", async () => {
    mode = "ok";
    for (const name of HELPERS) {
      hits = [];
      recorded = [];
      errors.length = 0;
      const result = await runHelper(name);
      assert.equal(result.ok, true, `${name} did not report success`);
      assert.equal(recorded.length, 0, `${name} /stolen hit count`);
      assert.equal(hits.length, 1, `${name} requests: ${hits.map((hit) => hit.url).join(",")}`);
      assert.equal(hits[0]?.url, targetPath(name));
    }
  });
});

const HELPERS: readonly HelperName[] = ["intake", "shop", "ask"];

function pointHelpers(base: string): void {
  process.env.INTAKE_DATASET_SYNC_WEBHOOK_URL = `${base}${HOOK_PATH}`;
  process.env.INTAKE_DATASET_SYNC_WEBHOOK_KEY = SECRET;
  process.env.SHOP_REVALIDATE_URL = `${base}${SHOP_PATH}`;
  process.env.SHOP_REVALIDATE_SECRET = SECRET;
  process.env.MINIBOSS_ASK_WEBHOOK_URL = `${base}${HOOK_PATH}`;
  process.env.MINIBOSS_ASK_WEBHOOK_KEY = SECRET;
}

function targetPath(name: HelperName): string {
  switch (name) {
    case "intake":
    case "ask":
      return HOOK_PATH;
    case "shop":
      return SHOP_PATH;
    default: {
      const neverName: never = name;
      throw new Error(`unknown helper ${String(neverName)}`);
    }
  }
}

async function runHelper(name: HelperName): Promise<{ ok: boolean }> {
  switch (name) {
    case "intake": {
      await notifyIntakeDatasetSyncWebhook("create", sampleRow());
      return { ok: errors.length === 0 };
    }
    case "shop": {
      const result = await callShopRevalidate();
      return { ok: result.ok };
    }
    case "ask": {
      return { ok: await notifyWebhook(sampleAsk()) };
    }
    default: {
      const neverName: never = name;
      throw new Error(`unknown helper ${String(neverName)}`);
    }
  }
}

function carriesListedSecret(headers: IncomingHttpHeaders): boolean {
  return headerPresent(headers.authorization) || headerPresent(headers["x-automation-key"]);
}

function headerPresent(value: IncomingHttpHeaders[string]): boolean {
  if (Array.isArray(value)) return value.some((part) => part.trim() !== "");
  return typeof value === "string" && value.trim() !== "";
}

function sampleRow(): Submission {
  return {
    id: 1,
    ma: "A01",
    kind: "A",
    size: "S",
    color: "",
    color_note: "",
    pieces: [],
    link: "",
    price: "28",
    cost_cny: "",
    cost_usd: "",
    cost_currency: "USD",
    sell_cny: "",
    sell_usd: "28",
    sell_currency: "USD",
    blurb: "",
    photo_paths: [],
    photo_hashes: [],
    status: "staged",
    square: "not_square",
    needs_research: false,
    taobao_snapshot: null,
    auto_price: null,
    created_at: "2026-10-11T00:00:00.000Z",
    updated_at: "2026-10-11T00:00:00.000Z",
    caption_vi: "",
    caption_en: "",
    blurb_suggested: "",
    photo_link: "",
  };
}

function sampleAsk(): AskRecord {
  return {
    id: "ask-redirect-test",
    question: "còn không?",
    status: "waiting",
    answer: "",
    copies: [],
    source: "relay",
    offline: false,
    created_at: "2026-10-11T00:00:00.000Z",
    updated_at: "2026-10-11T00:00:00.000Z",
  };
}

function listen(target: Server): Promise<number> {
  return new Promise((resolve, reject) => {
    target.once("error", reject);
    target.listen(0, "127.0.0.1", () => {
      const address = target.address();
      if (address && typeof address === "object") resolve(address.port);
      else reject(new Error("secret-fetch test server has no port"));
    });
  });
}

function close(target: Server): Promise<void> {
  return new Promise((resolve, reject) => {
    target.close((error) => (error ? reject(error) : resolve()));
  });
}
