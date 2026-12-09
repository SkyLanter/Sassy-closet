import { mkdir, rename, rm, writeFile } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import path from "node:path";

const RENAME_RETRY_CODES = new Set(["EPERM", "EBUSY", "EACCES"]);
const RENAME_RETRY_MS = [20, 40, 80, 160];

/** A per-call sibling path, so two overlapping writes never share a temp file. */
export function atomicTempPath(file: string): string {
  return `${file}.${process.pid}-${randomUUID()}.tmp`;
}

/** Windows refuses a rename while a reader or the indexer holds the target
 *  open; it clears in milliseconds, so retry before failing the save. */
async function renameWithRetry(from: string, to: string): Promise<void> {
  for (let attempt = 0; ; attempt += 1) {
    try {
      return await rename(from, to);
    } catch (error) {
      const code = (error as NodeJS.ErrnoException).code ?? "";
      if (attempt >= RENAME_RETRY_MS.length || !RENAME_RETRY_CODES.has(code)) {
        throw error;
      }
      await new Promise((resolve) => setTimeout(resolve, RENAME_RETRY_MS[attempt]));
    }
  }
}

/**
 * Write `data` so a crash or a failed write never leaves `file` half-written:
 * the bytes go to a sibling temp file first and only replace `file` once that
 * write succeeded. A failed temp write or rename removes the temp file and
 * rethrows, leaving the previous `file` byte-for-byte intact.
 */
export async function writeFileAtomic(file: string, data: string, tmp: string = atomicTempPath(file)): Promise<void> {
  await mkdir(path.dirname(file), { recursive: true });
  try {
    await writeFile(tmp, data, "utf8");
    await renameWithRetry(tmp, file);
  } catch (error) {
    await rm(tmp, { force: true }).catch(() => undefined);
    throw error;
  }
}
