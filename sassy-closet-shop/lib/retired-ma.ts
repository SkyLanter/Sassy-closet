/**
 * Retired mã map. Spelling helpers live in lib/ma.ts, which already owns
 * canonicalMaSpelling, and are re-exported from lib/ma-url.ts.
 * This module does not pad mãs and does not write Blob or held.json.
 */
import retiredMap from "../../data/retired-ma.json";

export const RETIRED_MA: Readonly<Record<string, string>> = retiredMap as Readonly<
  Record<string, string>
>;
