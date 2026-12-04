import { assertNever } from "./kinds";
import { normalizeMa } from "./mint";
import { publishBlock } from "./publish-guard";
import type { Submission } from "./types";

export const INTAKE_DATASET_SYNC_TIMEOUT_MS = 8_000;

export type IntakeDatasetSyncEvent = "create" | "update";

export type IntakeDatasetSyncPayload = {
  event: IntakeDatasetSyncEvent;
  ma: string;
  timestamp: string;
  source: "intake";
  sizes?: string[];
  colors?: string[];
  cost?: string;
  sell?: string;
  source_link?: string;
  kind?: Submission["kind"];
  photo_count?: number;
};

/**
 * Immediate dataset-sync path after a successful GF persist.
 * Poll backup already exists on Grok Bot — Mini Boss does not need to be online.
 * Both URL and sender key are required. If either is missing the helper
 * no-ops so Authorization is never sent without a key (auth does not fail open).
 */
export function intakeDatasetSyncWebhookConfigured(): boolean {
  return Boolean(readWebhookUrl() && readWebhookKey());
}

export function buildIntakeDatasetSyncPayload(
  event: IntakeDatasetSyncEvent,
  row: Submission,
): IntakeDatasetSyncPayload {
  switch (event) {
    case "create":
    case "update":
      break;
    default:
      assertNever(event, "unknown intake dataset sync event");
  }

  const payload: IntakeDatasetSyncPayload = {
    event,
    ma: normalizeMa(row.ma),
    timestamp: row.updated_at || new Date().toISOString(),
    source: "intake",
  };

  const sizes = splitTokens(row.size, /[\s,]+/);
  if (sizes.length) payload.sizes = sizes;

  const colors = collectColors(row);
  if (colors.length) payload.colors = colors;

  const cost = pickAmount(row.cost_currency, row.cost_usd, row.cost_cny);
  if (cost) payload.cost = cost;

  if (event === "create") {
    const sell = resolvedSell(row);
    if (sell) payload.sell = sell;
  }

  const sourceLink = row.link.trim();
  if (sourceLink) payload.source_link = sourceLink;

  if (row.kind) payload.kind = row.kind;

  const photoCount = row.photo_paths?.length ?? 0;
  if (photoCount > 0) payload.photo_count = photoCount;

  return payload;
}

/** POST after a successful persist. Never throws. One try, ~8s timeout, no retry. */
export async function notifyIntakeDatasetSyncWebhook(
  event: IntakeDatasetSyncEvent,
  row: Submission,
  previous?: Submission | null,
): Promise<void> {
  try {
    const url = readWebhookUrl();
    const key = readWebhookKey();
    if (!url || !key) return;
    // Boss decision (keep): on an update whose resolved sell changed, skip the
    // immediate dataset-sync POST. The receiver is outside this repo and may treat
    // any update as a signal to re-read the row, so a sell change must not go out
    // on this path. Sell is already omitted from update payloads (see
    // buildIntakeDatasetSyncPayload); the Grok Bot poll backup still catches up later.
    if (previous && event === "update" && resolvedSell(previous) !== resolvedSell(row)) {
      return;
    }
    if (
      publishBlock({
        action: event === "create" ? "create" : "sync",
        ma: normalizeMa(row.ma),
        sellUsd: resolvedSell(row),
        sellCurrency: row.sell_currency,
      })
    ) {
      return;
    }

    const refusal = refusedDatasetSyncUrl(url);
    if (refusal) {
      logFailure(event, row.ma, refusal);
      return;
    }

    const payload = buildIntakeDatasetSyncPayload(event, row);
    const response = await fetch(url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${key}`,
        "X-Automation-Key": key,
      },
      body: JSON.stringify(payload),
      redirect: "manual",
      signal: AbortSignal.timeout(INTAKE_DATASET_SYNC_TIMEOUT_MS),
    });
    if (!response.ok) {
      logFailure(event, row.ma, response.status);
    }
  } catch (error) {
    logFailure(event, row.ma, failureStatus(error));
  }
}

function readWebhookUrl(): string {
  return process.env.INTAKE_DATASET_SYNC_WEBHOOK_URL?.trim() ?? "";
}

/**
 * https, or http only on localhost / 127.0.0.1. Anything else is refused
 * before the body or Authorization header is built.
 */
function refusedDatasetSyncUrl(raw: string): string | null {
  let parsed: URL;
  try {
    parsed = new URL(raw);
  } catch {
    return "INTAKE_DATASET_SYNC_WEBHOOK_URL is not a URL.";
  }
  const local = parsed.hostname === "localhost" || parsed.hostname === "127.0.0.1";
  if (parsed.protocol !== "https:" && !(parsed.protocol === "http:" && local)) {
    return "INTAKE_DATASET_SYNC_WEBHOOK_URL must be https.";
  }
  return null;
}

function readWebhookKey(): string {
  return process.env.INTAKE_DATASET_SYNC_WEBHOOK_KEY?.trim() ?? "";
}

function splitTokens(raw: string, splitter: RegExp): string[] {
  return raw
    .split(splitter)
    .map((part) => part.trim())
    .filter(Boolean);
}

function collectColors(row: Submission): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  const add = (value: string) => {
    const trimmed = value.trim();
    if (!trimmed || seen.has(trimmed)) return;
    seen.add(trimmed);
    out.push(trimmed);
  };
  for (const part of splitTokens(row.color, /,/)) add(part);
  for (const piece of row.pieces ?? []) add(piece.color);
  return out;
}

function resolvedSell(row: Submission): string {
  return pickAmount(row.sell_currency, row.sell_usd, row.sell_cny) || row.price.trim();
}

function pickAmount(currency: string, usd: string, cny: string): string {
  const cur = currency.trim().toUpperCase();
  const usdTrim = usd.trim();
  const cnyTrim = cny.trim();
  if (cur === "CNY" && cnyTrim) return cnyTrim;
  if (cur === "USD" && usdTrim) return usdTrim;
  return usdTrim || cnyTrim;
}

function failureStatus(error: unknown): string {
  const name = error instanceof Error ? error.name : "";
  if (name === "AbortError" || name === "TimeoutError") return "timeout";
  return "network";
}

function logFailure(
  event: IntakeDatasetSyncEvent,
  ma: string,
  status: string | number,
): void {
  console.error("[intake-dataset-sync-webhook]", { event, ma, status });
}
