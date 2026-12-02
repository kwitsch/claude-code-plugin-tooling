import { expect, it } from "vitest";
import type { ConverterKinds, ConvertKind } from "./hook-input-converter.js";
import { exactPlaceholder, planConverter, renderConverter } from "./hook-input-converter.js";
import { mcpToolHooks } from "./mcp-tool-hooks.js";

const mcp = (input: unknown) => ({ type: "mcp_tool", server: "s", tool: "t", input });

const bash = (...inputs: Array<unknown>) => ({
  hooks: { PostToolUse: [{ matcher: "Bash", hooks: inputs.map(mcp) }] },
});

const plain = (kinds: ConverterKinds) =>
  Object.fromEntries(
    [...kinds].map(([server, tools]) => [
      server,
      Object.fromEntries([...tools].map(([tool, keys]) => [tool, Object.fromEntries(keys)])),
    ]),
  );

const conflict = (key: string, path: ReadonlyArray<string | number>) => ({
  severity: "warning",
  code: "hook-input-conflict",
  message: `s:t "${key}" is typed differently by several hooks; it stays string`,
  path,
});

it("recognizes a string that is exactly one placeholder", () => {
  expect(exactPlaceholder("${duration_ms}")).toBe("duration_ms");
  expect(exactPlaceholder("${tool_input.timeout}")).toBe("tool_input.timeout");
  expect(exactPlaceholder("x-${a}")).toBeUndefined();
  expect(exactPlaceholder("${a}${b}")).toBeUndefined();
  expect(exactPlaceholder("${a-b}")).toBeUndefined();
  expect(exactPlaceholder("plain")).toBeUndefined();
  expect(exactPlaceholder(5)).toBeUndefined();
});

it("plans only top-level keys that are exactly one placeholder with a non-string kind", () => {
  const plan = planConverter(mcpToolHooks(bash({
    duration: "${duration_ms}",
    timeout: "${tool_input.timeout}",
    background: "${tool_input.run_in_background}",
    payload: "${tool_input}",
    command: "${tool_input.command}",
    label: "bash-${tool_input.description}",
    pair: "${duration_ms}${tool_name}",
    literal: "abc",
    retries: 5,
    flag: true,
    nested: { a: "${duration_ms}" },
  })));

  expect(plain(plan.kinds)).toEqual({
    s: { t: { background: "boolean", duration: "number", payload: "json", timeout: "number" } },
  });

  expect(plan.issues).toEqual([]);
});

it("plans the same kind from several hooks without a warning", () => {
  const plan = planConverter(mcpToolHooks(bash({ a: "${duration_ms}" }, { a: "${duration_ms}", b: 1 })));

  expect(plain(plan.kinds)).toEqual({ s: { t: { a: "number" } } });
  expect(plan.issues).toEqual([]);
});

it("lets a non-string literal in another hook contribute nothing", () => {
  const plan = planConverter(mcpToolHooks(bash({ a: "${duration_ms}" }, { a: 5 })));

  expect(plain(plan.kinds)).toEqual({ s: { t: { a: "number" } } });
  expect(plan.issues).toEqual([]);
});

it("keeps a key a string and warns when hooks type it differently", () => {
  const plan = planConverter(mcpToolHooks(bash({ a: "${duration_ms}" }, { a: "${tool_name}" })));

  expect(plain(plan.kinds)).toEqual({});
  expect(plan.issues).toEqual([conflict("a", ["hooks", "PostToolUse", 0, "hooks", 0, "input", "a"])]);
});

it("treats a literal string and a mixed template as string against a placeholder kind", () => {
  const literal = planConverter(mcpToolHooks(bash({ a: "${duration_ms}" }, { a: "abc" })));

  expect(plain(literal.kinds)).toEqual({});
  expect(literal.issues).toEqual([conflict("a", ["hooks", "PostToolUse", 0, "hooks", 0, "input", "a"])]);

  const mixed = planConverter(mcpToolHooks(bash({ a: "${duration_ms}" }, { a: "x-${duration_ms}" })));

  expect(plain(mixed.kinds)).toEqual({});
  expect(mixed.issues).toHaveLength(1);
});

it("reports the conflict at the first hook that contributes the key", () => {
  const plan = planConverter(mcpToolHooks(bash({ b: 1 }, { a: "${duration_ms}" }, { a: "abc" })));

  expect(plan.issues).toEqual([conflict("a", ["hooks", "PostToolUse", 0, "hooks", 1, "input", "a"])]);
});

it("skips invalid hooks and plans servers and tools separately", () => {
  const template = {
    hooks: {
      PostToolUse: [{
        matcher: "Bash",
        hooks: [
          { type: "mcp_tool", server: "s" },
          { type: "mcp_tool", server: "s", tool: "u", input: { a: "${duration_ms}" } },
          { type: "mcp_tool", server: "r", tool: "t", input: { a: "${tool_name}", b: "${duration_ms}" } },
        ],
      }],
    },
  };

  expect(plain(planConverter(mcpToolHooks(template)).kinds)).toEqual({
    s: { u: { a: "number" } },
    r: { t: { b: "number" } },
  });
});

const DECLARATION =
  "const HOOK_INPUT_KINDS: Readonly<Record<string, Readonly<Record<string, Readonly<Record<string, HookInputKind>>>>>>";

it("renders an empty kind table", () => {
  expect(renderConverter(new Map()).slice(0, 2)).toEqual([
    `type HookInputKind = "number" | "boolean" | "json";`,
    `${DECLARATION} = {};`,
  ]);
});

it("renders the kind table with sorted servers, tools and keys", () => {
  const kinds: ConverterKinds = new Map([
    ["b", new Map([["t", new Map<string, ConvertKind>([["z", "json"], ["a", "number"]])]])],
    ["a", new Map([["u", new Map<string, ConvertKind>([["k", "boolean"]])]])],
  ]);

  expect(renderConverter(kinds).slice(0, 9)).toEqual([
    `type HookInputKind = "number" | "boolean" | "json";`,
    `${DECLARATION} = {`,
    `  "a": {`,
    `    "u": { "k": "boolean" },`,
    "  },",
    `  "b": {`,
    `    "t": { "a": "number", "z": "json" },`,
    "  },",
    "};",
  ]);
});

it("renders a converter without imports and without any", () => {
  const source = renderConverter(new Map()).join("\n");

  expect(source).toContain("function convertHookInput(kind: HookInputKind, value: string): unknown {");
  expect(source).toContain("export function typedHookInput<");
  expect(source).not.toMatch(/\bimport\b|\bany\b/);
});
