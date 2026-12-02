import { checkMod } from "@kwitsch/claude-code-plugin-core";
import { readFile } from "node:fs/promises";
import { expect, it } from "vitest";

const fixture = (path: string) => readFile(new URL(`../fixtures/${path}`, import.meta.url), "utf8");

it("accepts the minified mod-and-script fixture mod", async () => {
  const code = await fixture("mod-and-script/expected/hooks/register.js");

  expect(checkMod(code, "hooks/register.js", { rules: { globals: true } })).toEqual({ issues: [] });
});

it("accepts the commented mod-only fixture mod", async () => {
  const code = await fixture("mod-only/expected/hooks/register.js");

  expect(checkMod(code, "hooks/register.js", { rules: { globals: true } })).toEqual({ issues: [] });
});
