import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { GET as getFxRoute, POST as postFxRoute } from "../app/api/fx/route";
import { resetStoreBackendForTests } from "../lib/store-backend";

type FxResponse = {
  usd_cny?: number;
  updated?: string;
  label?: string;
  error?: string;
};

type DiskStore = {
  fx: {
    usd_cny: number;
    updated: string;
  };
};

type RejectedCase = {
  label: string;
  makeRequest: () => Request;
  expectedError: RegExp;
};

const BAND_ERROR = /Tỷ giá phải nằm trong khoảng/;
const POSITIVE_ERROR = /Tỷ giá phải là số dương/;

async function withTemp(fn: (tmp: string) => Promise<void>) {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "fx-band-"));
  const saved = { ...process.env };
  for (const key of Object.keys(process.env)) {
    if (/BLOB|KV_|VERCEL/.test(key)) delete process.env[key];
  }
  process.env.SASSY_DATA_DIR = tmp;
  resetStoreBackendForTests();
  try {
    await fn(tmp);
  } finally {
    process.env = saved;
    resetStoreBackendForTests();
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}

function fxRequest(body: unknown): Request {
  return new Request("http://127.0.0.1/api/fx", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
}

function rawFxRequest(rawBody: string): Request {
  return new Request("http://127.0.0.1/api/fx", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: rawBody,
  });
}

const OUT_OF_BAND_CASES: RejectedCase[] = [0.149, 4.99, 10.01, 100, 1e308].map((rate) => ({
  label: `out-of-band ${rate}`,
  makeRequest: () => fxRequest({ usd_cny: rate }),
  expectedError: BAND_ERROR,
}));

const INVALID_INPUT_CASES: RejectedCase[] = [
  {
    label: "zero",
    makeRequest: () => fxRequest({ usd_cny: 0 }),
    expectedError: POSITIVE_ERROR,
  },
  {
    label: "negative",
    makeRequest: () => fxRequest({ usd_cny: -6.723 }),
    expectedError: POSITIVE_ERROR,
  },
  {
    label: "broken JSON",
    makeRequest: () => rawFxRequest("{not-valid-json"),
    expectedError: POSITIVE_ERROR,
  },
  {
    label: "missing usd_cny",
    makeRequest: () => fxRequest({}),
    expectedError: POSITIVE_ERROR,
  },
  {
    label: "non-numeric string",
    makeRequest: () => fxRequest({ usd_cny: "abc" }),
    expectedError: POSITIVE_ERROR,
  },
];

const ALL_REJECTED_CASES: RejectedCase[] = [...OUT_OF_BAND_CASES, ...INVALID_INPUT_CASES];

test("POST /api/fx accepts and saves CNY per USD rates within the inclusive 5 to 10 band", async () => {
  for (const rate of [6.723, 5, 10, 6.71]) {
    await withTemp(async (tmp) => {
      const res = await postFxRoute(fxRequest({ usd_cny: rate }));
      assert.equal(res.status, 200, `expected 200 for ${rate}`);
      const posted = (await res.json()) as FxResponse;
      assert.equal(posted.usd_cny, rate);

      const getRes = await getFxRoute();
      assert.equal(getRes.status, 200);
      const current = (await getRes.json()) as FxResponse;
      assert.equal(current.usd_cny, rate);

      const storePath = path.join(tmp, "submissions.json");
      assert.equal(fs.existsSync(storePath), true);
      const disk = JSON.parse(fs.readFileSync(storePath, "utf8")) as DiskStore;
      assert.equal(disk.fx.usd_cny, rate);
    });
  }
});

test("POST /api/fx rejects out-of-band CNY per USD rates with 400 naming the 5 to 10 band", async () => {
  await withTemp(async () => {
    for (const item of OUT_OF_BAND_CASES) {
      const res = await postFxRoute(item.makeRequest());
      assert.equal(res.status, 400, `expected 400 for ${item.label}`);
      const body = (await res.json()) as FxResponse;
      assert.match(body.error ?? "", item.expectedError, `unexpected error for ${item.label}`);
    }
  });
});

test("POST /api/fx rejects non-positive and malformed inputs with the existing 400 message", async () => {
  await withTemp(async () => {
    for (const item of INVALID_INPUT_CASES) {
      const res = await postFxRoute(item.makeRequest());
      assert.equal(res.status, 400, `expected 400 for ${item.label}`);
      const body = (await res.json()) as FxResponse;
      assert.match(body.error ?? "", item.expectedError, `unexpected error for ${item.label}`);
    }
  });
});

test("rejected POST in a fresh dir creates no submissions.json and GET still returns 6.723", async () => {
  await withTemp(async (tmp) => {
    const storePath = path.join(tmp, "submissions.json");
    for (const item of ALL_REJECTED_CASES) {
      const res = await postFxRoute(item.makeRequest());
      assert.equal(res.status, 400, `expected 400 for ${item.label}`);
      assert.equal(
        fs.existsSync(storePath),
        false,
        `submissions.json should not exist after ${item.label}`,
      );
    }

    const getRes = await getFxRoute();
    assert.equal(getRes.status, 200);
    const current = (await getRes.json()) as FxResponse;
    assert.equal(current.usd_cny, 6.723);
    assert.equal(fs.existsSync(storePath), false);
  });
});

test("after saving 6.723, every rejected POST leaves GET and on-disk usd_cny and updated unchanged", async () => {
  await withTemp(async (tmp) => {
    const seedRes = await postFxRoute(fxRequest({ usd_cny: 6.723 }));
    assert.equal(seedRes.status, 200);

    const storePath = path.join(tmp, "submissions.json");
    const savedRaw = fs.readFileSync(storePath, "utf8");
    const savedDisk = JSON.parse(savedRaw) as DiskStore;
    assert.equal(savedDisk.fx.usd_cny, 6.723);
    assert.equal(typeof savedDisk.fx.updated, "string");
    assert.ok(savedDisk.fx.updated.length > 0);
    const savedUpdated = savedDisk.fx.updated;

    for (const item of ALL_REJECTED_CASES) {
      const res = await postFxRoute(item.makeRequest());
      assert.equal(res.status, 400, `expected 400 for ${item.label}`);
      const body = (await res.json()) as FxResponse;
      assert.match(body.error ?? "", item.expectedError, `unexpected error for ${item.label}`);

      const getRes = await getFxRoute();
      assert.equal(getRes.status, 200);
      const current = (await getRes.json()) as FxResponse;
      assert.equal(current.usd_cny, 6.723, `GET usd_cny changed after ${item.label}`);
      assert.equal(current.updated, savedUpdated, `GET updated changed after ${item.label}`);

      const afterRaw = fs.readFileSync(storePath, "utf8");
      const afterDisk = JSON.parse(afterRaw) as DiskStore;
      assert.equal(afterDisk.fx.usd_cny, 6.723, `disk usd_cny changed after ${item.label}`);
      assert.equal(afterDisk.fx.updated, savedUpdated, `disk updated changed after ${item.label}`);
      assert.equal(afterRaw, savedRaw, `disk file changed after ${item.label}`);
    }
  });
});
