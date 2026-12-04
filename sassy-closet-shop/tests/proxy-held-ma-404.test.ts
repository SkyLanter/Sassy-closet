import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import test from "node:test";
import { NextRequest } from "next/server";
import { proxy } from "../proxy";
import { HELD_INCOMPLETE_MAS, NEVER_LIST_MAS, isOffLiveSell } from "../lib/held-incomplete";
import { canonicalMaSpelling, isValidMa } from "../lib/ma";
import { PRIVATE_ROBOTS_TAG } from "../lib/private-robots";

function request(pathname: string) {
  return proxy(new NextRequest("https://shop.example.com" + pathname));
}

test("a non-canonical spelling of a held mã answers 404 instead of redirecting", () => {
  assert.ok(HELD_INCOMPLETE_MAS.length > 0);
  const held = HELD_INCOMPLETE_MAS[0]!;
  const lower = held.toLowerCase();
  const padded = `${lower[0]}${lower.slice(1).padStart(3, "0")}`;
  assert.notEqual(lower, held);
  assert.equal(canonicalMaSpelling(lower), held);
  assert.equal(canonicalMaSpelling(padded), held);

  const paths = [
    `/m/${lower}`,
    `/m/${padded}`,
    `/share/m/${lower}`,
    `/m/${lower}/extra`,
    `/m/${lower}/m/A01`,
  ];
  for (const pathname of paths) {
    const response = request(pathname);
    assert.equal(response.status, 404, pathname);
  }
});

test("the held 404 carries the same private no-store shape as the undecodable 404", () => {
  const held = HELD_INCOMPLETE_MAS[0]!;
  const response = request(`/m/${held.toLowerCase()}`);
  assert.equal(response.status, 404);
  assert.equal(
    response.headers.get("cache-control"),
    "private, no-store, no-cache, max-age=0, must-revalidate",
  );
  assert.equal(response.headers.get("cdn-cache-control"), "private, no-store");
  assert.equal(response.headers.get("vercel-cdn-cache-control"), "private, no-store");
  assert.equal(response.headers.get("content-type"), "text/plain; charset=utf-8");
  assert.equal(response.headers.get("x-robots-tag"), PRIVATE_ROBOTS_TAG);
  assert.equal(response.headers.get("location"), null);
});

test("a non-canonical spelling of a never-listed mã answers 404", () => {
  for (const ma of NEVER_LIST_MAS) {
    const response = request(`/m/${ma.toLowerCase()}`);
    assert.equal(response.status, 404, ma);
  }
});

test("a visible mã still redirects to its canonical path", () => {
  const visible = ["B01", "B02", "C01", "D01", "E01", "F01", "P01", "S01", "V01"].find(
    (m) => isValidMa(m) && !isOffLiveSell(m),
  );
  assert.ok(visible);
  assert.notEqual(visible.toLowerCase(), visible);

  for (const pathname of [`/m/${visible.toLowerCase()}`, `/share/m/${visible.toLowerCase()}`]) {
    const response = request(pathname);
    assert.equal(response.status, 308, pathname);
    const location = response.headers.get("location") ?? "";
    assert.ok(location.endsWith(`/m/${visible}`), `${pathname} → ${location}`);
  }
});

test("proxy.ts uses isOffLiveSell, not isHeldIncompleteMa", () => {
  const source = readFileSync(path.join(process.cwd(), "proxy.ts"), "utf8");
  assert.ok(source.includes("isOffLiveSell"));
  assert.ok(!source.includes("isHeldIncompleteMa"));
});
