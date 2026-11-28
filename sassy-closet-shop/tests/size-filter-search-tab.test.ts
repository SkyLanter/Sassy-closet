import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import type { AsiaSizeLetter } from "../lib/asia-size";
import { collectShopSizes, shopResultSizeOptions } from "../lib/shop-sizes";

const boardPath = new URL("../components/featured-board.tsx", import.meta.url);

test("a size from the full search still filters a tab that lacks it", () => {
  const results: Array<{ ma: string; sizes: AsiaSizeLetter[] }> = [
    { ma: "A01", sizes: ["M"] },
    { ma: "D01", sizes: ["L"] },
  ];
  const options = shopResultSizeOptions(results);
  assert.deepEqual(options, ["M", "L"]);
  const dresses = results.filter((row) => row.ma.startsWith("D"));
  const active = options.includes("M") ? "M" : null;
  const visible = active ? dresses.filter((row) => row.sizes.includes(active)) : dresses;
  assert.deepEqual(
    visible.map((row) => row.ma),
    [],
  );

  // Chips taken from the dress tab alone drop M, and the L dress stays on screen.
  const tabOnly = collectShopSizes(dresses);
  const dropped = tabOnly.includes("M") ? "M" : null;
  assert.equal(dropped, null);
  const wronglyVisible = dropped ? dresses.filter((row) => row.sizes.includes(dropped)) : dresses;
  assert.deepEqual(
    wronglyVisible.map((row) => row.ma),
    ["D01"],
  );
});

test("home search builds size chips from the whole result list", () => {
  const board = readFileSync(boardPath, "utf8");
  assert.match(board, /shopResultSizeOptions\(searched\)/);
  assert.equal(board.includes("collectShopSizes(browsing ? searched : inCategory)"), false);
});
