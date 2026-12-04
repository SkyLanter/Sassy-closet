import { HOLD_ASK_LABEL, MESSAGE_ORDER, SHIP_QUOTE } from "@/lib/dropship-copy";
import type { ProductStatus } from "@/lib/types";

export type ShipDraftFields = {
  name: string;
  address: string;
  city: string;
  note: string;
};

export const EMPTY_SHIP_DRAFT: ShipDraftFields = {
  name: "",
  address: "",
  city: "",
  note: "",
};

export const SHIP_DRAFT_STORAGE_KEY = "sassy-closet-ship-draft-v1";

/** One field is one line. CR/LF and Unicode line separators must not open a new City or Note. */
function oneFieldLine(value: string): string {
  return value.replace(/[\r\n\u0085\u2028\u2029]+/g, " ").trim();
}

export function composeShipDraftMessage(
  ma: string,
  status: ProductStatus,
  fields: ShipDraftFields,
): string {
  const intent = status === "hold" ? HOLD_ASK_LABEL : MESSAGE_ORDER;
  const siteLines = [`Mã ${ma} — ${intent}.`, `${SHIP_QUOTE}.`];
  const siteText = siteLines.join("\n");
  if (/\$\d/.test(siteText) || /ship\s*\$/i.test(siteText)) {
    throw new Error("Ship draft must not invent a ship $");
  }
  const lines = [...siteLines];
  const name = oneFieldLine(fields.name);
  const address = oneFieldLine(fields.address);
  const city = oneFieldLine(fields.city);
  const note = oneFieldLine(fields.note);
  if (name) {
    lines.push(`Name: ${name}`);
  }
  if (address) {
    lines.push(`Address: ${address}`);
  }
  if (city) {
    lines.push(`City: ${city}`);
  }
  if (note) {
    lines.push(`Note: ${note}`);
  }
  return lines.join("\n");
}

export function parseStoredShipDraft(raw: string | null): ShipDraftFields {
  if (!raw) {
    return { ...EMPTY_SHIP_DRAFT };
  }
  try {
    const value = JSON.parse(raw) as Partial<ShipDraftFields>;
    return {
      name: typeof value.name === "string" ? value.name : "",
      address: typeof value.address === "string" ? value.address : "",
      city: typeof value.city === "string" ? value.city : "",
      note: typeof value.note === "string" ? value.note : "",
    };
  } catch {
    return { ...EMPTY_SHIP_DRAFT };
  }
}
