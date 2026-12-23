import { describe, expect, it } from "vitest";
import type { ModRule } from "./index.js";
import { bundlesModImport, checkMod, freeNames, MOD_NEVER_BUNDLE } from "./index.js";

const ALLOWED = "a mod may import only relative paths, \"claude-code\" and its subpaths";
const FILE = "hooks/register.js";
const TS_FILE = "hooks/register.ts";
const REGISTER = "export function register() {}\n";
const NO_REGISTER = "no export named register (export function register(on, options) {...})";
const SANDBOX = { globals: true, timers: true } as const;
const TS_RULES = { fileName: false, ...SANDBOX } as const;

const issue = (rule: ModRule, message: string, line?: number, file: string = FILE) => {
  const base = { severity: "error", code: "mod-invalid", file, message, rule };

  return line === undefined ? base : { ...base, line };
};

const globalMessage = (name: string) =>
  `global "${name}" is not available in a mod; a mod runs without process, Buffer, fetch and require`;

const timerMessage = (name: string) =>
  `timer "${name}" is not documented for a mod and may stop working; use $.clock instead`;

const OVERSIZED_MESSAGE = "source is longer than 65536 UTF-16 code units and is not parsed; split the mod into modules";

const oversizedSource = (): string =>
  `export const s = ${Array.from({ length: 100_000 }, () => "\"a\"").join(" + ")};\n${REGISTER}`;

const NESTED_MESSAGE = "source nests brackets deeper than 128 levels and is not parsed; flatten the nesting";

const nested = (prefix: string, open: string, close: string, depth: number): string =>
  `${prefix}${open.repeat(depth)}${close.repeat(depth)};\n${REGISTER}`;

const shapes: Array<[string, string, string, string]> = [
  ["calls", "export const s = ", "f(", ")"],
  ["arrays", "export const s = ", "[", "]"],
  ["arrows", "export const s = ", "()=>{return ", "}"],
  ["functions", "", "function f(){", "}"],
];

