import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import test from "node:test";

const SMOKE = readFileSync(path.join(process.cwd(), "scripts", "smoke-seo-trust.ts"), "utf8");

test("smoke:seo has no Q02-only unlisted check (Q02 is a normal mã)", () => {
  assert.doesNotMatch(SMOKE, /Q02 must stay unlisted/);
  assert.doesNotMatch(SMOKE, /product\.ma === ["'`]Q02["'`]/);
});

test("smoke:seo still fails any held or never-list mã in the seed", () => {
  assert.match(SMOKE, /for \(const ma of HELD_OFF_SELL\)/);
  assert.match(SMOKE, /must stay off sell/);
});

test("smoke:seo status-bar gate matches rootSeo's current statusBarStyle", () => {
  const seo = readFileSync(path.join(process.cwd(), "lib", "seo.ts"), "utf8");
  const current = seo.match(/statusBarStyle:\s*["']([^"']+)["']/)?.[1];
  assert.ok(current, "rootSeo sets appleWebApp.statusBarStyle");
  assert.match(SMOKE, new RegExp(`statusBarStyle !== ["']${current}["']`));
  assert.doesNotMatch(SMOKE, /black-translucent/);
});
