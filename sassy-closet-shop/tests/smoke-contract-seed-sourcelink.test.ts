import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import test from "node:test";

const SMOKE = readFileSync(path.join(process.cwd(), "scripts", "smoke-contract.ts"), "utf8");

test("smoke:contract does not call a seed sourceLink invented", () => {
  assert.doesNotMatch(SMOKE, /invented a Taobao sourceLink/);
  assert.doesNotMatch(SMOKE, /if \(product\.sourceLink\)/);
});

test("smoke:contract still pins dropship for the original 10", () => {
  assert.match(SMOKE, /isKnownSeedMa\(item\.ma\)/);
  assert.match(SMOKE, /must be dropship until Boss marks on_hand/);
});

test("smoke:contract still requires the first 10 seed mãs in KNOWN_SEED_MAS order", () => {
  assert.match(SMOKE, /seedMas\.slice\(0, KNOWN_SEED_MAS\.length\)/);
  assert.match(SMOKE, /Seed mãs drifted/);
});
