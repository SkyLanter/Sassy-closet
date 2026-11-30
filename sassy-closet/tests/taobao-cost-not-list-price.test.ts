import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";

test("Tra link never writes the Taobao list or promo ¥ into cost", () => {
  const src = fs.readFileSync(path.join(process.cwd(), "components/IntakeApp.tsx"), "utf8");
  const start = src.indexOf("async function onTaobaoLookup");
  const end = src.indexOf("function resetForm", start);
  assert.ok(start > -1 && end > start, "onTaobaoLookup body not found");
  const body = src.slice(start, end);

  // No cost write of any kind from the lookup handler.
  assert.equal(body.includes("setCostCny("), false);
  assert.equal(body.includes("setCostUsd("), false);
  assert.equal(/listCny|promoCny/.test(body), false);

  // Cost fields stay visible and the panel still shows list/promo ¥ to read.
  assert.match(src, /data-testid="cost-cny"/);
  assert.match(src, /data-testid="cost-usd"/);
  assert.match(src, /Giá list:/);
  assert.match(src, /item\.promoCny/);
});
