import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import test from "node:test";
import { KNOWN_SEED_MAS } from "../lib/catalog-contract";
import { nextMaForLetter } from "../lib/ma";
import { parseCatalogDocument } from "../lib/product-parse";

const root = process.cwd();
const REMOTE_ENV_KEY = /^(BLOB_|KV_|VERCEL|UPSTASH_)/;

type EnvMap = { [key: string]: string | undefined };

function childEnv(parent: EnvMap): EnvMap {
  const env: EnvMap = {};
  for (const [key, value] of Object.entries(parent)) {
    if (value === undefined || REMOTE_ENV_KEY.test(key)) {
      continue;
    }
    env[key] = value;
  }
  env.NODE_OPTIONS = "";
  return env;
}

function remoteEnvKeys(env: EnvMap): string[] {
  return Object.keys(env).filter((key) => REMOTE_ENV_KEY.test(key));
}

function liveCatalogBytes(file: string): Buffer | null {
  if (!existsSync(file)) {
    return null;
  }
  return readFileSync(file);
}

function persistSpawnEnv(env: EnvMap): NodeJS.ProcessEnv {
  const nodeEnv =
    env.NODE_ENV === "development" || env.NODE_ENV === "production" || env.NODE_ENV === "test"
      ? env.NODE_ENV
      : "test";
  return { ...env, NODE_ENV: nodeEnv };
}

function runPersistSmoke(env: EnvMap): string {
  return execFileSync(process.execPath, ["--import", "tsx", "scripts/prove-persist.ts"], {
    cwd: root,
    encoding: "utf8",
    env: persistSpawnEnv(env),
    stdio: "pipe",
  }).trim();
}

function seedMas(): string[] {
  return parseCatalogDocument(
    JSON.parse(readFileSync(path.join(root, "data", "products.json"), "utf8")) as unknown,
  ).products.map((product) => product.ma);
}

test("the persist smoke adds a free probe mã instead of a second A03", () => {
  const mas = seedMas();
  assert.equal(mas.includes("A03"), true, "the seed already stores A03");
  const extraMa = nextMaForLetter("A", mas);
  assert.equal(mas.includes(extraMa), false, `${extraMa} must be free`);

  const smoke = readFileSync(path.join(root, "scripts", "prove-persist.ts"), "utf8");
  assert.equal(smoke.includes(`ma: "A03"`), false, "the probe row must not reuse A03");
  assert.equal(smoke.includes("Seed must have 10 mãs"), false);
});

test("the persist smoke opens with the hub ten without pinning the length", () => {
  const mas = seedMas();
  assert.ok(mas.length > KNOWN_SEED_MAS.length);
  assert.deepEqual(mas.slice(0, KNOWN_SEED_MAS.length), [...KNOWN_SEED_MAS]);
  const smoke = readFileSync(path.join(root, "scripts", "prove-persist.ts"), "utf8");
  assert.equal(smoke.includes("seed.products.length !== 10"), false);
});

test("childEnv strips blob, kv, vercel, and upstash keys", () => {
  const env = childEnv({
    PATH: "/usr/bin",
    BLOB_READ_WRITE_TOKEN: "fake-not-a-token",
    KV_REST_API_URL: "https://example.invalid",
    KV_REST_API_TOKEN: "fake-kv",
    VERCEL: "1",
    VERCEL_ENV: "production",
    UPSTASH_REDIS_REST_URL: "https://example.invalid",
    UPSTASH_REDIS_REST_TOKEN: "fake-upstash",
    NODE_OPTIONS: "--inspect",
  });
  assert.equal(env.PATH, "/usr/bin");
  assert.equal(env.NODE_OPTIONS, "");
  assert.equal(env.BLOB_READ_WRITE_TOKEN, undefined);
  assert.equal(env.KV_REST_API_URL, undefined);
  assert.equal(env.KV_REST_API_TOKEN, undefined);
  assert.equal(env.VERCEL, undefined);
  assert.equal(env.VERCEL_ENV, undefined);
  assert.equal(env.UPSTASH_REDIS_REST_URL, undefined);
  assert.equal(env.UPSTASH_REDIS_REST_TOKEN, undefined);
  assert.deepEqual(remoteEnvKeys(env), []);
});

test("npm run smoke:persist passes against the stored seed", () => {
  const env = childEnv(process.env);
  assert.deepEqual(remoteEnvKeys(env), []);
  const stdout = runPersistSmoke(env);
  assert.match(stdout, /persist smoke ok/);
});

test("childEnv strips a parent blob token before spawn and leaves the live catalog untouched", () => {
  const livePath = path.join(root, "data", "live-catalog.json");
  const before = liveCatalogBytes(livePath);
  const parent: EnvMap = {
    ...process.env,
    BLOB_READ_WRITE_TOKEN: "fake-not-a-token",
    KV_REST_API_URL: "https://example.invalid",
    KV_REST_API_TOKEN: "fake-kv",
    VERCEL: "1",
    UPSTASH_REDIS_REST_TOKEN: "fake-upstash",
  };
  const env = childEnv(parent);
  assert.equal(env.BLOB_READ_WRITE_TOKEN, undefined);
  assert.deepEqual(remoteEnvKeys(env), []);
  const stdout = runPersistSmoke(env);
  assert.match(stdout, /persist smoke ok/);
  assert.match(stdout, /live Blob skip/);
  assert.doesNotMatch(stdout, /live Blob probe put/);
  const after = liveCatalogBytes(livePath);
  if (before === null || after === null) {
    assert.equal(after, before);
  } else {
    assert.equal(before.equals(after), true);
  }
});

test("prove-persist without --live-blob skips live Blob when the child has a token", () => {
  const env = childEnv(process.env);
  env.BLOB_READ_WRITE_TOKEN = "fake-not-a-token";
  assert.equal(env.BLOB_READ_WRITE_TOKEN, "fake-not-a-token");
  const stdout = runPersistSmoke(env);
  assert.match(stdout, /live Blob skip/);
  assert.match(stdout, /persist smoke ok/);
  assert.doesNotMatch(stdout, /live Blob probe put/);
});
