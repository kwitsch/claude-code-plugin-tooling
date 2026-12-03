import { describe, expect, it } from "vitest";
import { checkModSandbox } from "./index.js";

const FILE = "hooks/register.js";
const REGISTER = "export function register() {}\n";

describe("checkModSandbox", () => {
  it("returns no issue for a clean mod", () => {
    expect(checkModSandbox(REGISTER, FILE)).toEqual([]);
  });

  it("appends the line to the file and the rule to the message", () => {
    expect(checkModSandbox(`${REGISTER}export const x = process.env.X;\n`, FILE)).toEqual([
      {
        severity: "error",
        code: "mod-invalid",
        file: "hooks/register.js:2",
        message:
          "global \"process\" is not available in a mod; a mod runs without process, Buffer, fetch and require [globals]",
        rule: "globals",
        line: 2,
      },
    ]);
  });

  it("keeps the file without a line for an issue without one", () => {
    expect(checkModSandbox(REGISTER, "hooks/register.mjs")).toEqual([
      {
        severity: "error",
        code: "mod-invalid",
        file: "hooks/register.mjs",
        message: "file name must end in \".js\" [fileName]",
        rule: "fileName",
      },
    ]);
  });

  it("reports an oversized source without a line", () => {
    expect(checkModSandbox(`export const s = "${"a".repeat(70_000)}";\n${REGISTER}`, FILE)).toEqual([
      {
        severity: "error",
        code: "mod-invalid",
        file: FILE,
        message: "source is longer than 65536 UTF-16 code units and is not parsed; split the mod into modules [syntax]",
        rule: "syntax",
      },
    ]);
  });

  it("does not report a typeof guard", () => {
    expect(checkModSandbox(`${REGISTER}export const has = typeof process !== "undefined";\n`, FILE)).toEqual([]);
  });

  it("leaves the timers rule off", () => {
    expect(checkModSandbox(`${REGISTER}setTimeout(() => {}, 0);\n`, FILE)).toEqual([]);
  });
});
