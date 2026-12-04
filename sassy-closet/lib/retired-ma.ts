/**
 * Same map as data/retired-ma.json. Spelling helpers live in lib/mint.ts,
 * which already owns normalizeMa.
 * This module does not pad mãs and does not write intake, Blob, or held.json.
 */
import retiredMap from "../../data/retired-ma.json";

export const RETIRED_MA: Readonly<Record<string, string>> = retiredMap as Readonly<
  Record<string, string>
>;
