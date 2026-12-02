/**
 * Fixture-checked blocks for save, mint, and sync.
 * This module does not write intake, Blob, or data/held.json.
 */
import type { KindCode } from "./kinds";
import { isHeldIncompleteMa, NEVER_LIST_MAS } from "./held-incomplete";
import { isRetiredMa, nextMa, normalizeMa } from "./mint";

export type PublishAction = "create" | "update" | "mint" | "sync";

export type PublishIntent = {
  action: PublishAction;
  ma: string;
  sellUsd?: string | null;
  sellCurrency?: string | null;
  reused?: boolean;
  duplicate?: boolean;
};

const NEVER_LIST = new Set(NEVER_LIST_MAS.map((ma) => normalizeMa(ma)));
const S06 = "S06";

export function publishBlock(intent: PublishIntent): string | null {
  knownAction(intent.action);
  // Canonical padding too, so "S006" cannot dodge the S06 / held / never-list blocks.
  const ma = normalizeMa(intent.ma);
  if (intent.duplicate || intent.reused) {
    return intent.reused ? "reused" : "duplicate";
  }
  if (NEVER_LIST.has(ma)) return "never-list";
  if (isHeldIncompleteMa(ma)) return "held";
  // Same-mã edits stay open. Creating, minting, or syncing a retired source does not.
  if (intent.action !== "update" && isRetiredMa(ma)) return "retired";
  if (ma === S06) {
    const currency = (intent.sellCurrency ?? "").trim().toUpperCase();
    if (currency === "CNY") return "s06-lock";
    const sell = wholeDollars(intent.sellUsd);
    if (sell !== null && sell !== 25) return "s06-lock";
  }
  return null;
}

export function wholeDollars(raw: string | null | undefined): number | null {
  if (raw == null) return null;
  const text = raw.trim().replace(/^\$/, "").replace(/,/g, "");
  if (text === "") return null;
  if (!/^\d+(?:\.\d+)?$/.test(text)) return Number.NaN;
  const value = Number(text);
  if (!Number.isFinite(value) || value !== Math.trunc(value)) return Number.NaN;
  return value;
}

export function mintBlock(kind: KindCode, existing: readonly string[]): string | null {
  return publishBlock({ action: "mint", ma: nextMa(kind, [...existing]) });
}

function knownAction(action: PublishAction): void {
  switch (action) {
    case "create":
    case "update":
    case "mint":
    case "sync":
      return;
    default: {
      const neverAction: never = action;
      throw new Error(`unknown publish action ${String(neverAction)}`);
    }
  }
}
