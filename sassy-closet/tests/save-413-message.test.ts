import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";

test("intake save names a too-big photo batch (413) before parsing JSON", () => {
  const src = fs.readFileSync(path.join(process.cwd(), "components/IntakeApp.tsx"), "utf8");

  const start = src.indexOf("async function save(");
  assert.ok(start >= 0, "IntakeApp.tsx must define save()");
  const end = src.indexOf("async function onSaveClick", start);
  assert.ok(end > start, "save() must be followed by onSaveClick()");
  const body = src.slice(start, end);

  const i413 = body.indexOf("response.status === 413");
  const iJson = body.indexOf("response.json(");
  assert.ok(i413 >= 0, "save() must check for a 413");
  assert.ok(i413 < iJson, "the 413 check must run before response.json()");

  const branch = body.slice(i413, iJson);
  assert.ok(branch.includes("Ảnh nặng quá"), "the 413 branch must name the too-big photo batch");
  assert.ok(!branch.includes("Kiểm tra mạng"), "the 413 branch must not blame the network");

  assert.match(body, /response\.json\(\)\.catch\(/, "save() must tolerate a non-JSON reply");
});
