/** Rename H01 Red → Wine on live Blob only (seed already owns image binds). */
import { readStoredCatalogRecord, writeLiveCatalogDocument } from "../lib/catalog-store";
import { assertApplyAndBlob } from "./lib/apply-guard";

async function main() {
  const stored = await readStoredCatalogRecord();
  if (!process.argv.includes("--apply")) {
    if (stored?.source !== "blob") {
      console.log(
        `Dry run: catalog source is ${stored?.source ?? "missing"}. Would not rename H01.`,
      );
    } else {
      const h01 = stored.document.products.find((p) => p.ma === "H01");
      const reds = h01?.colors.filter((c) => c.name.trim().toLowerCase() === "red") ?? [];
      if (!h01) {
        console.log("Dry run: H01 is missing. Would not write.");
      } else if (reds.length === 0) {
        console.log("Dry run: H01 has no Red chip. Would not change colors.");
      } else {
        console.log(`Dry run: would rename H01 ${reds.map((c) => c.name).join(", ")} to Wine.`);
      }
    }
    console.log("Dry run: pass --apply");
    return;
  }
  assertApplyAndBlob(process.argv, stored?.source);
  if (!stored) {
    throw new Error("Refusing to write: catalog source is missing, not blob");
  }
  const doc = stored.document;
  const next = {
    ...doc,
    products: doc.products.map((p) => {
      if (p.ma !== "H01") return p;
      return {
        ...p,
        colors: p.colors.map((c) =>
          c.name.trim().toLowerCase() === "red" ? { ...c, name: "Wine" } : c,
        ),
      };
    }),
  };
  const written = await writeLiveCatalogDocument(next);
  const h = written.document.products.find((p) => p.ma === "H01");
  console.log(JSON.stringify({ colors: h?.colors, images: h?.images }, null, 2));
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
