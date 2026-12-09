import assert from "node:assert/strict";
import { mkdir, mkdtemp, readFile, readdir, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { atomicTempPath, writeFileAtomic } from "../lib/atomic-write";

async function scratch(): Promise<string> {
  return mkdtemp(path.join(os.tmpdir(), "pipeline-atomic-"));
}

async function leftovers(dir: string): Promise<string[]> {
  return (await readdir(dir)).filter((name) => name.endsWith(".tmp"));
}

test("a successful write replaces the old file and leaves no temp file behind", async () => {
  const dir = await scratch();
  const file = path.join(dir, "nested", "live-pipeline.json");
  try {
    await writeFileAtomic(file, "old");
    await writeFileAtomic(file, "new");
    assert.equal(await readFile(file, "utf8"), "new");
    assert.deepEqual(await readdir(path.dirname(file)), ["live-pipeline.json"]);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test("a failed temp write throws and leaves the previous file readable", async () => {
  const dir = await scratch();
  const file = path.join(dir, "live-pipeline.json");
  const tmp = path.join(dir, "forced.tmp");
  try {
    await writeFile(file, "keep-me");
    // A directory where the temp file would go makes the temp write fail.
    await mkdir(tmp);
    await assert.rejects(writeFileAtomic(file, "half-written", tmp), { code: "EISDIR" });
    assert.equal(await readFile(file, "utf8"), "keep-me");
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test("a failed rename removes the temp file and leaves the target untouched", async () => {
  const dir = await scratch();
  const file = path.join(dir, "live-pipeline.json");
  const tmp = path.join(dir, "pending.tmp");
  try {
    // A directory at the target makes the rename fail after the temp write.
    await mkdir(file);
    await assert.rejects(writeFileAtomic(file, "new", tmp));
    assert.ok(await readdir(dir).then((names) => names.includes("live-pipeline.json")));
    assert.deepEqual(await leftovers(dir), []);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test("overlapping writes never share a temp file and all settle", async () => {
  const dir = await scratch();
  const file = path.join(dir, "live-pipeline.json");
  try {
    await writeFileAtomic(file, "start");
    assert.notEqual(atomicTempPath(file), atomicTempPath(file));
    const bodies = Array.from({ length: 20 }, (_, i) => `body-${i}`);
    await Promise.all(bodies.map((body) => writeFileAtomic(file, body)));
    assert.ok(bodies.includes(await readFile(file, "utf8")));
    assert.deepEqual(await leftovers(dir), []);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test("the local pipeline store survives overlapping saves", async () => {
  const dir = await scratch();
  const cwd = process.cwd();
  const saved = {
    vercel: process.env.VERCEL,
    blob: process.env.BLOB_READ_WRITE_TOKEN,
    kv: process.env.KV_REST_API_URL,
    kvToken: process.env.KV_REST_API_TOKEN,
  };
  try {
    await mkdir(path.join(dir, "data"), { recursive: true });
    delete process.env.VERCEL;
    delete process.env.BLOB_READ_WRITE_TOKEN;
    delete process.env.KV_REST_API_URL;
    delete process.env.KV_REST_API_TOKEN;
    process.chdir(dir);
    const { emptyPipelineDocument, setPipelineStage } = await import("../lib/pipeline");
    const { writePipelineRecord } = await import("../lib/pipeline-store");
    const base = emptyPipelineDocument("sassy-closet-shop");
    await Promise.all(
      ["A03", "A04", "A05"].flatMap((ma) => [true, false].map((on) => setPipelineStage(base, ma, "intake", on)))
        .map((doc) => writePipelineRecord(doc)),
    );
    const text = await readFile(path.join(dir, "data", "live-pipeline.json"), "utf8");
    assert.equal(typeof JSON.parse(text).rows, "object");
    assert.deepEqual(await leftovers(path.join(dir, "data")), []);
  } finally {
    process.chdir(cwd);
    if (saved.vercel === undefined) delete process.env.VERCEL; else process.env.VERCEL = saved.vercel;
    if (saved.blob === undefined) delete process.env.BLOB_READ_WRITE_TOKEN; else process.env.BLOB_READ_WRITE_TOKEN = saved.blob;
    if (saved.kv === undefined) delete process.env.KV_REST_API_URL; else process.env.KV_REST_API_URL = saved.kv;
    if (saved.kvToken === undefined) delete process.env.KV_REST_API_TOKEN; else process.env.KV_REST_API_TOKEN = saved.kvToken;
    await rm(dir, { recursive: true, force: true });
  }
});
