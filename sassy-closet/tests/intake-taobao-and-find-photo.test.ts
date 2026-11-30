import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";

test("Tra link clears the previous item and seller colors before fetching, and replaces colors on success", () => {
  const src = fs.readFileSync(path.join(process.cwd(), "components/IntakeApp.tsx"), "utf8");
  const start = src.indexOf("async function onTaobaoLookup(");
  const end = src.indexOf("function resetForm(", start);
  assert.ok(start >= 0, "onTaobaoLookup not found");
  assert.ok(end >= 0, "resetForm not found");
  const body = src.slice(start, end);
  const iFetch = body.indexOf('fetch("/api/taobao-lookup"');
  assert.ok(iFetch >= 0, "taobao-lookup fetch not found");
  const iItem = body.indexOf("setTbItem(null)");
  const iColors = body.indexOf("setSellerColors([])");
  assert.ok(iItem >= 0 && iItem < iFetch, `setTbItem(null) must run before fetch (index ${iItem}, fetch ${iFetch})`);
  assert.ok(iColors >= 0 && iColors < iFetch, `setSellerColors([]) must run before fetch (index ${iColors}, fetch ${iFetch})`);
  assert.equal(/setSellerColors\(\(current\)/.test(body), false, "must replace, not merge");
  // #396: lookup must not prefill cost from item.listCny; see taobao-cost-not-list-price.test.ts.
  assert.equal(body.includes("if (item.listCny)"), false);
});

test("find-by-photo input resets its value so the same file can be retried", () => {
  const src = fs.readFileSync(path.join(process.cwd(), "components/IntakeApp.tsx"), "utf8");
  const s = src.indexOf("Thả / chọn ảnh đã lưu để tìm mã");
  const e = src.indexOf("</label>", s);
  assert.ok(s >= 0 && e > s, "find-by-photo label not found");
  const block = src.slice(s, e);
  assert.equal(block.includes('event.target.value = ""'), true);
  const f = src.indexOf("Thêm ảnh");
  const fe = src.indexOf("</label>", f);
  assert.ok(f >= 0 && fe > f, "form photo picker not found");
  assert.equal(src.slice(f, fe).includes('event.target.value = ""'), false);
});
