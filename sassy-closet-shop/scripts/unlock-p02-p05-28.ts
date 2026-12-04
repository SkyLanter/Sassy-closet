import {
  readStoredCatalogRecord,
  writeLiveCatalogDocument,
} from "../lib/catalog-store";
import { assertApplyAndBlob } from "./lib/apply-guard";

async function main() {
  const stored = await readStoredCatalogRecord();
  if (!process.argv.includes("--apply")) {
    if (stored?.source !== "blob") {
      console.log(
        `Dry run: catalog source is ${stored?.source ?? "missing"}. Would not set P02 or P05.`,
      );
    } else {
      for (const ma of ["P02", "P05"] as const) {
        const p = stored.document.products.find((x) => x.ma === ma);
        if (!p) {
          console.log(`Dry run: ${ma} is missing. Would not write.`);
          continue;
        }
        console.log(
          `Dry run: would set ${ma} from ${p.status} $${p.priceUsd ?? "none"} to available $28.`,
        );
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
  for (const ma of ["P02", "P05"] as const) {
    const p = doc.products.find((x) => x.ma === ma);
    if (!p) throw new Error("missing " + ma);
    p.priceUsd = 28;
    p.status = "available";
    console.log("set", ma, p.status, p.priceUsd);
  }
  const result = await writeLiveCatalogDocument(doc);
  console.log(
    "wrote blob",
    "products",
    result.products?.length ?? doc.products.length,
    "blobWritten",
    (result as { blobWritten?: boolean }).blobWritten,
  );
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
