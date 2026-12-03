import { parseSync } from "oxc-parser";
import { describe, expect, it } from "vitest";
import { isNode } from "./ast.js";
import { collectUses, isBound, WATCHED } from "./scope-walk.js";

const usesOf = (code: string, imported: ReadonlyArray<string> = []) => {
  const program = parseSync("a.js", code).program as unknown;

  if (!isNode(program)) {
    throw new Error("no program");
  }

  return collectUses(program, imported, (name) => WATCHED.has(name));
};

describe("mod-check/scope-walk", () => {
  it("collects free uses of watched names", () => {
    expect(usesOf("fetch(1); setTimeout(f);").map((use) => use.name)).toEqual(["fetch", "setTimeout"]);
  });

  it("reports which uses are bound at their position", () => {
    const free = (code: string, imported: ReadonlyArray<string> = []) =>
      usesOf(code, imported).filter((use) => !isBound(use.scope, use.via, use.node.start)).length;

    expect(free("fetch;")).toBe(1);
    expect(free("const fetch = 1; fetch;")).toBe(0);
    expect(free("function f(process) { return process; }")).toBe(0);
    expect(free("fetch;", ["fetch"])).toBe(0);
  });

  it("resolves globalThis member access", () => {
    expect(usesOf("globalThis.fetch;").map((use) => [use.name, use.via])).toEqual([["fetch", "globalThis"]]);
  });
});
