import { parseSync } from "oxc-parser";
import { describe, expect, it } from "vitest";
import { isRelativeSpecifier as exported } from "../index.js";
import { childrenOf, isNode, isRelativeSpecifier, listOf, staticSpecifier } from "./ast.js";

const sourceOf = (code: string) => {
  const statement = parseSync("a.js", code).program.body[0] as unknown;

  if (!isNode(statement)) {
    throw new Error("no statement");
  }

  const source = statement["source"] ?? statement["declaration"];

  if (!isNode(source)) {
    throw new Error("no source");
  }

  return source;
};

describe("mod-check/ast", () => {
  it("re-exports isRelativeSpecifier from the package index", () => {
    expect(exported).toBe(isRelativeSpecifier);

    expect([isRelativeSpecifier("./a"), isRelativeSpecifier("../a"), isRelativeSpecifier("a")]).toEqual([
      true,
      true,
      false,
    ]);
  });

  it("isNode and listOf accept only well-formed input", () => {
    expect([isNode({ type: "X", start: 0 }), isNode({ type: "X" }), isNode(null)]).toEqual([true, false, false]);
    expect([listOf([1]), listOf("x")]).toEqual([[1], []]);
  });

  it("childrenOf lists child nodes by key", () => {
    const program = parseSync("a.js", "f(1);").program as unknown;

    expect(isNode(program) ? childrenOf(program).map(([key]) => key) : []).toEqual(["body"]);
    expect(childrenOf({ type: "Unknown", start: 0 })).toEqual([]);
  });

  it("staticSpecifier reads literals and plain templates only", () => {
    expect(staticSpecifier(sourceOf("import \"x\";"))).toBe("x");
    expect(staticSpecifier(sourceOf("export default 1;"))).toBeUndefined();
    expect(staticSpecifier(sourceOf("export default `y`;"))).toBe("y");
    expect(staticSpecifier(sourceOf("export default `y${1}`;"))).toBeUndefined();
  });
});
