import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

test("bugcheck reads P02 and P05 as the catalog $25", () => {
  const seed = JSON.parse(readFileSync(new URL("../data/products.json", import.meta.url), "utf8")) as {
    products: Array<{ ma: string; status: string; priceUsd: number | null }>;
  };
  const p02 = seed.products.find((product) => product.ma === "P02");
  const p05 = seed.products.find((product) => product.ma === "P05");
  assert.equal(p02?.status, "available");
  assert.equal(p02?.priceUsd, 25);
  assert.equal(p05?.status, "available");
  assert.equal(p05?.priceUsd, 25);

  const smoke = readFileSync(new URL("../scripts/smoke-bugcheck.ts", import.meta.url), "utf8");
  assert.equal(smoke.includes("P02/P05 must stay Hold with no USD"), false);
  assert.match(smoke, /P02 and P05 must stay available at the catalog \$25/);
  assert.match(smoke, /Hold P05 must reject a USD price/);
});
