import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import test from "node:test";
import { overlayCustomerStockVoice } from "../lib/catalog-store";
import { listedLookDescriptionEn, listedLookDescriptionVn } from "../lib/dropship-copy";
import { parseCatalogDocument } from "../lib/product-parse";
import { shopVisibleLooks } from "../lib/site-settings";

const SMOKE = readFileSync(path.join(process.cwd(), "scripts", "smoke-dropship.ts"), "utf8");
const seed = parseCatalogDocument(
  JSON.parse(readFileSync(path.join(process.cwd(), "data", "products.json"), "utf8")) as unknown,
);

function extraOpsBlock(): string {
  const start = SMOKE.indexOf("const extraOps = overlayCustomerStockVoice");
  const end = SMOKE.indexOf("const kept = parseSourceLink");
  assert.ok(start >= 0 && end > start, "extra-ops block is present");
  return SMOKE.slice(start, end);
}

test("seed stores the live A03 ivory ruffle blouse", () => {
  const a03 = seed.products.find((product) => product.ma === "A03");
  assert.ok(a03);
  assert.equal(a03.titleEn, "Ivory ruffle blouse");
  assert.equal(a03.titleVn, "Áo bèo kem");
  assert.equal(a03.descriptionEn, "Soft form · light ruffle.");
  assert.equal(a03.descriptionVn, "Form mềm · nữ tính.");
  assert.ok(a03.images.length > 0);
  const listed = shopVisibleLooks(seed.products).find((look) => look.ma === "A03");
  assert.ok(listed, "live /m/A03");
  assert.ok(listed.images.length > 0);
});

test("A99 is free in the seed", () => {
  assert.equal(
    seed.products.some((product) => product.ma === "A99"),
    false,
  );
});

test("extra-mã ops overlay block uses invented A99", () => {
  const block = extraOpsBlock();
  assert.match(block, /ma: "A99"/);
  assert.match(block, /One unique top\. Message A99 to order — sourced after you inbox\./);
  assert.match(block, /Áo độc bản\. Nhắn tin A99 để đặt\./);
  assert.match(block, /const cleanedA99 = extraOps\.products\.find\(\(product\) => product\.ma === "A99"\)/);
  assert.match(block, /cleanedA99\.descriptionEn !== "" \|\| cleanedA99\.descriptionVn !== ""/);
  assert.match(
    block,
    /\$\{cleanedA99\.descriptionEn\} \$\{cleanedA99\.descriptionVn\}/,
  );
  assert.match(block, /listedLookDescriptionEn\("A99"\) !== "" \|\| listedLookDescriptionVn\("A99"\) !== ""/);
  assert.doesNotMatch(block, /A03/);
  assert.match(block, /Extra mãs with invented unique\/ops copy must overlay to a blank description/);
  assert.match(block, /Blanked extra copy must not keep filler words/);
  assert.match(block, /Do not invent listed-look filler for extras/);
});

test("photo-less A03 gates and recordedHubSourceLink A03 stay", () => {
  assert.match(SMOKE, /const photoLessA03 = \{/);
  assert.match(
    SMOKE,
    /shopVisibleLooks\(\[photoLessA03\]\)\.some\(\(look\) => look\.ma === "A03"\)/,
  );
  assert.match(SMOKE, /Looks with no own photos must not list on the shop/);
  assert.match(
    SMOKE,
    /!shopVisibleProducts\(\[photoLessA03\]\)\.some\(\(product\) => product\.ma === "A03"\)/,
  );
  assert.match(SMOKE, /Admin catalog may still keep a photo-less extra/);
  assert.match(SMOKE, /recordedHubSourceLink\("A03"\) !== null/);
  assert.match(SMOKE, /A03 must not get a recorded hub link/);
});

test("invented A99 ops copy overlays to a blank description and leaves live A03", () => {
  const seedA01 = seed.products.find((product) => product.ma === "A01");
  const seedA03 = seed.products.find((product) => product.ma === "A03");
  assert.ok(seedA01);
  assert.ok(seedA03);
  const ops = overlayCustomerStockVoice({
    ...seed,
    products: [
      ...seed.products,
      {
        ...seedA01,
        ma: "A99",
        titleEn: "Top",
        titleVn: "Áo",
        descriptionEn: "One unique top. Message A99 to order — sourced after you inbox.",
        descriptionVn: "Áo độc bản. Nhắn tin A99 để đặt.",
      },
    ],
  });
  const a99 = ops.products.find((product) => product.ma === "A99");
  assert.ok(a99);
  assert.equal(a99.titleEn, "Top");
  assert.equal(a99.descriptionEn, "");
  assert.equal(a99.descriptionVn, "");
  assert.equal(/unique|listed |độc bản|sourced after/i.test(`${a99.descriptionEn} ${a99.descriptionVn}`), false);
  assert.equal(listedLookDescriptionEn("A99"), "");
  assert.equal(listedLookDescriptionVn("A99"), "");
  const live = ops.products.find((product) => product.ma === "A03");
  assert.ok(live);
  assert.equal(live.titleEn, "Ivory ruffle blouse");
  assert.equal(live.descriptionEn, seedA03.descriptionEn);
  assert.equal(live.descriptionVn, seedA03.descriptionVn);
});