describe("checkMod", () => {
  it.each([
    ["a node:* static import", "import { readFileSync } from \"node:fs\";\nexport { readFileSync };\n", "node:fs"],
    ["a bare import", "import { readFileSync } from \"fs\";\nexport { readFileSync };\n", "fs"],
    ["an export from", "export * from \"lodash\";\n", "lodash"],
    ["a literal dynamic import", "export const load = () => import(\"node:fs\");\n", "node:fs"],
  ])("rejects %s", (_name, code, specifier) => {
    expect(checkMod(code + REGISTER, FILE)).toEqual({
      issues: [issue("imports", `import "${specifier}" is not allowed; ${ALLOWED}`, 1)],
    });
  });

  it("rejects a node:* import", () => {
    const code = `export const a = 1;\nimport { readFileSync } from "node:fs";\nexport { readFileSync };\n${REGISTER}`;

    expect(checkMod(code, TS_FILE, { rules: { fileName: false } })).toEqual({
      issues: [issue("imports", `import "node:fs" is not allowed; ${ALLOWED}`, 2, TS_FILE)],
    });
  });

  it("rejects a computed dynamic import", () => {
    expect(checkMod(`export const load = (name) => import(name);\n${REGISTER}`, FILE)).toEqual({
      issues: [issue("computedImport", `dynamic import with a computed specifier; ${ALLOWED}`, 1)],
    });
  });

  it.each([
    ["a relative prefix", "export const load = (n) => import(\"./a/\" + n);\n"],
    ["a prefix and a suffix", "export const load = (n) => import(\"./mods/\" + n + \".js\");\n"],
    ["a bare module prefix", "export const load = (n) => import(\"node:\" + n);\n"],
  ])("rejects a concatenated dynamic import (%s)", (_name, code) => {
    expect(checkMod(code + REGISTER, FILE)).toEqual({
      issues: [issue("computedImport", `dynamic import with a computed specifier; ${ALLOWED}`, 1)],
    });
  });

  it("accepts a literal dynamic import with a relative specifier", () => {
    expect(checkMod(`export const load = () => import("./a/b.js");\n${REGISTER}`, FILE)).toEqual({ issues: [] });
  });

  it("accepts a template literal without expressions", () => {
    expect(checkMod(`export const load = () => import(\`./a/b.js\`);\n${REGISTER}`, FILE)).toEqual({ issues: [] });
  });

  it("rejects a template literal without expressions that names a bare module", () => {
    expect(checkMod(`export const load = () => import(\`node:fs\`);\n${REGISTER}`, FILE)).toEqual({
      issues: [issue("imports", `import "node:fs" is not allowed; ${ALLOWED}`, 1)],
    });
  });

  it("reports a source over the size limit without parsing it", () => {
    expect(checkMod(oversizedSource(), FILE, { rules: SANDBOX })).toEqual({
      issues: [issue("syntax", OVERSIZED_MESSAGE)],
    });
  });

  it("still parses a source exactly at the size limit", () => {
    const statements = Array.from({ length: 2000 }, (_, i) => `export const a${i} = 1;`).join("\n");
    const body = `${statements}\n${REGISTER}`;
    const code = `${body}//${" ".repeat(65_536 - body.length - 2)}`;

    expect(code.length).toBe(65_536);
    expect(checkMod(code, FILE, { rules: SANDBOX })).toEqual({ issues: [] });
  });

  it("reports an oversized source even when the syntax rule is off", () => {
    expect(checkMod(oversizedSource(), FILE, { rules: { ...SANDBOX, syntax: false } })).toEqual({
      issues: [issue("syntax", OVERSIZED_MESSAGE)],
    });
  });

  it.each(shapes)(
    "reports a source nested deeper than the limit (%s) without parsing it",
    (_name, prefix, open, close) => {
      expect(checkMod(nested(prefix, open, close, 129), FILE, { rules: SANDBOX })).toEqual({
        issues: [issue("syntax", NESTED_MESSAGE)],
      });
    },
  );

  it.each(shapes)("still parses a source nested exactly at the limit (%s)", (_name, prefix, open, close) => {
    expect(checkMod(nested(prefix, open, close, 128), FILE, { rules: SANDBOX })).toEqual({ issues: [] });
  });

  it("reports a too deeply nested source even when the syntax rule is off", () => {
    expect(checkMod(nested("export const s = ", "f(", ")", 129), FILE, { rules: { ...SANDBOX, syntax: false } }))
      .toEqual({ issues: [issue("syntax", NESTED_MESSAGE)] });
  });

  it("checks imports of TypeScript source", () => {
    const code = `const n: number = 1;\nexport { n };\nimport { x } from "lodash";\nexport { x };\n${REGISTER}`;

    expect(checkMod(code, TS_FILE, { rules: { fileName: false } })).toEqual({
      issues: [issue("imports", `import "lodash" is not allowed; ${ALLOWED}`, 3, TS_FILE)],
    });
  });

  it("checks computed imports of TypeScript source", () => {
    const code = `\nexport const load = (name: string) => import(\`./\${name}.js\`);\n${REGISTER}`;

    expect(checkMod(code, TS_FILE, { rules: { fileName: false } })).toEqual({
      issues: [issue("computedImport", `dynamic import with a computed specifier; ${ALLOWED}`, 2, TS_FILE)],
    });
  });

  it("ignores type-only imports and exports", () => {
    const code = [
      "import type { X } from \"vitest\";",
      "import { type Y } from \"node:fs\";",
      "export type { Z } from \"vitest\";",
      "export type * from \"node:path\";",
      "export const value: X | Y | undefined = undefined;",
      REGISTER,
    ].join("\n");

    expect(checkMod(code, TS_FILE, { rules: { fileName: false, ...SANDBOX } })).toEqual({ issues: [] });
  });

  it("still rejects an import that mixes a type and a value", () => {
    const code = `import { type A, b } from "vitest";\nexport const c: A = b;\n${REGISTER}`;

    expect(checkMod(code, TS_FILE, { rules: { fileName: false } })).toEqual({
      issues: [issue("imports", `import "vitest" is not allowed; ${ALLOWED}`, 1, TS_FILE)],
    });
  });

  it.each([
    ["process", "export const env = process.env;"],
    ["Buffer", "export const b = Buffer.from(\"x\");"],
    ["fetch", "export const f = () => fetch(\"x\");"],
    ["require", "export const r = require(\"x\");"],
  ])("rejects the global %s when the globals rule is on", (name, use) => {
    expect(checkMod(`export const a = 1;\n${use}\n${REGISTER}`, FILE, { rules: { globals: true } })).toEqual({
      issues: [issue("globals", globalMessage(name), 2)],
    });
  });

  it.each([
    ["setTimeout", "setTimeout(() => {}, 0);"],
    ["setInterval", "export const t = setInterval(() => {}, 10);"],
  ])("rejects the timer %s when the timers rule is on", (name, use) => {
    expect(checkMod(`export const a = 1;\n${use}\n${REGISTER}`, FILE, { rules: { timers: true } })).toEqual({
      issues: [issue("timers", timerMessage(name), 2)],
    });
  });

  it.each(["process", "Buffer", "fetch", "require"])("does not report a typeof guard on %s", (name) => {
    expect(checkMod(`export const has = typeof ${name} !== "undefined";\n${REGISTER}`, FILE, { rules: SANDBOX }))
      .toEqual({ issues: [] });
  });

  it.each(["typeof (process)", "typeof ((process))"])("does not report the parenthesised typeof guard %s", (guard) => {
    expect(checkMod(`export const has = ${guard} !== "undefined";\n${REGISTER}`, FILE, { rules: SANDBOX })).toEqual({
      issues: [],
    });
  });

  it("reports only the real use after a typeof guard, at its line", () => {
    const code = `export const has = typeof process !== "undefined";\nexport const x = process.env.X;\n${REGISTER}`;

    expect(checkMod(code, FILE, { rules: SANDBOX })).toEqual({
      issues: [issue("globals", globalMessage("process"), 2)],
    });
  });

  it("reports a typeof guard before a later binding of the name, at the guard line", () => {
    const guard = `if (typeof fetch === "undefined") {}\n`;
    const bind = `const fetch = () => {};\n`;

    expect(checkMod(`${guard}${bind}${REGISTER}`, FILE, { rules: SANDBOX })).toEqual({
      issues: [issue("globals", globalMessage("fetch"), 1)],
    });
    expect(checkMod(`export function register() {\n${guard}${bind}}\n`, FILE, { rules: SANDBOX })).toEqual({
      issues: [issue("globals", globalMessage("fetch"), 2)],
    });
  });

  it("does not report a typeof guard after its binding or in a function before a later module binding", () => {
    expect(checkMod(`const fetch = () => {};\nif (typeof fetch === "undefined") {}\n${REGISTER}`, FILE, {
      rules: SANDBOX,
    })).toEqual({ issues: [] });
    expect(checkMod(`function f() { return typeof fetch; }\nconst fetch = () => {};\nf();\n${REGISTER}`, FILE, {
      rules: SANDBOX,
    })).toEqual({ issues: [] });
  });

  it("still reports the issue's reproduction line", () => {
    const code =
      `export const dev = typeof process !== "undefined" && process.env.NODE_ENV === "development";\n${REGISTER}`;

    expect(checkMod(code, FILE, { rules: SANDBOX })).toEqual({
      issues: [issue("globals", globalMessage("process"), 1)],
    });
  });

  it.each(
    [
      ["typeof process.env", "globals", globalMessage("process")],
      ["typeof globalThis.process", "globals", globalMessage("process")],
      ["!process", "globals", globalMessage("process")],
      ["typeof require(\"x\")", "globals", globalMessage("require")],
      ["typeof setTimeout", "timers", timerMessage("setTimeout")],
    ] as const,
  )("still reports %s", (expression, rule, message) => {
    expect(checkMod(`export const v = ${expression};\n${REGISTER}`, FILE, { rules: SANDBOX })).toEqual({
      issues: [issue(rule, message, 1)],
    });
  });

  it("still reports a TypeScript-wrapped typeof operand", () => {
    expect(checkMod(`export const v = typeof (process as unknown);\n${REGISTER}`, TS_FILE, { rules: TS_RULES }))
      .toEqual({ issues: [issue("globals", globalMessage("process"), 1, TS_FILE)] });
  });

  it("leaves the globals and timers rules off by default", () => {
    expect(checkMod(`export const env = process.env;\nsetTimeout(() => {}, 0);\n${REGISTER}`, FILE)).toEqual({
      issues: [],
    });
  });

  it("does not flag declared names, property names, keys, methods and labels", () => {
    const code = [
      "const process = 1;",
      "export const p = process;",
      "export const call = (fetch) => fetch;",
      "export const get = (obj) => obj.fetch;",
      "export const o = { Buffer: 1 };",
      "export class K { require() {} }",
      "setTimeout: for (;;) { break setTimeout; }",
      "import { setInterval } from \"./f.js\";",
      "export const s = setInterval;",
      REGISTER,
    ].join("\n");

    expect(checkMod(code, FILE, { rules: SANDBOX })).toEqual({ issues: [] });
  });

  it("does not flag names in TypeScript types", () => {
    const code = `let b: Buffer | undefined;\ntype T = typeof process;\nexport { b };\nexport type { T };\n${REGISTER}`;

    expect(checkMod(code, TS_FILE, { rules: { fileName: false, ...SANDBOX } })).toEqual({ issues: [] });
  });

  it.each([
    ["a shorthand property", "export const o = { fetch };\n", FILE, "fetch"],
    ["a use next to a type annotation", "export const f = (b: Buffer) => Buffer.from(b);\n", TS_FILE, "Buffer"],
    ["a default parameter value", "export const g = (x = process) => x;\n", FILE, "process"],
  ])("flags %s", (_name, code, file, name) => {
    expect(checkMod(code + REGISTER, file, { rules: { fileName: false, ...SANDBOX } })).toEqual({
      issues: [issue("globals", globalMessage(name), 1, file)],
    });
  });

  it.each([
    ["a re-export with a source", "export { fetch } from \"./http.js\";\n", FILE],
    ["a type re-export from a node module", "export type { Buffer } from \"node:buffer\";\n", TS_FILE],
  ])("does not flag %s", (_name, code, file) => {
    expect(checkMod(code + REGISTER, file, { rules: { fileName: false, ...SANDBOX } })).toEqual({ issues: [] });
  });

  it("still flags a local export of a watched global", () => {
    expect(checkMod(`export { process };\n${REGISTER}`, FILE, { rules: SANDBOX })).toEqual({
      issues: [issue("globals", globalMessage("process"), 1)],
    });
  });

  it("does not flag an export clause naming a later local declaration", () => {
    const code = `export { fetch };\nconst fetch = () => 1;\n${REGISTER}`;

    expect(checkMod(code, FILE, { rules: SANDBOX })).toEqual({ issues: [] });
  });

  it("does not flag a use before a later declaration of the same name", () => {
    const code = `export const early = () => process;\nconst process = 1;\n${REGISTER}`;

    expect(checkMod(code, FILE, { rules: SANDBOX })).toEqual({ issues: [] });
  });

  it.each([
    [
      "a declare const",
      "declare const process: { env: Record<string, string> };\nexport const a = process.env.X;\n",
      "process",
    ],
    ["a declare function", "declare function fetch(): void;\nexport const a = () => fetch();\n", "fetch"],
    [
      "a type-only import",
      "import type { Buffer } from \"./types.js\";\nexport const a = Buffer.from(\"x\");\n",
      "Buffer",
    ],
    ["a computed key in a pattern", "const { [process.platform]: v } = {};\nexport { v };\n", "process"],
    ["a parameter decorator", "export class A { constructor(@Inject(fetch) x) {} }\n", "fetch"],
  ])("still flags a watched global behind %s", (_name, code, name) => {
    const result = checkMod(code + REGISTER, TS_FILE, { rules: { fileName: false, ...SANDBOX } });

    expect(result.issues.map((found) => found.message)).toContain(globalMessage(name));
  });

  it.each([
    ["const { fetch } = deps;", "fetch"],
    ["const { a: fetch } = deps;", "fetch"],
    ["const process = {};", "process"],
  ])("accepts a real binding: %s", (declaration, name) => {
    const code = `declare const deps: any;\n${declaration}\nexport const a = ${name};\n${REGISTER}`;

    expect(checkMod(code, TS_FILE, { rules: { fileName: false, ...SANDBOX } })).toEqual({ issues: [] });
  });

  it("does not let a binding in one function hide a global use in another", () => {
    const code =
      `const a = () => {\n  const fetch = 1;\n  return fetch;\n};\nexport const b = () => fetch("x");\n${REGISTER}`;

    expect(checkMod(code, FILE, { rules: SANDBOX })).toEqual({
      issues: [issue("globals", globalMessage("fetch"), 5)],
    });
  });

  it.each([
    ["a block binding", "{ const fetch = 1; }\nexport const a = fetch(\"x\");\n", "fetch", 2],
    ["a catch parameter", "try {} catch (process) {}\nexport const a = process.env;\n", "process", 2],
    ["a for loop binding", "for (const Buffer of []) {}\nexport const a = Buffer.from(\"x\");\n", "Buffer", 2],
    ["a class expression name", "export const K = class fetch {};\nexport const a = fetch;\n", "fetch", 2],
    ["a let in a nested block", "export function f() {\n  { let process = 1; }\n  return process;\n}\n", "process", 3],
  ])("does not let %s hide a use outside its scope", (_name, code, name, line) => {
    expect(checkMod(code + REGISTER, FILE, { rules: SANDBOX })).toEqual({
      issues: [issue("globals", globalMessage(name), line)],
    });
  });

  it.each([
    ["a var in a nested block", "export function f() {\n  { var process = 1; }\n  return process;\n}\n"],
    ["a var in a for loop", "export function f() {\n  for (var Buffer = 1;;) { break; }\n  return Buffer;\n}\n"],
    ["a function declaration used before it", "export const a = fetch;\nfunction fetch() {}\n"],
    ["a parameter used in a nested arrow", "export const f = (require) => () => require(\"x\");\n"],
    ["a function expression name inside its body", "export const f = function fetch() { return fetch; };\n"],
    [
      "a body var next to a plain parameter default",
      "export function f(a = 1) {\n  var process;\n  return process;\n}\n",
    ],
    [
      "a function declared in a case, used in a case",
      "switch (1) {\n  case 1:\n    function fetch() {}\n    fetch();\n}\n",
    ],
    [
      "a parameter used as the discriminant",
      "export function f(fetch) {\n  switch (fetch) {\n    case 1:\n      return 1;\n  }\n}\n",
    ],
  ])("resolves %s as a binding", (_name, code) => {
    expect(checkMod(code + REGISTER, FILE, { rules: SANDBOX })).toEqual({ issues: [] });
  });

  it.each([
    ["export const a = process;\nconst process = 1;\n", 1],
    ["export function f() {\n  process;\n  const process = 1;\n}\n", 2],
  ])("treats a use before a declaration in the same block as a global use", (code, line) => {
    expect(checkMod(code + REGISTER, FILE, { rules: SANDBOX })).toEqual({
      issues: [issue("globals", globalMessage("process"), line)],
    });
  });

  it("scopes a function expression name to its own body", () => {
    const code = `export const f = function fetch() { return fetch; };\nexport const g = fetch;\n${REGISTER}`;

    expect(checkMod(code, FILE, { rules: SANDBOX })).toEqual({
      issues: [issue("globals", globalMessage("fetch"), 2)],
    });
  });

  it("still reports a default parameter value that a body binding would shadow", () => {
    const code = `export const f = (x = fetch) => {\n  const fetch = 1;\n  return x + fetch;\n};\n${REGISTER}`;

    expect(checkMod(code, FILE, { rules: SANDBOX })).toEqual({
      issues: [issue("globals", globalMessage("fetch"), 1)],
    });
  });

  it.each([
    ["a plain use", "export function f(a = process) {\n  var process;\n  return a;\n}\n"],
    ["a use in a closure", "export function f(a = () => process) {\n  var process;\n  return a;\n}\n"],
  ])("reports a default parameter value that a body var would hide (%s)", (_label, code) => {
    expect(checkMod(code + REGISTER, FILE, { rules: SANDBOX })).toEqual({
      issues: [issue("globals", globalMessage("process"), 1)],
    });
  });

  it.each([
    ["a call at top level", "switch (fetch()) {\n  default:\n    function fetch() {}\n}\n", 2],
    ["a plain use at top level", "switch (fetch) {\n  case 1:\n    function fetch() {}\n}\n", 2],
    [
      "a use inside a function",
      "export function f() {\n  switch (fetch) {\n    case 1:\n      function fetch() {}\n  }\n}\n",
      3,
    ],
  ])("reports a switch discriminant that a case declaration would hide (%s)", (_label, code, line) => {
    expect(checkMod(`export const x = 1;\n${code}${REGISTER}`, FILE, { rules: SANDBOX })).toEqual({
      issues: [issue("globals", globalMessage("fetch"), line)],
    });
  });

  it.each([
    ["fetch", "export const a = globalThis.fetch(\"x\");\n", FILE, "fetch"],
    ["a computed process", "export const a = globalThis[\"process\"];\n", FILE, "process"],
    ["an optional-chain Buffer", "export const a = globalThis?.Buffer;\n", FILE, "Buffer"],
    ["require", "export const a = globalThis.require(\"x\");\n", FILE, "require"],
    ["fetch through as", "export const a = (globalThis as object).fetch;\n", TS_FILE, "fetch"],
    ["fetch through a non-null assertion", "export const a = globalThis!.fetch;\n", TS_FILE, "fetch"],
    ["a template-literal key", "export const a = globalThis[`process`].env;\n", FILE, "process"],
    ["a sequence expression", "export const a = (0, globalThis).fetch(1);\n", FILE, "fetch"],
  ])("flags globalThis.%s", (_name, use, file, name) => {
    expect(checkMod(`export const x = 1;\n${use}${REGISTER}`, file, { rules: TS_RULES })).toEqual({
      issues: [issue("globals", globalMessage(name), 2, file)],
    });
  });

  it("flags globalThis.setTimeout with the timers rule", () => {
    const code = `export const x = 1;\nglobalThis.setTimeout(() => {}, 0);\n${REGISTER}`;

    expect(checkMod(code, FILE, { rules: { timers: true } })).toEqual({
      issues: [issue("timers", timerMessage("setTimeout"), 2)],
    });
  });

  it.each([
    ["globalThis.name", "export const a = globalThis.name;\n"],
    ["a computed other name", "export const a = globalThis[\"other\"];\n"],
    ["a shadowing const", "const globalThis = {};\nexport const a = globalThis.fetch;\n"],
    ["a shadowing parameter", "export const f = (globalThis) => globalThis.fetch;\n"],
    ["a template key with an expression", "export const a = (k) => globalThis[`${k}`];\n"],
    ["a template key naming another name", "export const a = globalThis[`other`];\n"],
    ["a sequence ending in another value", "export const a = (globalThis, {}).fetch;\n"],
  ])("does not flag %s", (_name, code) => {
    expect(checkMod(code + REGISTER, FILE, { rules: SANDBOX })).toEqual({ issues: [] });
  });

  it.each([
    ["a shorthand key", "const { fetch } = globalThis;", "fetch"],
    ["a renamed key", "const { process: p } = globalThis;", "process"],
    ["a template key", "const { [`Buffer`]: B } = globalThis;", "Buffer"],
    ["a quoted key", "const { \"require\": r } = globalThis;", "require"],
    ["an assignment", "let f; ({ fetch: f } = globalThis);", "fetch"],
    ["a parameter default", "export const f = ({ fetch: g } = globalThis) => g;", "fetch"],
  ])("flags destructuring from globalThis (%s)", (_label, code, name) => {
    expect(checkMod(`export const x = 1;\n${code}\n${REGISTER}`, TS_FILE, { rules: TS_RULES })).toEqual({
      issues: [issue("globals", globalMessage(name), 2, TS_FILE)],
    });
  });

  it("reports a destructured global exactly once, on its line", () => {
    const code = `const { fetch } = globalThis;\nfetch('x');\n${REGISTER}`;

    expect(checkMod(code, FILE, { rules: SANDBOX })).toEqual({
      issues: [issue("globals", globalMessage("fetch"), 1)],
    });
  });

  it.each([
    ["a name that is not watched", "const { name } = globalThis;\n"],
    ["a source that is not globalThis", "declare const deps: object;\nconst { fetch } = deps;\n"],
    ["a shadowed globalThis", "const globalThis = {};\nconst { fetch } = globalThis;\n"],
    [
      "a rest pattern read for a name that is not watched",
      "const { ...rest } = globalThis;\nexport const a = rest.name;\n",
    ],
  ])("does not flag destructuring of %s", (_label, code) => {
    expect(checkMod(code + REGISTER, TS_FILE, { rules: TS_RULES })).toEqual({ issues: [] });
  });

  it.each([
    [
      "a destructured parameter named globalThis",
      "export function register(globalThis) {\n  const { fetch } = globalThis;\n  return fetch;\n}\n",
    ],
    [
      "a namespace that hides the head of an import =",
      "namespace process { export const env = 1 }\nimport p = process.env;\n" + REGISTER,
    ],
    ["a body var that redeclares a parameter", "export function register(fetch) {\n  var fetch;\n  return fetch;\n}\n"],
    [
      "a hoisted body var used before its declaration",
      "export function register() {\n  return fetch;\n  var fetch;\n}\n",
    ],
  ])("reports nothing for %s", (_label, code) => {
    expect(checkMod(code, TS_FILE, { rules: TS_RULES })).toEqual({ issues: [] });
  });

  it("reports globalThis.process and process once, at the first line", () => {
    const code = `export const a = 1;\nexport const b = globalThis.process;\nexport const c = process;\n${REGISTER}`;

    expect(checkMod(code, FILE, { rules: SANDBOX })).toEqual({
      issues: [issue("globals", globalMessage("process"), 2)],
    });
  });

  it.each([
    [
      "an exported alias read inside an arrow",
      "export const g = globalThis; export const a = (() => g.fetch)(); export function register() {}",
      1,
    ],
    [
      "a rest pattern taken from globalThis",
      "const { ...rest } = globalThis; export const a = rest.fetch; export function register() {}",
      1,
    ],
    [
      "an alias declared after the function that reads it",
      "export const a = () => g.fetch;\nconst g = globalThis;\n" + REGISTER,
      1,
    ],
    [
      "destructuring from an alias",
      "const g = globalThis;\nconst { fetch } = g;\n" + REGISTER,
      2,
    ],
    [
      "an alias while a parameter shadows globalThis at the use",
      "const g = globalThis;\nexport function register(globalThis) { return g.fetch; }\n",
      2,
    ],
    [
      "an alias read before globalThis itself",
      "const g = globalThis;\nexport const a = g.fetch;\nexport const b = globalThis.fetch;\n" + REGISTER,
      2,
    ],
  ])("reports fetch reached through %s", (_label, code, line) => {
    expect(checkMod(code, FILE, { rules: SANDBOX })).toEqual({
      issues: [issue("globals", globalMessage("fetch"), line)],
    });
  });

  it("reports fetch reached through a wrapped alias with a computed key", () => {
    const code = `const g = globalThis;\nexport const a = (g as object)["fetch"];\n${REGISTER}`;

    expect(checkMod(code, TS_FILE, { rules: TS_RULES })).toEqual({
      issues: [issue("globals", globalMessage("fetch"), 2, TS_FILE)],
    });
  });

  it("reports setTimeout reached through an alias with the timers rule", () => {
    const code = `const g = globalThis;\ng.setTimeout(() => {}, 0);\n${REGISTER}`;

    expect(checkMod(code, FILE, { rules: { timers: true } })).toEqual({
      issues: [issue("timers", timerMessage("setTimeout"), 2)],
    });
  });

  it.each([
    [
      "a let alias that is never written",
      "let g = globalThis;\nexport const a = g.fetch;\n" + REGISTER,
      2,
    ],
    [
      "an alias with a member write",
      "const g = globalThis;\ng.x = 1;\nexport const a = g.fetch;\n" + REGISTER,
      3,
    ],
    [
      "an alias whose shadowing inner binding is written",
      "let g = globalThis;\n{ let g = {}; g = {}; }\nexport const a = g.fetch;\n" + REGISTER,
      3,
    ],
  ])("still reports fetch through %s", (_label, code, line) => {
    expect(checkMod(code, FILE, { rules: SANDBOX })).toEqual({
      issues: [issue("globals", globalMessage("fetch"), line)],
    });
  });

  it.each([
    [
      "an alias declared inside a function whose parameter shadows globalThis",
      "export function register(globalThis) { const g = globalThis; return g.fetch; }\n",
    ],
    [
      "a var declared twice, the alias last",
      "var g = {};\nexport const a = g.fetch;\nvar g = globalThis;\n" + REGISTER,
    ],
    [
      "a var declared twice, the alias first",
      "var g = globalThis;\nvar g = {};\nexport const a = g.fetch;\n" + REGISTER,
    ],
    [
      "a parameter redeclared as a body var alias",
      "export function register(g) { var g = globalThis; return g.fetch; }\n",
    ],
    [
      "a parameter that hides the alias",
      "const g = globalThis;\nexport function f(g) { return g.fetch; }\n" + REGISTER,
    ],
    [
      "an alias of a shadowed globalThis",
      "const globalThis = {};\nconst g = globalThis;\nexport const a = g.fetch;\n" + REGISTER,
    ],
    [
      "an alias reassigned later",
      "let g = globalThis;\ng = { fetch() {} };\nexport const a = g.fetch;\n" + REGISTER,
    ],
    [
      "an alias written by a destructuring assignment",
      "let g = globalThis;\n({ g } = { g: {} });\nexport const a = g.fetch;\n" + REGISTER,
    ],
    [
      "an alias written by a for-in head",
      "var g = globalThis;\nfor (g in {}) {}\nexport const a = g.fetch;\n" + REGISTER,
    ],
    [
      "an alias written by an update expression",
      "var g = globalThis;\ng++;\nexport const a = g.fetch;\n" + REGISTER,
    ],
    [
      "an alias of an alias",
      "const g = globalThis;\nconst h = g;\nexport const a = h.fetch;\n" + REGISTER,
    ],
    [
      "an alias read for a name that is not watched",
      "const g = globalThis;\nexport const a = g.name;\n" + REGISTER,
    ],
    [
      "an ordinary object",
      "export const a = (o) => o.fetch;\n" + REGISTER,
    ],
  ])("does not track %s", (_label, code) => {
    expect(checkMod(code, FILE, { rules: SANDBOX })).toEqual({ issues: [] });
  });

  it.each([
    [
      "a declaration",
      "for (const { fetch } of [globalThis]) { fetch(\"x\"); } export function register() {}",
      1,
    ],
    [
      "an assignment",
      "let f; for ({ fetch: f } of [globalThis]) {} export function register() {}",
      1,
    ],
    [
      "an alias",
      "const g = globalThis;\nfor (const { fetch } of [g]) {}\n" + REGISTER,
      2,
    ],
    [
      "parentheses",
      "for (const { fetch } of ([globalThis])) {}\n" + REGISTER,
      1,
    ],
    [
      "parentheses, assignment head",
      "let f; for ({ fetch: f } of ([globalThis])) {}\n" + REGISTER,
      1,
    ],
    [
      "an alias in parentheses",
      "const g = globalThis;\nfor (const { fetch } of ([g])) {}\n" + REGISTER,
      2,
    ],
    [
      "a comma expression",
      "for (const { fetch } of (0, [globalThis])) {}\n" + REGISTER,
      1,
    ],
  ])("reports fetch destructured in a for-of head (%s)", (_label, code, line) => {
    expect(checkMod(code, FILE, { rules: SANDBOX })).toEqual({
      issues: [issue("globals", globalMessage("fetch"), line)],
    });
  });

  it.each([
    ["as const", "for (const { fetch } of [globalThis] as const) {}\n"],
    ["satisfies", "for (const { fetch } of [globalThis] satisfies unknown[]) {}\n"],
    ["a non-null assertion", "for (const { fetch } of [globalThis]!) {}\n"],
    ["a type assertion", "for (const { fetch } of <unknown[]>[globalThis]) {}\n"],
    ["nested wrappers", "for (const { fetch } of (([globalThis] as const))) {}\n"],
  ])("reports fetch destructured in a for-of head over a TypeScript wrapper (%s)", (_label, code) => {
    expect(checkMod(code + REGISTER, TS_FILE, { rules: TS_RULES })).toEqual({
      issues: [issue("globals", globalMessage("fetch"), 1, TS_FILE)],
    });
  });

  it("reports setInterval destructured in a for-of head with the timers rule", () => {
    const code = `for (const { setInterval } of [globalThis]) {}\n${REGISTER}`;

    expect(checkMod(code, FILE, { rules: { timers: true } })).toEqual({
      issues: [issue("timers", timerMessage("setInterval"), 1)],
    });
  });

  it("reports setTimeout destructured in a for-of head over a wrapped array literal", () => {
    const code = `for (const { setTimeout } of ([globalThis])) {}\n${REGISTER}`;

    expect(checkMod(code, FILE, { rules: { timers: true } })).toEqual({
      issues: [issue("timers", timerMessage("setTimeout"), 1)],
    });
  });

  it.each([
    ["a name that is not watched", "for (const { name } of [globalThis]) {}\n" + REGISTER],
    ["an array without globalThis", "for (const { fetch } of [{}]) { fetch; }\n" + REGISTER],
    ["a loop variable", "for (const g of [globalThis]) { g.fetch; }\n" + REGISTER],
    ["a wrapped array of ordinary objects", "for (const { fetch } of ([{ fetch() {} }])) fetch()\n" + REGISTER],
    ["a conditional", "for (const { fetch } of (true ? [globalThis] : [])) {}\n" + REGISTER],
    ["a spread", "for (const { fetch } of ([...[globalThis]])) {}\n" + REGISTER],
  ])("reports nothing for a for-of head over %s", (_label, code) => {
    expect(checkMod(code, FILE, { rules: SANDBOX })).toEqual({ issues: [] });
  });

  it("reports nothing for a for-in head over a wrapped array literal", () => {
    const code = `for (const { fetch } in ([globalThis])) {}\n${REGISTER}`;

    expect(checkMod(code, FILE, { rules: SANDBOX })).toEqual({ issues: [] });
  });

  it("flags import x = require() as a use of the global require", () => {
    const code = `export const a = 1;\nimport x = require("y");\n${REGISTER}`;

    expect(checkMod(code, TS_FILE, { rules: TS_RULES })).toEqual({
      issues: [issue("globals", globalMessage("require"), 2, TS_FILE)],
    });
  });

  it("does not flag a type-only import = require", () => {
    expect(checkMod(`import type x = require("y");\n${REGISTER}`, TS_FILE, { rules: TS_RULES })).toEqual({
      issues: [],
    });
  });

  it.each([
    ["a watched head", "import p = process.env;"],
    ["globalThis and a watched name", "import p = globalThis.process;"],
    ["globalThis, a watched name and a member", "import p = globalThis.process.env;"],
  ])("flags import = of a watched global (%s)", (_label, code) => {
    expect(checkMod(`export const x = 1;\n${code}\n${REGISTER}`, TS_FILE, { rules: TS_RULES })).toEqual({
      issues: [issue("globals", globalMessage("process"), 2, TS_FILE)],
    });
  });

  it.each([
    ["an unwatched member of globalThis", "import p = globalThis.name;\n"],
    ["a member named like a watched global", "declare namespace a { const process: number }\nimport p = a.process;\n"],
  ])("does not flag import = of %s", (_label, code) => {
    expect(checkMod(code + REGISTER, TS_FILE, { rules: TS_RULES })).toEqual({ issues: [] });
  });

  it("flags a watched global in a namespace body", () => {
    const code = `namespace N {\n  export const x = process.env;\n}\n${REGISTER}`;

    expect(checkMod(code, TS_FILE, { rules: TS_RULES })).toEqual({
      issues: [issue("globals", globalMessage("process"), 2, TS_FILE)],
    });
  });

  it("does not let a namespace binding leak out", () => {
    const code = `namespace N {\n  const fetch = 1;\n}\nexport const a = fetch("x");\n${REGISTER}`;

    expect(checkMod(code, TS_FILE, { rules: TS_RULES })).toEqual({
      issues: [issue("globals", globalMessage("fetch"), 4, TS_FILE)],
    });
  });

  it("does not see an export of an earlier merged namespace block (documented limit)", () => {
    const code = "namespace N {\n  export const process = 1;\n}\nnamespace N {\n  process.toFixed();\n}\n";

    expect(checkMod(code + REGISTER, TS_FILE, { rules: TS_RULES })).toEqual({
      issues: [issue("globals", globalMessage("process"), 5, TS_FILE)],
    });
  });

  it.each([
    ["a binding inside the namespace body", "namespace N {\n  const fetch = 1;\n  export const x = fetch;\n}\n"],
    ["a declare namespace", "declare namespace N {\n  class C extends Buffer {}\n}\n"],
    ["a declare enum", "declare enum E {\n  A = fetch.length,\n}\n"],
    ["an enum member named like a watched global", "enum E {\n  fetch = 1,\n  process,\n}\n"],
    ["an enum member reference inside the enum", "enum E {\n  fetch = 1,\n  B = fetch,\n}\n"],
  ])("accepts %s", (_name, code) => {
    expect(checkMod(code + REGISTER, TS_FILE, { rules: TS_RULES })).toEqual({ issues: [] });
  });

  it.each([
    ["a type-only namespace", "namespace process { export type T = 1 }\nprocess.env;\n", 1],
    ["a qualified namespace id", "namespace A.process { export const x = 1 }\nprocess.env;\n", 1],
    ["a value namespace", "namespace fetch { export const x = 1 }\nfetch.x;\n", 0],
    ["a later const in an instance field", "class A { p = fetch; }\nconst fetch = 1;\n", 0],
    ["a later const in a static field", "class A { static p = fetch; }\nconst fetch = 1;\n", 1],
  ])("resolves %s", (_name, code, count) => {
    const found = checkMod(code + REGISTER, TS_FILE, { rules: TS_RULES }).issues.filter((i) => i.rule === "globals");

    expect(found).toHaveLength(count);
  });

  it("flags a watched global in an enum member initializer", () => {
    const code = `enum E {\n  A = fetch.length,\n}\n${REGISTER}`;

    expect(checkMod(code, TS_FILE, { rules: TS_RULES })).toEqual({
      issues: [issue("globals", globalMessage("fetch"), 2, TS_FILE)],
    });
  });

  it.each([
    ["const a = 1;\nexport = process.env;\n", 2],
    ["const p = { env: 1 };\nexport = process;\n", 2],
  ])("flags a watched global in an export = expression", (code, line) => {
    const found = checkMod(code, TS_FILE, { rules: TS_RULES }).issues.find((candidate) => candidate.rule === "globals");

    expect(found).toEqual(issue("globals", globalMessage("process"), line, TS_FILE));
  });

  it("switches rules off", () => {
    expect(checkMod("export const a = 1;\n", TS_FILE, { rules: { fileName: false, register: false } })).toEqual({
      issues: [],
    });
  });

  it("reports the line of the violation", () => {
    const code = `export const a = 1;\nexport const b = 2;\nimport "fs";\n${REGISTER}`;

    expect(checkMod(code, FILE)).toEqual({
      issues: [issue("imports", `import "fs" is not allowed; ${ALLOWED}`, 3)],
    });
  });

  it("rejects a shebang", () => {
    expect(checkMod("#!/usr/bin/env node\nexport function register() {}\n", FILE)).toEqual({
      issues: [issue("shebang", "a mod must not start with a shebang", 1)],
    });
  });

  it("rejects a file name that does not end in .js", () => {
    expect(checkMod("export function register() {}\n", "hooks/register.mjs")).toEqual({
      issues: [issue("fileName", "file name must end in \".js\"", undefined, "hooks/register.mjs")],
    });
  });

  it("reports a lexer error as an issue", () => {
    const { issues } = checkMod("import \"./a.js", FILE);

    expect(issues).toHaveLength(1);
    expect(issues[0]?.code).toBe("mod-invalid");
    expect(issues[0]?.rule).toBe("syntax");
    expect(issues[0]?.file).toBe(FILE);
    expect(issues[0]?.message.startsWith("cannot be read as an ES module: ")).toBe(true);
    expect(issues[0]).not.toHaveProperty("line");
  });

  it("accepts relative paths, claude-code, its subpaths and import.meta", () => {
    const code = [
      "import { a } from \"./a.js\";",
      "import { b } from \"../b.js\";",
      "import { on } from \"claude-code\";",
      "import { t } from \"claude-code/testing\";",
      "export const url = import.meta.url;",
      "export const lazy = () => import(\"./c.js\");",
      "export { a, b, on, t };",
      REGISTER,
    ].join("\n");

    expect(checkMod(code, FILE)).toEqual({ issues: [] });
  });

  it("ignores import text inside a string literal and a comment", () => {
    const code = `// import("node:fs")\nexport const text = 'import("node:fs")';\n${REGISTER}`;

    expect(checkMod(code, FILE)).toEqual({ issues: [] });
  });

  it("reports the same specifier once, at its first line", () => {
    expect(checkMod(`export const a = 1;\nimport "fs";\nimport "fs";\n${REGISTER}`, FILE)).toEqual({
      issues: [issue("imports", `import "fs" is not allowed; ${ALLOWED}`, 2)],
    });
  });

  it.each([
    ["no export", "export {};\n"],
    ["an empty file", ""],
    ["only a default export", "export default function () {}\n"],
    ["another named export", "export const on = 1;\n"],
  ])("rejects a mod with %s", (_name, code) => {
    expect(checkMod(code, FILE)).toEqual({ issues: [issue("register", NO_REGISTER)] });
  });

  it.each([
    ["a function declaration", "export function register() {}\n"],
    ["an export list", "const register = () => {};\nexport { register };\n"],
    ["a renamed export", "const setup = () => {};\nexport { setup as register };\n"],
  ])("accepts register as %s", (_name, code) => {
    expect(checkMod(code, FILE)).toEqual({ issues: [] });
  });

  it("skips the register rule when the mod re-exports everything from another file", () => {
    expect(checkMod("export * from \"./impl.js\";\n", FILE)).toEqual({ issues: [] });
  });

  it("returns a result for a very long string concatenation", () => {
    const code = `${REGISTER}export const s = ${Array.from({ length: 5000 }, () => "\"a\"").join(" + ")};\n`;

    expect(checkMod(code, FILE)).toEqual({ issues: [] });
  });

  it("reports a global used on several lines once, at its first line", () => {
    const code = `export const a = 1;\nexport const b = process.env.B;\nexport const c = process.env.C;\n${REGISTER}`;

    expect(checkMod(code, FILE, { rules: { globals: true } })).toEqual({
      issues: [issue("globals", globalMessage("process"), 2)],
    });
  });

  it.each(["globals", "timers"] as const)(
    "returns a result for a very long string concatenation with the %s rule on",
    (rule) => {
      const code = `${REGISTER}export const s = ${Array.from({ length: 5000 }, () => "\"a\"").join(" + ")};\n`;

      expect(checkMod(code, FILE, { rules: { globals: rule === "globals", timers: rule === "timers" } })).toEqual({
        issues: [],
      });
    },
  );

  it("returns a result for a destructuring pattern at the nesting limit with the globals rule on", () => {
    const code = `${REGISTER}export const ${"{a:".repeat(128)}x${"}".repeat(128)} = {};\n`;

    expect(checkMod(code, FILE, { rules: { globals: true } })).toEqual({ issues: [] });
  });

  it("reports several disallowed literal imports in source order", () => {
    const code = `export const a = () => import("node:fs");\nexport const b = () => import("node:os");\n${REGISTER}`;
    const messages = checkMod(code, FILE).issues.map((found) => found.message);

    expect(messages).toEqual([
      expect.stringContaining("node:fs"),
      expect.stringContaining("node:os"),
    ]);
  });
});

