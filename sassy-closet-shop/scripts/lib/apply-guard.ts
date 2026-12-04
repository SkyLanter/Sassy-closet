/** Live one-off scripts write the catalog only with --apply, and only from a blob read. */
export function assertApplyAndBlob(argv: readonly string[], source: string | undefined): void {
  if (!argv.includes("--apply")) {
    throw new Error("Dry run: pass --apply");
  }
  if (source !== "blob") {
    throw new Error(`Refusing to write: catalog source is ${source ?? "missing"}, not blob`);
  }
}
