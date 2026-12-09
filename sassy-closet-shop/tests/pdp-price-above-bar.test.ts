import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

test("phone PDP photo budget keeps the price above the buy bar", () => {
  const source = readFileSync(new URL("../app/globals.css", import.meta.url), "utf8");
  const start = source.indexOf("r5: phone PDP");
  const frameAt = source.indexOf(".ky-pdp-media .ky-gallery-frame", start);
  const end = source.indexOf(".ky-pdp-colors {", frameAt);
  const block = source.slice(start, end);

  assert.ok(start >= 0 && frameAt > start && end > frameAt, "phone PDP block markers");
  assert.equal(block.includes("max(16.25rem"), false);

  const frameRule = ruleBody(block, ".ky-pdp-media .ky-gallery-frame");
  assert.match(frameRule, /var\(--pdp-photo-budget\)/);
  assert.match(frameRule, /max\(10rem/);

  const plainRule = ruleBody(block, ".ky-pdp:not(:has(.ky-pdp-colors)) .ky-gallery-frame");
  assert.equal(plainRule.includes("width: 100%;"), false);
  assert.match(plainRule, /var\(--pdp-photo-budget\)/);

  assert.match(block, /aspect-ratio: 3 \/ 4/);
  assert.match(block, /var\(--shop-buy-bar-space/);

  assert.ok(source.includes(".ky-buy-bar {\n  transform-origin: center bottom;\n}"));
  assert.ok(
    source.includes('[data-testid="shop-ship-bar"],\n  [data-testid="shop-buy-bar-spacer"],'),
  );
});

function ruleBody(block: string, selector: string): string {
  const at = block.indexOf(selector);
  assert.ok(at >= 0, selector);
  const open = block.indexOf("{", at);
  const close = block.indexOf("}", open);
  assert.ok(open > at && close > open, selector);
  return block.slice(open + 1, close);
}
