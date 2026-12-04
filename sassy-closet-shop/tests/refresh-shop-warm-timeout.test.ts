import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { warmShopPaths } from "../lib/refresh-shop";

const ORIGIN = "http://warm.test";
const WARM_TEST_TIMEOUT_MS = 50;
const GUARD_MS = 1_000;

describe("warmShopPaths timeout", { concurrency: false }, () => {
  test(
    "a hanging warm fetch is aborted instead of blocking the route",
    { timeout: 5000 },
    async () => {
      const previousShop = process.env.NEXT_PUBLIC_SHOP_URL;
      const previousOrigin = process.env.SHOP_ORIGIN;
      const previousWarm = process.env.SHOP_WARM_ORIGIN;
      const savedFetch = globalThis.fetch;
      const urls: string[] = [];
      const signals: (AbortSignal | null | undefined)[] = [];
      // AbortSignal.timeout timers are unref'd; hold the loop open ourselves.
      const keepAlive = setTimeout(() => {}, 4_000);
      let guardTimer: ReturnType<typeof setTimeout> | undefined;
      process.env.NEXT_PUBLIC_SHOP_URL = ORIGIN;
      delete process.env.SHOP_ORIGIN;
      delete process.env.SHOP_WARM_ORIGIN;
      globalThis.fetch = ((input: RequestInfo | URL, init?: RequestInit) => {
        urls.push(String(input));
        signals.push(init?.signal);
        const signal = init?.signal;
        return new Promise<Response>((_resolve, reject) => {
          if (!signal) {
            // No signal (current main): the warm never settles on its own.
            return;
          }
          if (signal.aborted) {
            reject(new Error("warm aborted"));
            return;
          }
          signal.addEventListener("abort", () => reject(new Error("warm aborted")), {
            once: true,
          });
        });
      }) as typeof fetch;
      try {
        const guard = new Promise<"guard">((resolve) => {
          guardTimer = setTimeout(() => resolve("guard"), GUARD_MS);
        });
        const warm = warmShopPaths(["/"], WARM_TEST_TIMEOUT_MS).then(() => "warm" as const);
        const winner = await Promise.race([warm, guard]);
        assert.equal(winner, "warm", "warmShopPaths must resolve before the guard timer");
        assert.equal(urls.length > 0, true);
        for (const url of urls) {
          assert.equal(url, `${ORIGIN}/`);
        }
        for (const signal of signals) {
          assert.equal(
            signal instanceof AbortSignal,
            true,
            "every warm fetch must carry an AbortSignal",
          );
        }
      } finally {
        if (guardTimer !== undefined) {
          clearTimeout(guardTimer);
        }
        clearTimeout(keepAlive);
        globalThis.fetch = savedFetch;
        if (previousShop === undefined) {
          delete process.env.NEXT_PUBLIC_SHOP_URL;
        } else {
          process.env.NEXT_PUBLIC_SHOP_URL = previousShop;
        }
        if (previousOrigin === undefined) {
          delete process.env.SHOP_ORIGIN;
        } else {
          process.env.SHOP_ORIGIN = previousOrigin;
        }
        if (previousWarm === undefined) {
          delete process.env.SHOP_WARM_ORIGIN;
        } else {
          process.env.SHOP_WARM_ORIGIN = previousWarm;
        }
      }
    },
  );
});