describe("checkMod allowImport", () => {
  const allowLeftPad = { allowImport: (specifier: string) => specifier === "left-pad" };

  it.each([
    ["a static import", "import { pad } from \"left-pad\";\nexport { pad };\n"],
    ["an export from", "export { pad } from \"left-pad\";\n"],
    ["a literal dynamic import", "export const load = () => import(\"left-pad\");\n"],
  ])("accepts %s that the hook allows", (_name, code) => {
    expect(checkMod(code + REGISTER, FILE, allowLeftPad)).toEqual({ issues: [] });
  });

  it("reports a specifier the hook refuses once, with the bundled-packages message", () => {
    const code = `import { a } from "lodash";\nexport { a };\nexport const load = () => import("lodash");\n${REGISTER}`;

    expect(checkMod(code, FILE, allowLeftPad)).toEqual({
      issues: [
        issue(
          "imports",
          `import "lodash" is not allowed; a mod may import only relative paths, "claude-code", its subpaths and packages the build bundles`,
          1,
        ),
      ],
    });
  });

  it("keeps relative and claude-code imports allowed when the hook refuses everything", () => {
    const code = `import { on } from "claude-code";\nimport "./x.js";\nexport { on };\n${REGISTER}`;

    expect(checkMod(code, FILE, { allowImport: () => false })).toEqual({ issues: [] });
  });

  it("rejects the same specifier without the option", () => {
    expect(checkMod(`import { pad } from "left-pad";\nexport { pad };\n${REGISTER}`, FILE)).toEqual({
      issues: [issue("imports", `import "left-pad" is not allowed; ${ALLOWED}`, 1)],
    });
  });
});

