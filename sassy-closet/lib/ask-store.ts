import { createHash, randomUUID, timingSafeEqual } from "node:crypto";
import { localAskAnswer } from "./ask-fallback";
import { intakeCatalog } from "./kinds";
import type { AskRecord } from "./types";

const ASK_TIMEOUT_MS = 45_000;

const globalAsk = globalThis as typeof globalThis & {
  __sassyAsks?: Map<string, AskRecord>;
};

function asks(): Map<string, AskRecord> {
  if (!globalAsk.__sassyAsks) globalAsk.__sassyAsks = new Map();
  return globalAsk.__sassyAsks;
}

export function webhookConfigured(): boolean {
  return Boolean(
    process.env.MINIBOSS_ASK_WEBHOOK_URL?.trim() &&
      process.env.MINIBOSS_ASK_WEBHOOK_KEY?.trim(),
  );
}

export function createAsk(question: string): AskRecord {
  const now = new Date().toISOString();
  const trimmed = question.trim();
  if (!trimmed) {
    throw Object.assign(new Error("Gõ câu hỏi nha."), { status: 400 });
  }
  const record: AskRecord = {
    id: randomUUID(),
    question: trimmed,
    status: "waiting",
    answer: "",
    copies: [],
    source: "relay",
    offline: false,
    created_at: now,
    updated_at: now,
  };
  asks().set(record.id, record);
  return record;
}

export async function getAsk(id: string): Promise<AskRecord | null> {
  const record = asks().get(id);
  if (!record) return null;
  if (record.status === "waiting" && isTimedOut(record)) {
    await applyLocalFallback(record);
  }
  return record;
}

/** The stored record, which may differ from the record a caller is holding. */
function currentAsk(record: AskRecord): AskRecord {
  return asks().get(record.id) ?? record;
}

export async function applyLocalFallback(record: AskRecord): Promise<AskRecord> {
  // A relay reply can land while this runs (POST /api/ask/reply), or can already have
  // landed before the caller gave up on the webhook. Never replace a real answer.
  // Re-read the store instead of trusting the caller's copy: the reply may have
  // replaced or updated it in the meantime.
  const before = currentAsk(record);
  if (before.status === "ready") return before;
  const local = await localAskAnswer(before.question);
  const after = currentAsk(record);
  if (after.status === "ready") return after;
  after.status = "ready";
  after.answer = local.reply;
  after.copies = local.copies;
  after.source = "local";
  after.offline = true;
  after.updated_at = new Date().toISOString();
  asks().set(after.id, after);
  return after;
}

export function replyAsk(id: string, answer: string): AskRecord {
  const record = asks().get(id);
  if (!record) {
    throw Object.assign(new Error("Ask id không có."), { status: 404 });
  }
  const text = answer.trim();
  if (!text) {
    throw Object.assign(new Error("answer trống."), { status: 400 });
  }
  record.status = "ready";
  record.answer = text;
  record.copies = [];
  record.source = "relay";
  record.offline = false;
  record.updated_at = new Date().toISOString();
  asks().set(record.id, record);
  return record;
}

export function publicAsk(record: AskRecord): {
  id: string;
  status: AskRecord["status"];
  question: string;
  answer?: string;
  copies?: AskRecord["copies"];
  source?: AskRecord["source"];
  offline?: boolean;
} {
  const body: ReturnType<typeof publicAsk> = {
    id: record.id,
    status: record.status,
    question: record.question,
  };
  if (record.status === "ready") {
    body.answer = record.answer;
    body.copies = record.copies;
    body.source = record.source;
    body.offline = record.offline;
  }
  return body;
}

/** Only https, or http on exact loopback hosts, and never with embedded credentials. */
function allowedWebhookUrl(raw: string): URL | null {
  let parsed: URL;
  try {
    parsed = new URL(raw);
  } catch {
    return null;
  }
  if (parsed.username || parsed.password) return null;
  if (parsed.protocol === "https:") return parsed;
  if (
    parsed.protocol === "http:" &&
    (parsed.hostname === "localhost" || parsed.hostname === "127.0.0.1")
  ) {
    return parsed;
  }
  return null;
}

export async function notifyWebhook(record: AskRecord, timeoutMs = 8_000): Promise<boolean> {
  const url = process.env.MINIBOSS_ASK_WEBHOOK_URL?.trim();
  const key = process.env.MINIBOSS_ASK_WEBHOOK_KEY?.trim();
  if (!url || !key) return false;
  const parsed = allowedWebhookUrl(url);
  if (!parsed) return false;
  try {
    const response = await fetch(parsed.toString(), {
      method: "POST",
      headers: {
        "content-type": "application/json",
        authorization: `Bearer ${key}`,
        "x-miniboss-ask-key": key,
      },
      body: JSON.stringify({
        id: record.id,
        question: record.question,
        catalog: intakeCatalog(),
      }),
      redirect: "manual",
      signal: AbortSignal.timeout(timeoutMs),
    });
    return response.ok;
  } catch {
    return false;
  }
}

/** A parsed JSON body that can be read as an object. Arrays, null, and scalars are not. */
export function isJsonObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function readReplySecret(request: Request, body: { secret?: unknown }): string {
  const header =
    request.headers.get("x-ask-reply-secret") ||
    request.headers.get("authorization")?.replace(/^Bearer\s+/i, "") ||
    "";
  // A JSON number/boolean/object secret is not a secret; fall back to the header.
  const fromBody = typeof body.secret === "string" ? body.secret : "";
  return (fromBody || header).trim();
}

function replySecretDigest(value: string): Buffer {
  return createHash("sha256").update(value, "utf8").digest();
}

/** Fail closed when the env is unset. Digests are equal length, then timingSafeEqual. */
export function replySecretOk(provided: string): boolean {
  const expected = process.env.ASK_REPLY_SECRET?.trim();
  if (!expected || !provided) return false;
  return timingSafeEqual(replySecretDigest(provided), replySecretDigest(expected));
}

function isTimedOut(record: AskRecord): boolean {
  const started = Date.parse(record.created_at);
  if (!Number.isFinite(started)) return false;
  return Date.now() - started >= ASK_TIMEOUT_MS;
}
