import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { shopSearchIndex, suggestLooks, type LookSearchItem } from "../lib/look-search";

const layoutPath = new URL("../app/(shop)/layout.tsx", import.meta.url);

test("header search suggestions follow popular order", () => {
  const looks: LookSearchItem[] = [
    { ma: "Z99", titleEn: "Zip pouch", titleVn: "Túi" },
    { ma: "A01", titleEn: "Knit top", titleVn: "Áo" },
    { ma: "A05", titleEn: "Lace top", titleVn: "Áo ren" },
  ];
  const indexed = shopSearchIndex(looks);
  assert.deepEqual(
    indexed.map((look) => look.ma),
    ["A05", "A01", "Z99"],
  );
  assert.deepEqual(
    suggestLooks(indexed, "áo").map((look) => look.ma),
    ["A05", "A01"],
  );
});

test("shop layout builds the header index in popular order", () => {
  const layout = readFileSync(layoutPath, "utf8");
  assert.match(layout, /shopSearchIndex\(shopVisibleLooks\(document\.products\)\)/);
});