describe("bundlesModImport", () => {
  it("lists claude-code as the only never-bundled specifier", () => {
    expect(MOD_NEVER_BUNDLE).toEqual(["claude-code"]);
  });

  it.each(["left-pad", "@scope/pkg", "@scope/pkg/sub", "pkg/sub"])("is true for %s", (specifier) => {
    expect(bundlesModImport(specifier)).toBe(true);
  });

  it.each([
    "claude-code",
    "claude-code/testing",
    "node:fs",
    "node:test",
    "fs",
    "fs/promises",
    "https://x/y.js",
    "data:text/javascript,x",
    "#internal",
    "/abs/path.js",
    "./x.js",
  ])("is false for %s", (specifier) => {
    expect(bundlesModImport(specifier)).toBe(false);
  });
});

describe("freeNames", () => {
  it("still lists the operand of typeof", () => {
    expect(freeNames("typeof process")).toEqual(["process"]);
  });

  it("excludes the module's own imports but reports an unbound name", () => {
    expect(freeNames("import a, { b as c } from \"x\"; import * as d from \"y\"; a(); c(); d.e(); f();")).toEqual([
      "f",
    ]);
  });

  it.each<readonly [string, string]>([
    ["arguments of a non-arrow function", "(function () { return arguments.length; })"],
    ["a labelled break", "a: for (;;) { break a; }"],
    ["a labelled continue", "a: for (;;) { continue a; }"],
    ["object and method keys", "({ a: 1, b() {} })"],
    ["a destructuring key", "const { a: b } = {}; b;"],
    ["a named function expression", "(function f() { return f; })"],
    ["a catch parameter", "try {} catch (e) { e; }"],
    [
      "params, locals and nested-function locals",
      "(function (a, { b }, ...c) { let d = a; function inner(e) { const f = e; return f + b + c + d; } return inner; })",
    ],
    ["a use before a local let", "(() => { x; let x = 1; })"],
  ])("returns no names for %s", (_name, code) => {
    expect(freeNames(code)).toEqual([]);
  });

  it.each<readonly [string, string, ReadonlyArray<string>]>([
    ["an assignment target", "(e) => { seen = e; }", ["seen"]],
    ["an update operand", "() => count++", ["count"]],
    ["a shorthand property value", "() => ({ flag })", ["flag"]],
    ["a name from outside an enclosing function", "(function () { return () => x; })", ["x"]],
    ["arguments in an arrow without an enclosing function", "() => arguments", ["arguments"]],
    ["a member expression's object", "() => o.p", ["o"]],
    ["globals, which it does not filter", "() => { globalThis; console; }", ["globalThis", "console"]],
  ])("returns %s", (_name, code, expected) => {
    expect(freeNames(code)).toEqual(expected);
  });

  it("returns undefined for a source that does not parse", () => {
    expect(freeNames("(")).toBeUndefined();
  });

  it("returns undefined for a source longer than 65536 UTF-16 code units", () => {
    expect(freeNames(oversizedSource())).toBeUndefined();
  });
});
