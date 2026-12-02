import { mkdtemp, writeFile } from "node:fs/promises";
import { stripTypeScriptTypes } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { expect, it } from "vitest";
import type { ConverterKinds, ConvertKind } from "./hook-input-converter.js";
import { exactPlaceholder, planConverter, renderConverter } from "./hook-input-converter.js";
import { renderHookInputTypes } from "./hook-input-types.js";
import type { JsonRecord } from "./json-guards.js";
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

const HEADER = "// Generated by claude-code-hook-types from the hooks template. Do not edit.";

const OPTION = { file: "hook-types.ts", converter: true };

const INPUT = {
  background: "${tool_input.run_in_background}",
  command: "${tool_input.command}",
  duration: "${duration_ms}",
  label: "bash-${tool_input.description}",
  nested: { a: "${duration_ms}" },
  pair: "${tool_name}${tool_name}",
  payload: "${tool_input}",
  retries: 5,
  timeout: "${tool_input.timeout}",
};

const typedTemplate = (...inputs: Array<unknown>) => ({ hookTypes: OPTION, ...bash(...inputs) });

type Typed = (server: string, tool: string, input: JsonRecord) => JsonRecord;

async function load(template: unknown): Promise<Typed> {
  const directory = await mkdtemp(join(tmpdir(), "cch-typed-"));
  const file = join(directory, "hook-types.mjs");

  await writeFile(file, stripTypeScriptTypes(renderHookInputTypes(template).source));

  const module: { typedHookInput: Typed } = await import(pathToFileURL(file).href);

  return module.typedHookInput;
}

const convert = await load(typedTemplate(INPUT));

it("emits McpToolHookTypedInputs next to McpToolHookInputs and a kind table", () => {
  const { source, issues } = renderHookInputTypes(typedTemplate(INPUT));

  const untyped =
    `{ "background": string; "command": string; "duration": string; "label": string; "nested": { "a": string }; "pair": string; "payload": string; "retries": 5; "timeout": string }`;

  const typed =
    `{ "background": boolean | undefined; "command": string; "duration": number | undefined; "label": string; "nested": { "a": string }; "pair": string; "payload": unknown; "retries": 5; "timeout": number | undefined }`;

  expect(issues).toEqual([]);

  expect(source).toContain([
    HEADER,
    "export interface McpToolHookInputs {",
    `  "s": {`,
    `    "t": ${untyped};`,
    "  };",
    "}",
    "export interface McpToolHookTypedInputs {",
    `  "s": {`,
    `    "t": ${typed};`,
    "  };",
    "}",
    `type HookInputKind = "number" | "boolean" | "json";`,
  ].join("\n"));

  expect(source).toContain(
    `    "t": { "background": "boolean", "duration": "number", "payload": "json", "timeout": "number" },`,
  );

  expect(source).not.toMatch(/^import /m);
  expect(source).not.toContain("claude-code-plugin-core");
});

it("types a conflicting key as string, drops it from the kind table and warns", () => {
  const { source, issues } = renderHookInputTypes(typedTemplate({ a: "${duration_ms}" }, { a: "${tool_name}" }));

  expect(source).toContain(`    "t": { "a": string };\n  };\n}\ntype HookInputKind`);
  expect(source).toContain("= {};\nfunction convertHookInput(");

  expect(issues).toEqual([{
    severity: "warning",
    code: "hook-input-conflict",
    message: `s:t "a" is typed differently by several hooks; it stays string`,
    path: ["hooks", "PostToolUse", 0, "hooks", 0, "input", "a"],
  }]);
});

it("unions the typed shapes of hooks that call one tool", () => {
  const { source } = renderHookInputTypes(typedTemplate({ a: "${duration_ms}" }, { a: "${duration_ms}", b: 1 }));

  expect(source).toContain(`    "t": { "a": number | undefined } | { "a": number | undefined; "b": 1 };`);
});

it.each([
  ["number", "duration", "29", 29],
  ["number", "duration", "-1.5", -1.5],
  ["number", "duration", "", undefined],
  ["number", "duration", "abc", undefined],
  ["number", "duration", "Infinity", undefined],
  ["number from a non-string", "duration", 29, 29],
  ["number from an absent value", "duration", undefined, undefined],
  ["number of an option field", "timeout", "5000", 5000],
  ["boolean true", "background", "true", true],
  ["boolean false", "background", "false", false],
  ["boolean from an empty string", "background", "", undefined],
  ["boolean from another string", "background", "x", undefined],
  ["json object", "payload", `{"a":1}`, { a: 1 }],
  ["json array", "payload", "[1,2]", [1, 2]],
  ["json from an empty string", "payload", "", undefined],
  ["json from invalid JSON", "payload", "not json", "not json"],
  ["string field", "command", "ls -la", "ls -la"],
  ["string field, empty", "command", "", ""],
  ["mixed template", "label", "bash-x", "bash-x"],
  ["two placeholders", "pair", "12", "12"],
  ["literal", "retries", 5, 5],
  ["literal given as a string", "retries", "7", "7"],
  ["nested value", "nested", { a: "29" }, { a: "29" }],
])("converts %s", (_name, key, value, expected) => {
  expect(convert("s", "t", { [key]: value })[key]).toEqual(expected);
});

it("passes keys of unknown servers, tools and inherited names through unchanged", () => {
  expect(convert("x", "y", { duration: "29" })).toEqual({ duration: "29" });
  expect(convert("s", "u", { duration: "29" })).toEqual({ duration: "29" });
  expect(convert("s", "t", { constructor: "x", toString: "y" })).toEqual({ constructor: "x", toString: "y" });
});

it("converts every key of one call independently", () => {
  expect(convert("s", "t", { duration: "29", background: "false", payload: "[1]", command: "ls", retries: 5 })).toEqual(
    {
      duration: 29,
      background: false,
      payload: [1],
      command: "ls",
      retries: 5,
    },
  );
});
