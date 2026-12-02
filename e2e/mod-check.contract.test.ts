import { checkMod } from "@kwitsch/claude-code-plugin-core";
import type { SpawnSyncReturns } from "node:child_process";
import { spawnSync } from "node:child_process";
import { readFile } from "node:fs/promises";
import { beforeAll, expect, it } from "vitest";

const fixture = (path: string) => readFile(new URL(`../fixtures/${path}`, import.meta.url), "utf8");

it("accepts the minified mod-and-script fixture mod", async () => {
  const code = await fixture("mod-and-script/expected/hooks/register.js");

  expect(checkMod(code, "hooks/register.js", { rules: { globals: true } })).toEqual({ issues: [] });
});

it("accepts the commented mod-only fixture mod", async () => {
  const code = await fixture("mod-only/expected/hooks/register.js");

  expect(checkMod(code, "hooks/register.js", { rules: { globals: true } })).toEqual({ issues: [] });
});

const CORE_URL = import.meta.resolve("@kwitsch/claude-code-plugin-core");

const CHILD_SCRIPT = [
  `import { readFileSync } from "node:fs";`,
  `import { checkMod } from ${JSON.stringify(CORE_URL)};`,
  `const source = readFileSync(0, "utf8");`,
  `process.stdout.write(JSON.stringify(checkMod(source, "hooks/register.js", { rules: { globals: true } })));`,
].join("\n");

const crashRepros = {
  "8000 nested brackets": `export const s = ${"[".repeat(8000)}${"]".repeat(8000)};`,
  "5000 nested calls": `export const s = ${"f(".repeat(5000)}${")".repeat(5000)};`,
};

const children = new Map<string, SpawnSyncReturns<string>>();

beforeAll(() => {
  for (const [name, source] of Object.entries(crashRepros)) {
    children.set(
      name,
      spawnSync(process.execPath, ["--input-type=module", "-e", CHILD_SCRIPT], {
        encoding: "utf8",
        input: source,
        timeout: 60_000,
      }),
    );
  }
});

it.each(Object.keys(crashRepros))("reports a source with %s as a syntax issue without crashing the process", (name) => {
  const child = children.get(name);

  expect({ status: child?.status, signal: child?.signal, stderr: child?.stderr }).toEqual({
    status: 0,
    signal: null,
    stderr: "",
  });

  expect(JSON.parse(child?.stdout ?? "null")).toEqual({
    issues: [{
      severity: "error",
      code: "mod-invalid",
      file: "hooks/register.js",
      message: "source nests brackets deeper than 128 levels and is not parsed; flatten the nesting",
      rule: "syntax",
    }],
  });
});
