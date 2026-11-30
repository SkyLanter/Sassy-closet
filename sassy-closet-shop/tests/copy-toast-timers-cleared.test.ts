import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import test from "node:test";

function read(rel: string): string {
  return readFileSync(path.join(process.cwd(), rel), "utf8");
}

function storesAndClearsCopiedTimer(rel: string, delayMs: number): void {
  const source = read(rel);
  assert.equal(source.includes("useRef"), true, `${rel} must keep the timer id in a ref`);
  assert.match(
    source,
    new RegExp(String.raw`\w+\.current\s*=\s*window\.setTimeout\(\(\) => setCopied\(false\), ${delayMs}\)`),
    `${rel} must store the ${delayMs}ms copied-reset timer`,
  );
  assert.equal(source.includes("window.clearTimeout("), true, `${rel} must clear the timer`);
  assert.match(
    source,
    /return\s*\(\)\s*=>\s*\{[^}]*clearTimeout/s,
    `${rel} must clear the timer in a useEffect cleanup`,
  );
}

test("copy-ma stores and clears its reset timer", () => {
  storesAndClearsCopiedTimer("components/copy-ma.tsx", 1600);
});

test("ship-draft-form stores and clears its copied timer", () => {
  storesAndClearsCopiedTimer("components/ship-draft-form.tsx", 2000);
});

test("admin console stores and clears toast timers", () => {
  const source = read("app/admin/console.tsx");
  assert.equal(source.includes("useRef"), true, "admin console must keep toast timer ids in a ref");
  assert.equal(source.includes("clearTimeout"), true, "admin console must clear toast timers");
  assert.match(
    source,
    /return\s*\(\)\s*=>\s*\{[^}]*clearTimeout/s,
    "admin console must clear toast timers in a useEffect cleanup",
  );
  const timeouts = source.match(/window\.setTimeout\(/g) ?? [];
  assert.equal(
    timeouts.length,
    1,
    "admin console must keep a single shared window.setTimeout( so inline hide timers are gone",
  );
});

test("keeps the strings smoke:motion checks, and the timing", () => {
  assert.equal(
    read("components/copy-ma.tsx").includes("window.setTimeout(() => setCopied(false), 1600)"),
    true,
  );
  assert.equal(
    read("components/ship-draft-form.tsx").includes("window.setTimeout(() => setCopied(false), 2000)"),
    true,
  );
  const consoleSrc = read("app/admin/console.tsx");
  assert.equal(consoleSrc.includes("toast.id !== id"), true);
  assert.equal(consoleSrc.includes("}, 9000);"), true);
});

test("photo-lightbox still defers onClose through its ref timer", () => {
  const source = read("components/photo-lightbox.tsx");
  assert.match(source, /setTimeout\([\s\S]*?onCloseRef\.current\(\)/);
});
