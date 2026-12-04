import assert from "node:assert/strict";
import test from "node:test";
import { NextRequest } from "next/server";
import { proxy } from "../proxy";

// A pasted URL can carry a broken percent escape. Those segments cannot name a
// mã or a category, so the shop must answer 404 like any other unknown look —
// not 500 from the router's DecodeError while it decodes the dynamic segment.
const BROKEN = [
  "/m/%zz",
  "/m/%E0%A4%A",
  "/m/%C3",
  "/m/%FF",
  "/m/A01%2",
  "/c/%zz",
  "/share/m/%zz",
  "/products/A01/%zz",
];

test("proxy answers 404 for a broken percent escape instead of letting the router 500", () => {
  for (const pathname of BROKEN) {
    const response = proxy(new NextRequest(`http://127.0.0.1${pathname}`));
    assert.equal(response.status, 404, pathname);
    assert.match(response.headers.get("cache-control") ?? "", /no-store/, pathname);
    assert.match(response.headers.get("x-robots-tag") ?? "", /noindex/, pathname);
  }
});

test("a readable mã path still reaches the page and keeps its redirects", () => {
  const page = proxy(new NextRequest("http://127.0.0.1/m/A01"));
  assert.equal(page.status, 200);
  const redirect = proxy(new NextRequest("http://127.0.0.1/m/a01"));
  assert.equal(redirect.status, 308);
  assert.match(redirect.headers.get("location") ?? "", /\/m\/A01$/);
});
