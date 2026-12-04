import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { HELD_INCOMPLETE_MAS } from "../lib/held-incomplete";
import { parseIntakeImportJson } from "../lib/intake-import";

test("intake paste refuses every held mã (any spelling) and the whole paste", () => {
  for (const ma of HELD_INCOMPLETE_MAS) {
    const r = parseIntakeImportJson(JSON.stringify({ ma, status: "staged" }));
    assert.equal(r.ok, false, ma);
    if (!r.ok) assert.match(r.error, /held/, ma);
  }
  assert.equal(parseIntakeImportJson(JSON.stringify({ ma: " a027 ", status: "staged" })).ok, false);
  const mixed = parseIntakeImportJson(
    JSON.stringify({ submissions: [{ ma: "A07", status: "staged" }, { ma: "S19", status: "staged" }] }),
  );
  assert.equal(mixed.ok, false);
});

test("intake paste still imports a normal staged mã", () => {
  const r = parseIntakeImportJson(JSON.stringify({ ma: "A07", status: "staged" }));
  assert.equal(r.ok, true);
  if (r.ok) assert.equal(r.submissions[0].ma, "A07");
});

test("Tra list skips held rows next to the staged filter", () => {
  const src = readFileSync(new URL("../app/admin/actions.ts", import.meta.url), "utf8");
  assert.match(src, /submission\.status === "staged" && !isOffLiveSell\(submission\.ma\)/);
});
