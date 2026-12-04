import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { cpSync, existsSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";

const root = process.cwd();
const SCRIPT = path.join("scripts", "apply-hub-live.ts");
const LIVE = path.join("data", "live-catalog.json");

// No Blob/KV/Vercel/Upstash config reaches the child, so it can only see the
// throwaway tree. Extra entries (e.g. VERCEL=1) are added per test.
function childEnv(extra: Record<string, string> = {}): NodeJS.ProcessEnv {
  const env: Record<string, string | undefined> = {};
  for (const [key, value] of Object.entries(process.env)) {
    if (/^(BLOB_|KV_|VERCEL|UPSTASH_)/.test(key)) {
      continue;
    }
    env[key] = value;
  }
  return { ...env, NODE_OPTIONS: "", ...extra } as unknown as NodeJS.ProcessEnv;
}

// The script and the @/ alias resolve from process.cwd(), so run it in a copy
// where data/live-catalog.json can be planted or checked without touching the repo.
function isolatedApp(): string {
  const repo = path.resolve(root, "..");
  const work = mkdtempSync(path.join(tmpdir(), "hub-guard-"));
  const app = path.join(work, "app");
  for (const dir of ["scripts", "lib", "data", "components", "app"]) {
    cpSync(path.join(root, dir), path.join(app, dir), {
      recursive: true,
      filter: (src) => !src.includes(`${path.sep}.next`) && path.basename(src) !== "live-catalog.json",
    });
  }
  cpSync(path.join(root, "package.json"), path.join(app, "package.json"));
  cpSync(path.join(repo, "data", "held.json"), path.join(work, "data", "held.json"));
  symlinkSync(path.join(root, "node_modules"), path.join(app, "node_modules"), "dir");
  assert.equal(existsSync(path.join(app, LIVE)), false);
  return app;
}

function runHub(cwd: string, args: string[], extraEnv: Record<string, string> = {}) {
  const result = spawnSync(
    process.execPath,
    ["--require", "./scripts/alias.cjs", "--import", "tsx", SCRIPT, ...args],
    { cwd, encoding: "utf8", env: childEnv(extraEnv) },
  );
  return { status: result.status, stdout: result.stdout, stderr: result.stderr, output: `${result.stdout}\n${result.stderr}` };
}

function withApp(fn: (app: string) => void): void {
  const app = isolatedApp();
  try {
    fn(app);
  } finally {
    rmSync(path.dirname(app), { recursive: true, force: true });
  }
}

test("without --apply the hub script prints a dry run, exits 0 and writes nothing", () => {
  withApp((app) => {
    const { status, stdout, stderr, output } = runHub(app, []);
    assert.equal(status, 0, stderr);
    assert.match(stdout, /Dry run: pass --apply/);
    assert.match(stdout, /catalog source is missing/);
    assert.match(stdout, /Would copy 10 hub mãs/);
    assert.equal(output.includes("hub live catalog"), false, output);
    assert.equal(existsSync(path.join(app, LIVE)), false, "dry run must not bootstrap a local catalog");
  });
});

test("dry run still exits 0 when storage is read-only", () => {
  withApp((app) => {
    const { status, stdout, stderr } = runHub(app, [], { VERCEL: "1" });
    assert.equal(status, 0, stderr);
    assert.match(stdout, /Dry run: pass --apply/);
    assert.equal(stderr.includes("not writable"), false, stderr);
    assert.equal(existsSync(path.join(app, LIVE)), false);
  });
});

test("--apply with no stored catalog refuses (no local bootstrap) and writes nothing", () => {
  withApp((app) => {
    const { status, output } = runHub(app, ["--apply"]);
    assert.notEqual(status, 0, output);
    assert.match(output, /catalog source is missing, not blob/);
    assert.equal(output.includes("hub live catalog"), false, output);
    assert.equal(existsSync(path.join(app, LIVE)), false, "--apply must not bootstrap a local catalog");
  });
});

test("--apply on a local stored catalog refuses and leaves the file unchanged", () => {
  withApp((app) => {
    const live = path.join(app, LIVE);
    const before = readFileSync(path.join(app, "data", "products.json"), "utf8");
    writeFileSync(live, before);
    const { status, output } = runHub(app, ["--apply"]);
    assert.notEqual(status, 0, output);
    assert.match(output, /catalog source is local, not blob/);
    assert.equal(output.includes("hub live catalog"), false, output);
    assert.equal(readFileSync(live, "utf8"), before);
  });
});
