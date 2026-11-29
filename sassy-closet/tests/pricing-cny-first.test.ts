import assert from "node:assert/strict";
import { test } from "node:test";
import { captionPriceLine, intakePriceView, sellPriceFlag } from "../lib/pricing";

const FX = 6.723;
const desk = {
  ma: "V01", kind: "V",
  costCny: "37", costUsd: "5.50", costCurrency: "USD",   // what the desk sends for ¥37
  sellUsd: "", sellCny: "", sellCurrency: "USD",
  fxRate: FX,
};

test("blank sell prices from the ¥, not the cent-rounded $ copy", () => {
  assert.equal(intakePriceView(desk).dollars, 21);
  assert.equal(intakePriceView(desk).label, "$21");
});

test("a typed $20 on ¥37 V is under the floor (34.98%)", () => {
  const typed = { ...desk, sellUsd: "20" };
  assert.equal(intakePriceView(typed).flag, "under-margin");
  assert.equal(sellPriceFlag(typed), "under-margin");
  assert.equal(captionPriceLine(typed), "Inbox giá");
});

test("$-only cost still prices from $", () => {
  assert.equal(intakePriceView({ ...desk, costCny: "" }).dollars, 20);
  assert.equal(sellPriceFlag({ ...desk, costCny: "", sellUsd: "20" }), "ok");
});

test("¥-only cost unchanged", () => {
  assert.equal(intakePriceView({ ...desk, costUsd: "", costCurrency: "CNY" }).dollars, 21);
  assert.equal(
    sellPriceFlag({ ...desk, costUsd: "", costCurrency: "CNY", sellUsd: "20" }),
    "under-margin",
  );
});

test("S06 stays $25", () => {
  const view = intakePriceView({ ...desk, ma: "S06", kind: "S" });
  assert.equal(view.dollars, 25);
  assert.equal(view.label, "$25");
  assert.equal(view.flag, "ok");
});
