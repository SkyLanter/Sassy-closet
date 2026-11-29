import assert from "node:assert/strict";
import { test } from "node:test";
import { captionPriceLine, intakePriceView, sellPriceFlag } from "../lib/pricing";

// Made-up amounts for this file only: nothing here is a real cost or sell price.
const SYNTH_YEN = "37";
const SYNTH_ROUNDED_USD = "5.50"; // SYNTH_YEN / FX, cent-rounded like the desk's $ box
const SYNTH_TYPED_SELL = "20";

const FX = 6.723;
const desk = {
  ma: "V01", kind: "V",
  costCny: SYNTH_YEN, costUsd: SYNTH_ROUNDED_USD, costCurrency: "USD", // what the desk sends for a typed yen cost
  sellUsd: "", sellCny: "", sellCurrency: "USD",
  fxRate: FX,
};

test("blank sell prices from the ¥, not the cent-rounded $ copy", () => {
  assert.equal(intakePriceView(desk).dollars, 21);
  assert.equal(intakePriceView(desk).label, "$21");
});

test("a typed sell on the synthetic yen V cost is under the floor (34.98%)", () => {
  const typed = { ...desk, sellUsd: SYNTH_TYPED_SELL };
  assert.equal(intakePriceView(typed).flag, "under-margin");
  assert.equal(sellPriceFlag(typed), "under-margin");
  assert.equal(captionPriceLine(typed), "Inbox giá");
});

test("$-only cost still prices from $", () => {
  assert.equal(intakePriceView({ ...desk, costCny: "" }).dollars, 20);
  assert.equal(sellPriceFlag({ ...desk, costCny: "", sellUsd: SYNTH_TYPED_SELL }), "ok");
});

test("¥-only cost unchanged", () => {
  assert.equal(intakePriceView({ ...desk, costUsd: "", costCurrency: "CNY" }).dollars, 21);
  assert.equal(
    sellPriceFlag({ ...desk, costUsd: "", costCurrency: "CNY", sellUsd: SYNTH_TYPED_SELL }),
    "under-margin",
  );
});

test("S06 stays $25", () => {
  const view = intakePriceView({ ...desk, ma: "S06", kind: "S" });
  assert.equal(view.dollars, 25);
  assert.equal(view.label, "$25");
  assert.equal(view.flag, "ok");
});
