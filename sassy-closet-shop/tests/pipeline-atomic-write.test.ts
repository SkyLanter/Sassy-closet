import assert from "node:assert/strict";
import { mkdir, mkdtemp, readFile, readdir, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { writeFileAtomic } from "../lib/atomic-write";

async function scratch(): Promise<string> {
  return mkdtemp(path.join(os.tmpdir(), "pipeline-atomic-"));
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

test("a failed write throws and leaves the previous file readable", async () => {
  const dir = await scratch();
  const file = path.join(dir, "live-pipeline.json");
  try {
    await writeFile(file, "keep-me");
    // A directory where the temp file would go makes the temp write fail.
    await mkdir(`${file}.tmp`);
    await assert.rejects(writeFileAtomic(file, "half-written"));
    assert.equal(await readFile(file, "utf8"), "keep-me");
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test("the local pipeline write fails closed instead of truncating the stored record", async () => {
  const dir = await scratch();
  const cwd = process.cwd();
  const saved = { vercel: process.env.VERCEL, blob: process.env.BLOB_READ_WRITE_TOKEN, kv: process.env.KV_REST_API_URL, kvToken: process.env.KV_REST_API_TOKEN };
  try {
    const dataDir = path.join(dir, "data");
    await mkdir(dataDir, { recursive: true });
    const file = path.join(dataDir, "live-pipeline.json");
    await writeFile(file, '{"rows":[],"siteId":"sassy-closet-shop"}\n');
    // A directory where the temp file would go forces the write to fail.
    await mkdir(`${file}.tmp`);
    delete process.env.VERCEL;
    delete process.env.BLOB_READ_WRITE_TOKEN;
    delete process.env.KV_REST_API_URL;
    delete process.env.KV_REST_API_TOKEN;
    process.chdir(dir);
    const { emptyPipelineDocument } = await import("../lib/pipeline");
    const { writePipelineRecord } = await import("../lib/pipeline-store");
    await assert.rejects(writePipelineRecord(emptyPipelineDocument("sassy-closet-shop")));
    assert.equal(await readFile(file, "utf8"), '{"rows":[],"siteId":"sassy-closet-shop"}\n');
  } finally {
    process.chdir(cwd);
    if (saved.vercel === undefined) delete process.env.VERCEL; else process.env.VERCEL = saved.vercel;
    if (saved.blob === undefined) delete process.env.BLOB_READ_WRITE_TOKEN; else process.env.BLOB_READ_WRITE_TOKEN = saved.blob;
    if (saved.kv === undefined) delete process.env.KV_REST_API_URL; else process.env.KV_REST_API_URL = saved.kv;
    if (saved.kvToken === undefined) delete process.env.KV_REST_API_TOKEN; else process.env.KV_REST_API_TOKEN = saved.kvToken;
    await rm(dir, { recursive: true, force: true });
  }
});
