import { mkdir, rename, rm, writeFile } from "node:fs/promises";
import path from "node:path";

/**
 * Write `data` so a crash or a failed write never leaves `file` half-written:
 * the bytes go to a sibling `<file>.tmp` first and only replace `file` once
 * that write succeeded. Callers keep writing plain JSON; the swap is a rename.
 */
export async function writeFileAtomic(file: string, data: string): Promise<void> {
  const tmp = `${file}.tmp`;
  await mkdir(path.dirname(file), { recursive: true });
  try {
    await writeFile(tmp, data, "utf8");
    await rename(tmp, file);
  } catch (error) {
    await rm(tmp, { force: true }).catch(() => undefined);
    throw error;
  }
}
