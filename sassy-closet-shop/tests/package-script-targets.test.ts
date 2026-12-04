import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const SHOP_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const FILE_EXT = /\.(?:cjs|mjs|js|jsx|ts|tsx|py)$/;

/** Shop files a package.json script command runs. Flags, binaries, and globs are not files. */
export function filesRunByScript(command: string): string[] {
  const files: string[] = [];
  for (const raw of command.split(/\s+/)) {
    if (!raw || raw === "&&" || raw === "||" || raw === ";" || raw === "|" || raw.startsWith("-")) {
      continue;
    }
    if (/[*?[\]]/.test(raw) || raw.includes("://")) {
      continue;
    }
    const token = raw.replace(/^\.\//, "");
    if (!token.includes("/") && !FILE_EXT.test(token)) {
      continue;
    }
    files.push(token);
  }
  return files;
}

function packageScripts(): Record<string, string> {
  const pkg = JSON.parse(readFileSync(path.join(SHOP_ROOT, "package.json"), "utf8")) as {
    scripts?: Record<string, string>;
  };
  return pkg.scripts ?? {};
}

function missingScriptFiles(scripts: Record<string, string>): string[] {
  const missing: string[] = [];
  for (const [name, command] of Object.entries(scripts)) {
    for (const file of filesRunByScript(command)) {
      if (!existsSync(path.join(SHOP_ROOT, file))) {
        missing.push(`${name} -> ${file}`);
      }
    }
  }
  return missing;
}

test("package.json script parser lists the shop files a command runs", () => {
  assert.deepEqual(
    filesRunByScript("node --require ./scripts/alias.cjs --import tsx --test tests/*.test.ts"),
    ["scripts/alias.cjs"],
  );
  assert.deepEqual(
    filesRunByScript("npx --yes tsx --require ./scripts/alias.cjs scripts/smoke-search.ts"),
    ["scripts/alias.cjs", "scripts/smoke-search.ts"],
  );
  assert.deepEqual(filesRunByScript("node scripts/write-local-product-manifest.mjs && next dev"), [
    "scripts/write-local-product-manifest.mjs",
  ]);
  assert.deepEqual(filesRunByScript("python3 docs/ai-clothing-shop/qa/qa_selltest_origin_gate.py"), [
    "docs/ai-clothing-shop/qa/qa_selltest_origin_gate.py",
  ]);
  assert.deepEqual(filesRunByScript("next start"), []);
});

test("every file a package.json script runs exists in the shop tree", () => {
  const missing = missingScriptFiles(packageScripts());
  assert.deepEqual(missing, [], `missing ${JSON.stringify(missing)}`);
});
