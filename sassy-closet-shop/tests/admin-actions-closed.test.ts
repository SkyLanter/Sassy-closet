import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const CLOSED = { ok: false, error: "Not found." };

const ACTION_NAMES = [
  "addProductAction",
  "bulkHoldAction",
  "exportCatalogAction",
  "fetchIntakeStagedAction",
  "getPipelineAction",
  "importCatalogAction",
  "linkPipelineIntakeAction",
  "removeProductAction",
  "renameProductAction",
  "saveProductAction",
  "saveSettingsAction",
  "setPipelineStageAction",
  "uploadImageAction",
];

test("customerAdminActionClosed returns the closed result", async () => {
  const mod = await import("../lib/customer-admin-closed");
  const customerAdminActionClosed = mod.customerAdminActionClosed;
  assert.equal(typeof customerAdminActionClosed, "function");
  assert.deepEqual(customerAdminActionClosed(), CLOSED);
});

test("every shop admin server action answers Not found before doing anything", async () => {
  const savedEnv = { ...process.env };
  const savedFetch = globalThis.fetch;
  const calls: string[] = [];
  for (const key of Object.keys(process.env)) {
    if (/BLOB|KV_/.test(key)) {
      delete process.env[key];
    }
  }
  process.env.VERCEL = "1";
  process.env.INTAKE_SITE_URL = "https://intake.invalid";
  globalThis.fetch = (async (input: Parameters<typeof fetch>[0]) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
    calls.push(url);
    throw new Error("network disabled in test");
  }) as typeof fetch;
  try {
    const mod = await import("../app/admin/actions");
    const names = Object.entries(mod)
      .filter(([name, value]) => typeof value === "function" && name.endsWith("Action"))
      .map(([name]) => name)
      .sort();
    assert.deepEqual(names, ACTION_NAMES);

    const invocations: Array<[string, () => Promise<unknown>]> = [
      ["saveProductAction", () => mod.saveProductAction({ ma: "B01" } as never)],
      ["addProductAction", () => mod.addProductAction({ letter: "A" } as never)],
      ["renameProductAction", () => mod.renameProductAction({ from: "B01", to: "B02" } as never)],
      ["removeProductAction", () => mod.removeProductAction("B01")],
      ["saveSettingsAction", () => mod.saveSettingsAction({ announcementLines: [], facebookPageUrl: "" })],
      ["exportCatalogAction", () => mod.exportCatalogAction()],
      ["importCatalogAction", () => mod.importCatalogAction("{}", "merge")],
      ["bulkHoldAction", () => mod.bulkHoldAction(["B01"])],
      ["uploadImageAction", () => mod.uploadImageAction("B01", new FormData())],
      ["fetchIntakeStagedAction", () => mod.fetchIntakeStagedAction()],
      ["getPipelineAction", () => mod.getPipelineAction()],
      ["setPipelineStageAction", () => mod.setPipelineStageAction("B01", "priced", true)],
      ["linkPipelineIntakeAction", () => mod.linkPipelineIntakeAction("B01", "B02")],
    ];
    assert.deepEqual(
      invocations.map(([name]) => name).sort(),
      ACTION_NAMES,
    );
    const seen: Record<string, unknown> = {};
    for (const [name, call] of invocations) {
      seen[name] = await call();
    }
    const expected = Object.fromEntries(invocations.map(([name]) => [name, CLOSED]));
    for (const [name] of invocations) {
      assert.deepEqual(seen[name], expected[name], name);
    }
    assert.deepEqual(calls, []);
  } finally {
    for (const key of Object.keys(process.env)) {
      if (!(key in savedEnv)) {
        delete process.env[key];
      }
    }
    for (const [key, value] of Object.entries(savedEnv)) {
      if (typeof value === "string") {
        process.env[key] = value;
      } else {
        delete process.env[key];
      }
    }
    globalThis.fetch = savedFetch;
  }
});

/**
 * Index of the `{` that opens an exported async function body.
 * A return type may contain `{` before that brace, so a scan that stops at
 * the first `{` after `)` would miss export, upload, and intake-staged.
 */
function functionBodyIndex(src: string, exportAt: number): number {
  const parenAt = src.indexOf("(", exportAt);
  let i = parenAt;
  let paren = 0;
  let quote: "'" | "\"" | "`" | null = null;
  for (; i < src.length; i++) {
    const ch = src[i];
    if (quote) {
      if (ch === "\\") {
        i += 1;
        continue;
      }
      if (ch === quote) {
        quote = null;
      }
      continue;
    }
    if (ch === "'" || ch === "\"" || ch === "`") {
      quote = ch;
      continue;
    }
    if (ch === "(") {
      paren += 1;
    } else if (ch === ")") {
      paren -= 1;
      if (paren === 0) {
        i += 1;
        break;
      }
    }
  }

  let angle = 0;
  let brace = 0;
  let parenDepth = 0;
  quote = null;
  for (; i < src.length; i++) {
    const ch = src[i];
    if (quote) {
      if (ch === "\\") {
        i += 1;
        continue;
      }
      if (ch === quote) {
        quote = null;
      }
      continue;
    }
    if (ch === "'" || ch === "\"" || ch === "`") {
      quote = ch;
      continue;
    }
    if (ch === "/" && src[i + 1] === "/") {
      const next = src.indexOf("\n", i);
      if (next < 0) {
        return -1;
      }
      i = next;
      continue;
    }
    if (ch === "<") {
      angle += 1;
      continue;
    }
    if (ch === ">") {
      if (angle > 0) {
        angle -= 1;
      }
      continue;
    }
    if (ch === "(") {
      parenDepth += 1;
      continue;
    }
    if (ch === ")") {
      parenDepth -= 1;
      continue;
    }
    if (ch === "{") {
      if (angle === 0 && parenDepth === 0 && brace === 0) {
        return i;
      }
      brace += 1;
      continue;
    }
    if (ch === "}") {
      brace -= 1;
    }
  }
  return -1;
}

test("actions.ts source guards every exported async action", () => {
  const src = readFileSync(new URL("../app/admin/actions.ts", import.meta.url), "utf8");
  const exported = [...src.matchAll(/export async function /g)];
  const guard = /^\{\s*const closed = customerAdminActionClosed\(\);/;
  const guarded = exported.filter((match) => {
    const at = functionBodyIndex(src, match.index);
    return at >= 0 && guard.test(src.slice(at));
  });
  assert.equal(guarded.length, exported.length);
  assert.equal(exported.length, 13);
});

test("intake staged filter source string is kept", () => {
  const src = readFileSync(new URL("../app/admin/actions.ts", import.meta.url), "utf8");
  assert.match(src, /submission\.status === "staged" && !isOffLiveSell\(submission\.ma\)/);
});
