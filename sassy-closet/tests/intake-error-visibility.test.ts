import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";

test("Sửa confirm closes after save() returns, success or failure, so intake-error is visible", () => {
  const src = fs.readFileSync(path.join(process.cwd(), "components/IntakeApp.tsx"), "utf8");
  const start = src.indexOf("async function confirmSave(");
  assert.ok(start >= 0);
  const end = src.indexOf("function toggleSize(", start);
  assert.ok(end > start);
  const body = src.slice(start, end);
  assert.ok(!/if\s*\(\s*ok\s*\)\s*setConfirm\(null\)/.test(body), "confirm must not close only on success");
  const iSave = body.indexOf("await save(");
  const iClose = body.indexOf("setConfirm(null)");
  assert.ok(iSave >= 0);
  assert.ok(iClose > iSave);
  assert.ok(!body.includes("pushToast"));
});

test("Tìm theo mã: only 404 / missing staged is 'not found'; other errors surface data.error", () => {
  const src = fs.readFileSync(path.join(process.cwd(), "components/IntakeApp.tsx"), "utf8");
  const start = src.indexOf("async function onFindCode(");
  const end = src.indexOf("async function onFindPhoto(", start);
  assert.ok(start >= 0);
  assert.ok(end > start);
  const body = src.slice(start, end);
  assert.ok(!body.includes("!response.ok || !data.staged"), "a 503 must not read as not-found");
  assert.match(body, /response\.status === 404/);
  assert.match(body, /setError\(data\.error \?\? INTAKE_READ_VI\)/);
  assert.match(body, /if \(!code\) \{\s*setFindMiss\(true\);/);
  assert.match(src, /const INTAKE_READ_VI = /);
});
