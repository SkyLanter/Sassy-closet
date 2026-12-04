import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import localProductFiles from "../data/local-product-files.json";
import { emptyFitCm } from "../lib/asia-size";
import { HELD_INCOMPLETE_MAS, isOffLiveSell } from "../lib/held-incomplete";
import { NO_STORE_HEADERS } from "../lib/http-no-store";
import { maLetter, normalizeMa } from "../lib/ma";
import { isSellableMa } from "../lib/sell-contract";

// Q02 is sellable and not a seed hub, so a catalog src is what the route reads.
// B02 is another sellable mã that is not held: that folder must still serve.
const MA = ["Q", "02"].join("");
const OTHER = ["B", "02"].join("");
const HELD = HELD_INCOMPLETE_MAS[0]!;
const SHOP_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

const HELD_PHOTO = Buffer.from("held-folder-photo-bytes");
const HELD_COVER = Buffer.from("held-folder-cover-bytes");
const OTHER_PHOTO = Buffer.from("other-folder-photo-bytes");

// catalog-store copies local-product-files.json into a Set at import time, and
// hydrate drops a /products/{folder}/{file} src that is not in that Set. The
// suite may already have imported it, so the lane runs in a fresh process and
// only then adds the paths. The manifest file on disk is not edited.
if (process.env.HELD_FOLDER_LANE !== "1") {
  test("held folder catalog src is blocked", () => {
    const result = spawnSync(
      process.execPath,
      ["--require", "./scripts/alias.cjs", "--import", "tsx", fileURLToPath(import.meta.url)],
      {
        cwd: SHOP_ROOT,
        env: { ...process.env, HELD_FOLDER_LANE: "1" },
        encoding: "utf8",
      },
    );
    assert.equal(result.status, 0, `${result.stdout}\n${result.stderr}`);
  });
} else {
  const listed = localProductFiles as string[];
  const spellings = [HELD, HELD.toLowerCase(), `${HELD[0]}0${HELD.slice(1)}`];
  for (const folder of spellings) {
    listed.push(`${folder}/photo-1.jpg`);
  }
  listed.push(`${HELD}/cover.jpeg`);
  listed.push(`${OTHER}/photo-1.jpg`);

  function row(ma: string, src: string) {
    return {
      ma,
      type: maLetter(ma),
      titleVn: ma,
      titleEn: ma,
      priceUsd: 20,
      qty: 1,
      status: "available",
      colors: [],
      images: [{ src, alt: ma }],
      sizes: [],
      fitCm: emptyFitCm(),
      descriptionVn: "",
      descriptionEn: "",
      fulfillment: "dropship",
      sourceLink: null,
    };
  }

  async function withShop(
    files: { rel: string; body: Buffer }[],
    products: ReturnType<typeof row>[],
    run: (call: (ma: string, file: string) => Promise<Response>) => Promise<void>,
  ): Promise<void> {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "shop-photo-held-folder-"));
    const cwd = process.cwd();
    const savedEnv = { ...process.env };
    for (const key of Object.keys(process.env)) {
      if (/BLOB|KV_|VERCEL/.test(key)) {
        delete process.env[key];
      }
    }
    try {
      fs.mkdirSync(path.join(tmp, "data"), { recursive: true });
      for (const file of files) {
        const dest = path.join(tmp, file.rel);
        fs.mkdirSync(path.dirname(dest), { recursive: true });
        fs.writeFileSync(dest, file.body);
      }
      fs.writeFileSync(path.join(tmp, "data", "live-catalog.json"), JSON.stringify(products));
      process.chdir(tmp);
      // Loaded after the in-memory file list is extended and cwd is the temp shop.
      const { invalidateLiveCatalogMemo } = await import("../lib/catalog-store");
      invalidateLiveCatalogMemo();
      const { GET } = await import("../app/products/[ma]/[file]/route");
      const call = (ma: string, file: string) =>
        GET(new Request(`https://example.invalid/products/${ma}/${file}`), {
          params: Promise.resolve({ ma, file }),
        });
      await run(call);
    } finally {
      process.chdir(cwd);
      process.env = savedEnv;
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  }

  async function assertNotHeldBytes(response: Response, secret: Buffer): Promise<void> {
    assert.equal(response.status, 404);
    assert.equal(response.headers.get("cache-control"), NO_STORE_HEADERS["Cache-Control"]);
    const body = Buffer.from(await response.arrayBuffer());
    assert.equal(body.equals(secret), false);
    assert.equal(body.toString("utf8"), "Not found");
  }

  async function runLane(): Promise<void> {
    assert.equal(isSellableMa(MA), true);
    assert.equal(isOffLiveSell(MA), false);
    assert.equal(isOffLiveSell(HELD), true);
    for (const folder of spellings) {
      await withShop(
        [{ rel: path.join("public", "products", normalizeMa(folder), "photo-1.jpg"), body: HELD_PHOTO }],
        [row(MA, `/products/${folder}/photo-1.jpg?v=1`)],
        async (call) => {
          await assertNotHeldBytes(await call(MA, "photo-1.jpg"), HELD_PHOTO);
          const direct = await call(HELD, "photo-1.jpg");
          assert.equal(direct.status, 404, `${HELD} direct`);
        },
      );
    }

    await withShop(
      [{ rel: path.join("public", "products", HELD, "cover.jpg"), body: HELD_COVER }],
      [row(MA, `/products/${HELD}/cover.jpeg`)],
      async (call) => {
        await assertNotHeldBytes(await call(MA, "cover.jpeg"), HELD_COVER);
      },
    );

    assert.equal(isSellableMa(OTHER), true);
    assert.equal(isOffLiveSell(OTHER), false);
    await withShop(
      [{ rel: path.join("public", "products", OTHER, "photo-1.jpg"), body: OTHER_PHOTO }],
      [row(MA, `/products/${OTHER}/photo-1.jpg`)],
      async (call) => {
        const ok = await call(MA, "photo-1.jpg");
        assert.equal(ok.status, 200);
        assert.equal(Buffer.from(await ok.arrayBuffer()).equals(OTHER_PHOTO), true);
      },
    );
  }

  runLane().then(
    () => undefined,
    (error: unknown) => {
      console.error(error);
      process.exit(1);
    },
  );
}
