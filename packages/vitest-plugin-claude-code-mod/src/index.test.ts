import type { PackageJson } from "@kwitsch/claude-code-plugin-core";
import { checkMod } from "@kwitsch/claude-code-plugin-core";
import { mkdir, mkdtemp, readFile, rm, utimes, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { Writable } from "node:stream";
import { fileURLToPath, pathToFileURL } from "node:url";
import type { ConfigEnv, Plugin, UserConfig } from "vite";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { createVitest } from "vitest/node";
import type { ClaudeCodeModOptions } from "./index.js";
import claudeCodeModDefault, { claudeCodeMod } from "./index.js";
import { inlinePattern } from "./inline-pattern.js";

const TESTING = fileURLToPath(new URL("./testing/index.ts", import.meta.url));
let root = "";

beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), "claude-code-mod-"));
});

afterEach(async () => {
  await rm(root, { recursive: true, force: true });
});

const writeProject = async (pkg: PackageJson, mods: ReadonlyArray<string> = ["hooks/register.js"]) => {
  await writeFile(join(root, "package.json"), JSON.stringify(pkg));

  for (const m of mods) {
    await mkdir(dirname(join(root, m)), { recursive: true });

    await writeFile(join(root, m), "export function register() {}\n");
  }
};

type ConfigResult = Omit<UserConfig, "plugins"> | null | void;

const runConfig = async (plugin: Plugin, at = root) => {
  const hook = plugin.config;

  if (typeof hook !== "function") {
    throw new Error("config hook missing");
  }

  const run: (config: UserConfig, env: ConfigEnv) => ConfigResult | Promise<ConfigResult> = hook;

  return await run({ root: at }, { command: "serve", mode: "test" });
};

const escapeRegExp = (s: string) => s.replaceAll(/[.*+?^${}()|[\]\\]/g, String.raw`\$&`);

describe("claudeCodeMod", () => {
  it("aliases claude-code/testing and provides the plugin name, the mods and the userConfig defaults", async () => {
    await writeProject({
      name: "@scope/my-mod",
      userConfig: { greeting: { type: "string", default: "hi" }, flag: { type: "boolean" }, odd: "x" },
    });

    expect(await runConfig(claudeCodeMod({ mod: "hooks/register.js" }))).toMatchObject({
      resolve: { alias: [{ find: /^claude-code\/testing$/, replacement: TESTING }] },
      test: {
        provide: {
          claudeCodeMod: {
            plugin: "my-mod",
            mods: [join(root, "hooks/register.js")],
            userConfig: { greeting: "hi" },
            declared: { greeting: { type: "string", default: "hi" }, flag: { type: "boolean" }, odd: "x" },
          },
        },
        server: {
          deps: { inline: [expect.objectContaining({ source: inlinePattern(dirname(TESTING)).source })] },
        },
      },
    });
  });

  it("provides no declared entries when package.json declares no userConfig", async () => {
    await writeProject({ name: "my-mod" });

    expect(await runConfig(claudeCodeMod({ mod: "hooks/register.js" }))).toHaveProperty(
      "test.provide.claudeCodeMod.declared",
      {},
    );
  });

  it("takes the declared option over the package.json entries per key and starts the options from its defaults", async () => {
    await writeProject({
      name: "my-mod",
      userConfig: { limit: { type: "number", title: "Limit", default: 5 }, flag: { type: "boolean", default: true } },
    });

    const result = await runConfig(
      claudeCodeMod({
        mod: "hooks/register.js",
        declared: {
          limit: { type: "number", title: "Limit", min: 1, default: 7 },
          name: { type: "string", default: "x" },
        },
      }),
    );

    expect(result).toMatchObject({
      test: {
        provide: {
          claudeCodeMod: {
            userConfig: { limit: 7, flag: true, name: "x" },
            declared: {
              limit: { type: "number", title: "Limit", min: 1, default: 7 },
              flag: { type: "boolean", default: true },
              name: { type: "string", default: "x" },
            },
          },
        },
      },
    });
  });

  it("provides the declared option for a project whose package.json declares no userConfig", async () => {
    await writeProject({ name: "my-mod" });

    expect(
      await runConfig(
        claudeCodeMod({ mod: "hooks/register.js", declared: { limit: { type: "number", title: "Limit" } } }),
      ),
    ).toHaveProperty("test.provide.claudeCodeMod.declared", { limit: { type: "number", title: "Limit" } });
  });

  it("rejects a declared option that is not JSON-serializable", () => {
    expect(() => claudeCodeMod({ mod: "m.js", declared: { limit: { check: () => true } } })).toThrow(
      "claudeCodeMod: declared must be JSON-serializable",
    );
  });

  it("merges the userConfig option over the defaults, shallowly", async () => {
    await writeProject({ name: "my-mod", userConfig: { greeting: { default: "hi" }, keep: { default: { a: 1 } } } });

    const result = await runConfig(
      claudeCodeMod({ mod: "hooks/register.js", userConfig: { greeting: "yo", extra: 1 } }),
    );

    expect(result).toMatchObject({
      test: { provide: { claudeCodeMod: { userConfig: { greeting: "yo", keep: { a: 1 }, extra: 1 } } } },
    });
  });

  it("loads every mod of an array in order, relative or absolute", async () => {
    await writeProject({ name: "my-mod" }, ["b.js", "a/a.js"]);

    const result = await runConfig(claudeCodeMod({ mod: ["b.js", join(root, "a/a.js")] }));

    expect(result).toMatchObject({
      test: { provide: { claudeCodeMod: { mods: [join(root, "b.js"), join(root, "a/a.js")] } } },
    });
  });

  it("leaves the alias out with alias: false", async () => {
    await writeProject({ name: "my-mod" });

    const result = await runConfig(claudeCodeMod({ mod: "hooks/register.js", alias: false }));

    expect(result).not.toHaveProperty("resolve");
    expect(result).toHaveProperty("test.provide.claudeCodeMod.plugin", "my-mod");
  });

  it.each<{ mod: unknown }>([
    { mod: "" },
    { mod: [] },
    { mod: [""] },
    { mod: 5 },
    { mod: ["a.js", 3] },
    { mod: undefined },
  ])("rejects the mod $mod", ({ mod }) => {
    expect(() => {
      // @ts-expect-error the input is invalid on purpose
      return claudeCodeMod({ mod });
    }).toThrow(
      "claudeCodeMod: mod must be a non-empty string or array of strings",
    );
  });

  it.each<{ userConfig: unknown }>([
    { userConfig: () => 1 },
    { userConfig: { a: undefined } },
    { userConfig: { d: new Date(0) } },
    { userConfig: { n: 1n } },
    { userConfig: [] },
    { userConfig: new Map() },
    { userConfig: "x" },
  ])("rejects a userConfig that is not JSON-serializable (case %#)", ({ userConfig }) => {
    expect(() => {
      // @ts-expect-error the input is invalid on purpose
      return claudeCodeMod({ mod: "m.js", userConfig });
    }).toThrow(
      "claudeCodeMod: userConfig must be JSON-serializable (no functions, undefined, symbols, bigints or class instances)",
    );
  });

  it("rejects a non-boolean alias", () => {
    expect(() => {
      // @ts-expect-error the input is invalid on purpose
      return claudeCodeMod({ mod: "m.js", alias: "yes" });
    }).toThrow(
      "claudeCodeMod: alias must be a boolean",
    );
  });

  it.each<{ portable: unknown }>([
    { portable: "yes" },
    { portable: 1 },
    { portable: null },
    { portable: "warn" },
  ])("rejects the portable $portable", ({ portable }) => {
    expect(() => {
      // @ts-expect-error the input is invalid on purpose
      return claudeCodeMod({ mod: "m.js", portable });
    }).toThrow(
      "claudeCodeMod: portable must be a boolean or \"error\"",
    );
  });

  it.each<{ portable: ClaudeCodeModOptions["portable"] }>([
    { portable: true },
    { portable: false },
    { portable: "error" },
  ])("accepts the portable $portable", ({ portable }) => {
    expect(() => claudeCodeMod({ mod: "m.js", portable })).not.toThrow();
  });

  it("provides portable false by default, the given value otherwise, and never as a userConfig entry", async () => {
    await writeProject({ name: "my-mod" });

    const byDefault = await runConfig(claudeCodeMod({ mod: "hooks/register.js" }));

    const strict = await runConfig(claudeCodeMod({ mod: "hooks/register.js", portable: "error" }));

    // oxlint-disable-next-line unicorn/prefer-structured-clone -- the JSON round trip is the test: the value must survive what crosses to the workers
    const overTheWire: unknown = JSON.parse(JSON.stringify(strict));

    expect(byDefault).toHaveProperty("test.provide.claudeCodeMod.portable", false);
    expect(strict).toHaveProperty("test.provide.claudeCodeMod.portable", "error");
    expect(strict).not.toHaveProperty("test.provide.claudeCodeMod.userConfig.portable");
    expect(overTheWire).toHaveProperty("test.provide.claudeCodeMod.portable", "error");
  });

  it("fails when package.json cannot be read", async () => {
    await expect(runConfig(claudeCodeMod({ mod: "m.js" }))).rejects.toThrow(
      new RegExp(`^claudeCodeMod: cannot read ${escapeRegExp(join(root, "package.json"))}: `),
    );
  });

  it("fails when package.json has no name", async () => {
    await writeProject({});

    await expect(runConfig(claudeCodeMod({ mod: "hooks/register.js" }))).rejects.toThrow(
      "claudeCodeMod: package.json has no name; the kit uses it as the plugin name",
    );
  });

  it("fails when a mod does not exist", async () => {
    await writeProject({ name: "my-mod" });

    await expect(runConfig(claudeCodeMod({ mod: "nope.js" }))).rejects.toThrow(
      `claudeCodeMod: mod "nope.js" not found at ${join(root, "nope.js")}`,
    );
  });

  it("is named claude-code-mod and is the default export too", () => {
    expect(claudeCodeMod({ mod: "m.js" }).name).toBe("claude-code-mod");
    expect(claudeCodeModDefault).toBe(claudeCodeMod);
  });

  it("ships a conformance mod that passes the core mod check with the sandbox rules on", async () => {
    const code = await readFile(new URL("../conformance/hooks/register.js", import.meta.url), "utf8");

    expect(checkMod(code, "register.js", { rules: { globals: true, timers: true } }).issues).toEqual([]);
  });

  it.each<{ strictSandbox: unknown }>([
    { strictSandbox: "yes" },
    { strictSandbox: { unknown: true } },
    { strictSandbox: { timers: 1 } },
    { strictSandbox: null },
  ])("rejects the strictSandbox $strictSandbox", ({ strictSandbox }) => {
    expect(() => {
      // @ts-expect-error the input is invalid on purpose
      return claudeCodeMod({ mod: "m.js", strictSandbox });
    }).toThrow(
      "claudeCodeMod: strictSandbox must be a boolean or an object of boolean switches for imports, computedImport, globals, timers and size",
    );
  });

  it.each<{ strictSandbox: ClaudeCodeModOptions["strictSandbox"] }>([
    { strictSandbox: true },
    { strictSandbox: false },
    { strictSandbox: { timers: false } },
    { strictSandbox: { size: false } },
  ])("accepts the strictSandbox $strictSandbox", ({ strictSandbox }) => {
    expect(() => claudeCodeMod({ mod: "m.js", strictSandbox })).not.toThrow();
  });
});

const fakeContext = (cached = false) => ({
  warn: vi.fn<(message: string) => void>(),
  resolve: async (source: string, importer: string) => ({
    id: join(dirname(importer.split("?", 1)[0]), source),
    external: false,
  }),
  environment: { mode: "dev", moduleGraph: { getModuleById: () => (cached ? {} : undefined) } },
});

type FakeContext = ReturnType<typeof fakeContext>;

interface ObjectHook {
  readonly handler: (this: FakeContext, ...args: ReadonlyArray<unknown>) => Promise<object | null> | object | null;
}

const isObjectHook = (hook: unknown): hook is ObjectHook =>
  typeof hook === "object" && hook !== null && "handler" in hook && typeof hook.handler === "function";

const callHook = async (
  plugin: Plugin,
  name: "resolveId" | "transform",
  ctx: FakeContext,
  ...args: Array<unknown>
): Promise<object | null> => {
  const hook: unknown = plugin[name];

  if (!isObjectHook(hook)) {
    throw new Error(`${name} hook missing`);
  }

  const out: unknown = await hook.handler.call(ctx, ...args);

  if (typeof out !== "object") {
    throw new TypeError(`${name} returned ${typeof out}`);
  }

  return out;
};

const fireChange = (plugin: Plugin, file: string, event: "update" | "create" | "delete" = "update"): void => {
  const hook: unknown = plugin.watchChange;

  if (typeof hook !== "function") {
    throw new TypeError("watchChange hook missing");
  }

  hook.call({}, file, { event });
};

const TIMER = "timer \"setTimeout\" is not documented for a mod and may stop working; use $.clock instead";
const TIMER_MOD = "export function register() {}\nsetTimeout(() => {}, 0);\n";

const writeBuild = async (files: Record<string, string>, modules = ["./register.js"]) => {
  await mkdir(join(root, "plugin/hooks"), { recursive: true });

  await writeFile(join(root, "plugin/hooks/hooks.json"), JSON.stringify({ modules }));

  for (const [name, code] of Object.entries(files)) {
    await writeFile(join(root, "plugin/hooks", name), code);
  }
};

const sandboxPlugin = async (code: string, extra: Partial<ClaudeCodeModOptions> = {}) => {
  await writeFile(join(root, "package.json"), JSON.stringify({ name: "my-mod" }));

  await mkdir(join(root, "hooks"), { recursive: true });

  await writeFile(join(root, "hooks/register.js"), code);

  const plugin = claudeCodeMod({ mod: "hooks/register.js", ...extra });

  await runConfig(plugin);

  return plugin;
};

const posix = (p: string): string => p.replaceAll("\\", "/");

describe("claudeCodeMod sandbox hooks", () => {
  it("fails a strict violation with the file and line", async () => {
    const path = join(root, "hooks/register.js");

    const plugin = await sandboxPlugin(TIMER_MOD);

    await expect(callHook(plugin, "transform", fakeContext(), TIMER_MOD, `${path}?claude-code-mod=0`)).rejects
      .toThrow(`claudeCodeMod: the mod breaks the Claude Code sandbox:\n${path.replaceAll("\\", "/")}:2: ${TIMER}`);
  });

  it("fails a node:* import with its line", async () => {
    const path = join(root, "hooks/register.js");
    const code = "export function register() {}\nimport { readFileSync } from \"node:fs\";\nexport { readFileSync };\n";

    const plugin = await sandboxPlugin(code);

    await expect(callHook(plugin, "transform", fakeContext(), code, path)).rejects.toThrow(
      `${
        path.replaceAll("\\", "/")
      }:2: import "node:fs" is not allowed; a mod may import only relative paths, "claude-code", its subpaths and packages the build bundles`,
    );
  });

  it("accepts a bare import the build bundles and a claude-code import", async () => {
    const path = join(root, "hooks/register.js");

    const code =
      "import { pad } from \"left-pad\";\nimport { on } from \"claude-code\";\nexport function register() {}\nexport { pad, on };\n";

    const plugin = await sandboxPlugin(code);

    const ctx = fakeContext();

    await expect(callHook(plugin, "transform", ctx, code, path)).resolves.toBeNull();

    expect(ctx.warn).not.toHaveBeenCalled();
  });

  it("accepts a claude-code subpath import", async () => {
    const path = join(root, "hooks/register.js");
    const code = "export function register() {}\nimport { t } from \"claude-code/testing\";\nexport { t };\n";

    const plugin = await sandboxPlugin(code);

    await expect(callHook(plugin, "transform", fakeContext(), code, path)).resolves.toBeNull();
  });

  it("fails a bare Node builtin import with its line", async () => {
    const path = join(root, "hooks/register.js");
    const code = "export function register() {}\nimport { readFileSync } from \"fs\";\nexport { readFileSync };\n";

    const plugin = await sandboxPlugin(code);

    await expect(callHook(plugin, "transform", fakeContext(), code, path)).rejects.toThrow(
      `${
        posix(path)
      }:2: import "fs" is not allowed; a mod may import only relative paths, "claude-code", its subpaths and packages the build bundles`,
    );
  });

  it("turns a node:* rejection into a warning with imports: false and does not warn for a bundled import", async () => {
    const path = join(root, "hooks/register.js");

    const code =
      "export function register() {}\nimport { pad } from \"left-pad\";\nimport { readFileSync } from \"node:fs\";\nexport { pad, readFileSync };\n";

    const plugin = await sandboxPlugin(code, { strictSandbox: { imports: false } });

    const ctx = fakeContext();

    await expect(callHook(plugin, "transform", ctx, code, path)).resolves.toBeNull();

    expect(ctx.warn).toHaveBeenCalledTimes(1);

    expect(ctx.warn).toHaveBeenCalledWith(
      `${
        posix(path)
      }:3: import "node:fs" is not allowed; a mod may import only relative paths, "claude-code", its subpaths and packages the build bundles`,
    );
  });

  it("only warns with strictSandbox: false", async () => {
    const path = join(root, "hooks/register.js");

    const plugin = await sandboxPlugin(TIMER_MOD, { strictSandbox: false });

    const ctx = fakeContext();

    await expect(callHook(plugin, "transform", ctx, TIMER_MOD, path)).resolves.toBeNull();

    expect(ctx.warn).toHaveBeenCalledWith(`${path.replaceAll("\\", "/")}:2: ${TIMER}`);
  });

  it("only warns for a rule switched to false and keeps the others strict", async () => {
    const path = join(root, "hooks/register.js");
    const code = `${TIMER_MOD}export const env = process.env;\n`;

    const plugin = await sandboxPlugin(code, { strictSandbox: { timers: false } });

    const ctx = fakeContext();

    const error: unknown = await callHook(plugin, "transform", ctx, code, path).catch((error_: unknown) => error_);

    expect(error).toBeInstanceOf(Error);
    expect(String(error)).toContain(`${path.replaceAll("\\", "/")}:3: global "process" is not available in a mod`);
    expect(String(error)).not.toContain("setTimeout");
    expect(ctx.warn).toHaveBeenCalledWith(`${path.replaceAll("\\", "/")}:2: ${TIMER}`);
  });

  it("fails a source above the size limit, and only warns with size: false while the other rules stay strict", async () => {
    const path = join(root, "hooks/register.js");
    const code = `export function register() {}\n/*${" ".repeat(70_000)}*/\n`;

    const strict = await sandboxPlugin(code, { strictSandbox: { imports: false, timers: false } });

    const failing: unknown = await callHook(strict, "transform", fakeContext(), code, path).catch((error: unknown) =>
      error
    );

    expect(String(failing)).toContain("source is longer than 65536 UTF-16 code units");

    const lenient = await sandboxPlugin(code, { strictSandbox: { size: false } });

    const ctx = fakeContext();

    await expect(callHook(lenient, "transform", ctx, code, path)).resolves.toBeNull();

    expect(ctx.warn).toHaveBeenCalledTimes(1);

    expect(ctx.warn).toHaveBeenCalledWith(expect.stringContaining("source is longer than 65536 UTF-16 code units"));
  });

  it("does not report a typeof guard on a watched global", async () => {
    const path = join(root, "hooks/register.js");
    const code = "export function register() {}\nexport const dev = typeof process !== \"undefined\";\n";

    const plugin = await sandboxPlugin(code);

    const ctx = fakeContext();

    await expect(callHook(plugin, "transform", ctx, code, path)).resolves.toBeNull();

    expect(ctx.warn).not.toHaveBeenCalled();
  });

  describe("with a build of the mod", () => {
    const oversized = `export function register() {}\n/*${" ".repeat(70_000)}*/\n`;

    it("checks the built module instead of an oversized source, so no size switch is needed", async () => {
      const path = join(root, "hooks/register.js");
      const plugin = await sandboxPlugin(oversized);

      await writeBuild({ "register.js": "export function register() {}\n" });
      await runConfig(plugin);

      const ctx = fakeContext();

      await expect(callHook(plugin, "transform", ctx, oversized, path)).resolves.toBeNull();

      expect(ctx.warn).toHaveBeenCalledWith(expect.stringContaining("checking the built mod"));
      expect(ctx.warn).toHaveBeenCalledWith(expect.stringContaining(join(root, "plugin/hooks/register.js")));
    });

    it("fails on a rule the built module breaks, naming the built file, although the source is fine", async () => {
      const path = join(root, "hooks/register.js");
      const plugin = await sandboxPlugin("export function register() {}\n");

      await writeBuild({
        "register.js": "import { readFileSync } from \"node:fs\";\nexport function register() { readFileSync; }\n",
      });
      await runConfig(plugin);

      const error: unknown = await callHook(plugin, "transform", fakeContext(), "export function register() {}\n", path)
        .catch((error_: unknown) => error_);

      expect(String(error)).toContain(join(root, "plugin/hooks/register.js"));
      expect(String(error)).toContain("node:fs");
    });

    it("also checks the sibling chunks the built module imports", async () => {
      const path = join(root, "hooks/register.js");
      const plugin = await sandboxPlugin("export function register() {}\n");

      await writeBuild({
        "register.js": "import \"./part.js\";\nexport function register() {}\n",
        "part.js": `export const x = 1;\n/*${" ".repeat(70_000)}*/\n`,
      });
      await runConfig(plugin);

      const error: unknown = await callHook(plugin, "transform", fakeContext(), "", path).catch(
        (error_: unknown) => error_,
      );

      expect(String(error)).toContain(join(root, "plugin/hooks/part.js"));
      expect(String(error)).toContain("source is longer than 65536 UTF-16 code units");
    });

    it("checks a rebuilt module again instead of keeping the first result", async () => {
      const path = join(root, "hooks/register.js");
      const plugin = await sandboxPlugin("export function register() {}\n");
      const bad = "import { readFileSync } from \"node:fs\";\nexport function register() { readFileSync; }\n";

      await writeBuild({ "register.js": bad });
      await runConfig(plugin);

      await expect(callHook(plugin, "transform", fakeContext(), "", path)).rejects.toThrow("node:fs");

      await writeBuild({ "register.js": "export function register() {}\n" });
      await utimes(join(root, "plugin/hooks/register.js"), new Date(), new Date(Date.now() + 5000));

      await expect(callHook(plugin, "transform", fakeContext(), "", path)).resolves.toBeNull();

      await writeBuild({ "register.js": bad });
      await utimes(join(root, "plugin/hooks/register.js"), new Date(), new Date(Date.now() + 10_000));

      await expect(callHook(plugin, "transform", fakeContext(), "", path)).rejects.toThrow("node:fs");
    });

    it("falls back to the source when a listed built module cannot be read", async () => {
      const path = join(root, "hooks/register.js");
      const plugin = await sandboxPlugin(oversized);

      await writeBuild({}, ["./register.js"]);
      await mkdir(join(root, "plugin/hooks/register.js"), { recursive: true });
      await runConfig(plugin);

      const error: unknown = await callHook(plugin, "transform", fakeContext(), oversized, path).catch(
        (error_: unknown) => error_,
      );

      expect(String(error)).toContain("source is longer than 65536 UTF-16 code units");
      expect(String(error)).not.toContain("EISDIR");
    });

    it("falls back to the source when a listed built module is missing", async () => {
      const path = join(root, "hooks/register.js");
      const plugin = await sandboxPlugin(oversized);

      await writeBuild({}, ["./register.js"]);
      await runConfig(plugin);

      const error: unknown = await callHook(plugin, "transform", fakeContext(), oversized, path).catch(
        (error_: unknown) => error_,
      );

      expect(String(error)).toContain("source is longer than 65536 UTF-16 code units");
    });
  });

  it("does not check a module outside the mod's graph", async () => {
    const plugin = await sandboxPlugin("export function register() {}\n");

    const ctx = fakeContext();

    await expect(
      callHook(plugin, "transform", ctx, "import { readFileSync } from \"node:fs\";\n", join(root, "mod.test.js")),
    ).resolves.toBeNull();

    expect(ctx.warn).not.toHaveBeenCalled();
  });

  it("checks a module the mod reaches by a relative import", async () => {
    const entry = join(root, "hooks/register.js");
    const helper = join(root, "hooks/helper.js");
    const helperCode = "export const x = 1;\nsetInterval(() => {}, 5);\n";

    const plugin = await sandboxPlugin(
      "import { x } from \"./helper.js\";\nexport { x };\nexport function register() {}\n",
    );

    const ctx = fakeContext();

    await writeFile(helper, helperCode);

    await expect(callHook(plugin, "transform", ctx, helperCode, helper)).resolves.toBeNull();

    await expect(callHook(plugin, "resolveId", ctx, "./helper.js", `${entry}?claude-code-mod=0`, {})).resolves
      .toEqual({ id: helper, external: false });

    await expect(callHook(plugin, "transform", ctx, helperCode, helper)).rejects.toThrow(
      `${posix(helper)}:2: timer "setInterval" is not documented for a mod and may stop working; use $.clock instead`,
    );
  });

  it("checks a module from disk when Vite already has it when it joins the graph", async () => {
    const entry = join(root, "hooks/register.js");
    const helper = join(root, "hooks/helper.js");

    const plugin = await sandboxPlugin(
      "import { x } from \"./helper.js\";\nexport { x };\nexport function register() {}\n",
    );

    await writeFile(helper, "export const x = 1;\nsetInterval(() => {}, 5);\n");

    await expect(callHook(plugin, "resolveId", fakeContext(true), "./helper.js", entry, {})).rejects.toThrow(
      `${posix(helper)}:2: timer "setInterval" is not documented for a mod and may stop working; use $.clock instead`,
    );
  });

  it.each([
    ["an id with a query", (path: string) => `${path}?claude-code-mod=0`],
    ["a file URL with a query", (path: string) => `${pathToFileURL(path).href}?claude-code-mod=0`],
  ])("recognises the entry as %s", async (_name, toId) => {
    const path = join(root, "hooks/register.js");

    const plugin = await sandboxPlugin(TIMER_MOD);

    await expect(callHook(plugin, "transform", fakeContext(), TIMER_MOD, toId(path))).rejects.toThrow(
      `${path.replaceAll("\\", "/")}:2: ${TIMER}`,
    );
  });

  it("stops checking a module the mod no longer imports", async () => {
    const entry = join(root, "hooks/register.js");
    const helper = join(root, "hooks/helper.js");
    const importing = "import { x } from \"./helper.js\";\nexport { x };\nexport function register() {}\n";

    const plugin = await sandboxPlugin(importing);

    const ctx = fakeContext();

    await callHook(plugin, "transform", ctx, importing, `${entry}?claude-code-mod=0`);

    await callHook(plugin, "resolveId", ctx, "./helper.js", `${entry}?claude-code-mod=0`, {});

    await expect(callHook(plugin, "transform", ctx, TIMER_MOD, helper)).rejects.toThrow(
      `${posix(helper)}:2: ${TIMER}`,
    );

    fireChange(plugin, entry);

    await expect(
      callHook(plugin, "transform", ctx, "export function register() {}\n", `${entry}?claude-code-mod=1`),
    ).resolves.toBeNull();

    await expect(callHook(plugin, "transform", ctx, TIMER_MOD, helper)).resolves.toBeNull();
  });

  it("keeps checking a module the re-transformed mod still imports", async () => {
    const entry = join(root, "hooks/register.js");
    const helper = join(root, "hooks/helper.js");
    const importing = "import { x } from \"./helper.js\";\nexport { x };\nexport function register() {}\n";

    const plugin = await sandboxPlugin(importing);

    const ctx = fakeContext();

    await callHook(plugin, "transform", ctx, importing, `${entry}?claude-code-mod=0`);

    await callHook(plugin, "resolveId", ctx, "./helper.js", `${entry}?claude-code-mod=0`, {});

    fireChange(plugin, entry);

    await callHook(plugin, "transform", ctx, `${importing}export const y = 2;\n`, `${entry}?claude-code-mod=1`);

    await callHook(plugin, "resolveId", ctx, "./helper.js", `${entry}?claude-code-mod=1`, {});

    await expect(callHook(plugin, "transform", ctx, TIMER_MOD, helper)).rejects.toThrow(
      `${posix(helper)}:2: ${TIMER}`,
    );
  });

  it("stops checking the modules behind a dropped module", async () => {
    const entry = join(root, "hooks/register.js");
    const a = join(root, "hooks/a.js");
    const b = join(root, "hooks/b.js");
    const importing = "import \"./a.js\";\nexport function register() {}\n";

    const plugin = await sandboxPlugin(importing);

    const ctx = fakeContext();

    await callHook(plugin, "transform", ctx, importing, `${entry}?claude-code-mod=0`);

    await callHook(plugin, "resolveId", ctx, "./a.js", `${entry}?claude-code-mod=0`, {});

    await callHook(plugin, "transform", ctx, "import \"./b.js\";\n", a);

    await callHook(plugin, "resolveId", ctx, "./b.js", a, {});

    await expect(callHook(plugin, "transform", ctx, TIMER_MOD, b)).rejects.toThrow(`${posix(b)}:2: ${TIMER}`);

    fireChange(plugin, entry);

    await callHook(plugin, "transform", ctx, "export function register() {}\n", `${entry}?claude-code-mod=1`);

    await expect(callHook(plugin, "transform", ctx, TIMER_MOD, b)).resolves.toBeNull();
  });

  it("keeps the entry's edges when the entry is loaded again with the same source", async () => {
    const entry = join(root, "hooks/register.js");
    const child = join(root, "hooks/child.js");
    const grandchild = join(root, "hooks/grandchild.js");
    const importing = "import \"./child.js\";\nexport function register() {}\n";

    const plugin = await sandboxPlugin(importing);

    const ctx = fakeContext();

    await callHook(plugin, "transform", ctx, importing, `${entry}?claude-code-mod=0`);

    await callHook(plugin, "resolveId", ctx, "./child.js", `${entry}?claude-code-mod=0`, {});

    await callHook(plugin, "resolveId", ctx, "./grandchild.js", child, {});

    await callHook(plugin, "transform", ctx, importing, `${entry}?claude-code-mod=1`);

    await expect(callHook(plugin, "transform", ctx, TIMER_MOD, grandchild)).rejects.toThrow(
      `${posix(grandchild)}:2: ${TIMER}`,
    );
  });

  it("checks a module dropped between an edit and the re-recorded import again", async () => {
    const entry = join(root, "hooks/register.js");
    const child = join(root, "hooks/child.js");
    const grandchild = join(root, "hooks/grandchild.js");
    const importing = "import \"./child.js\";\nexport function register() {}\n";

    const plugin = await sandboxPlugin(importing);

    const ctx = fakeContext();

    await writeFile(child, "import \"./grandchild.js\";\n");

    await writeFile(grandchild, TIMER_MOD);

    await callHook(plugin, "transform", ctx, importing, `${entry}?claude-code-mod=0`);

    await callHook(plugin, "resolveId", ctx, "./child.js", `${entry}?claude-code-mod=0`, {});

    await callHook(plugin, "resolveId", ctx, "./grandchild.js", child, {});

    fireChange(plugin, entry);

    await expect(callHook(plugin, "transform", ctx, TIMER_MOD, grandchild)).resolves.toBeNull();

    await callHook(plugin, "transform", ctx, `${importing}export const y = 2;\n`, `${entry}?claude-code-mod=1`);

    await expect(callHook(plugin, "resolveId", fakeContext(true), "./child.js", `${entry}?claude-code-mod=1`, {}))
      .rejects.toThrow(`${posix(grandchild)}:2: ${TIMER}`);
  });

  it("does not fail a helper the test imports first after the mod's file changed", async () => {
    const entry = join(root, "hooks/register.js");
    const helper = join(root, "hooks/helper.js");
    const importing = "import \"./helper.js\";\nexport function register() {}\n";

    const plugin = await sandboxPlugin(importing);

    const ctx = fakeContext();

    await callHook(plugin, "transform", ctx, importing, `${entry}?claude-code-mod=0`);

    await callHook(plugin, "resolveId", ctx, "./helper.js", `${entry}?claude-code-mod=0`, {});

    fireChange(plugin, entry);

    await expect(callHook(plugin, "transform", ctx, TIMER_MOD, helper)).resolves.toBeNull();
  });

  it("reports the helper again once the changed mod still imports it", async () => {
    const entry = join(root, "hooks/register.js");
    const helper = join(root, "hooks/helper.js");
    const importing = "import \"./helper.js\";\nexport function register() {}\n";

    const plugin = await sandboxPlugin(importing);

    await writeFile(helper, TIMER_MOD);

    const ctx = fakeContext();

    await callHook(plugin, "transform", ctx, importing, `${entry}?claude-code-mod=0`);

    await callHook(plugin, "resolveId", ctx, "./helper.js", `${entry}?claude-code-mod=0`, {});

    fireChange(plugin, entry);

    await expect(callHook(plugin, "transform", ctx, TIMER_MOD, helper)).resolves.toBeNull();

    await callHook(plugin, "transform", ctx, importing, `${entry}?claude-code-mod=1`);

    await expect(callHook(plugin, "resolveId", fakeContext(true), "./helper.js", `${entry}?claude-code-mod=1`, {}))
      .rejects.toThrow(`${posix(helper)}:2: ${TIMER}`);
  });

  it("terminates when two members import each other", async () => {
    const entry = join(root, "hooks/register.js");
    const a = join(root, "hooks/a.js");
    const b = join(root, "hooks/b.js");

    const plugin = await sandboxPlugin("import \"./a.js\";\nexport function register() {}\n");

    const ctx = fakeContext(true);

    await writeFile(a, "import \"./b.js\";\nexport const a = 1;\n");

    await writeFile(b, "import \"./a.js\";\nexport const b = 1;\n");

    await callHook(plugin, "resolveId", ctx, "./a.js", entry, {});

    await callHook(plugin, "resolveId", ctx, "./b.js", a, {});

    await expect(callHook(plugin, "resolveId", ctx, "./a.js", b, {})).resolves.toEqual({ id: a, external: false });
  });
});

type Early = "timer" | "helper" | undefined;

interface Run {
  readonly state: string | undefined;
  readonly messages: ReadonlyArray<string>;
  readonly stderr: string;
}

const writeRunProject = async (dir: string, first: Early) => {
  await mkdir(join(dir, "hooks"), { recursive: true });

  await writeFile(join(dir, "package.json"), JSON.stringify({ name: "sandbox-run" }));

  await writeFile(
    join(dir, "hooks/register.js"),
    "import { tick } from \"./helper.js\";\nexport function register(on) {\n  on(\"command.run\", { command: \"go\" }, () => ({ text: String(tick) }));\n}\n",
  );

  await writeFile(join(dir, "hooks/helper.js"), "export { tick } from \"./timer.js\";\n");

  await writeFile(join(dir, "hooks/timer.js"), "export const tick = 1;\nsetTimeout(() => {}, 0);\n");

  await writeFile(
    join(dir, "mod.test.js"),
    [
      ...(first === undefined ? [] : [`import { tick as early } from "./hooks/${first}.js";`]),
      "import { expect, test } from \"claude-code/testing\";",
      "test(\"loads the mod\", async ($) => {",
      "  expect((await $.command.run({ command: \"go\" })).text).toBe(\"1\");",
      "});",
      "",
    ].join("\n"),
  );
};

type Writer = (dir: string) => Promise<void>;

const writeImportProject = (importLine: string, handler: string, expected: string): Writer => async (dir) => {
  await mkdir(join(dir, "hooks"), { recursive: true });

  await mkdir(join(dir, "node_modules/bundled-dep"), { recursive: true });

  await writeFile(join(dir, "package.json"), JSON.stringify({ name: "sandbox-run" }));

  await writeFile(
    join(dir, "node_modules/bundled-dep/package.json"),
    JSON.stringify({ name: "bundled-dep", version: "1.0.0", type: "module", exports: "./index.js" }),
  );

  await writeFile(
    join(dir, "node_modules/bundled-dep/index.js"),
    "export const pad = (text) => \"<\" + text + \">\";\n",
  );

  await writeFile(
    join(dir, "hooks/register.js"),
    [
      importLine,
      "export function register(on) {",
      `  on("command.run", { command: "go" }, () => ({ text: ${handler} }));`,
      "}",
      "",
    ].join("\n"),
  );

  await writeFile(
    join(dir, "mod.test.js"),
    [
      "import { expect, test } from \"claude-code/testing\";",
      "test(\"loads the mod\", async ($) => {",
      `  expect((await $.command.run({ command: "go" })).text).toBe("${expected}");`,
      "});",
      "",
    ].join("\n"),
  );
};

const runProject = async (
  first: Early,
  extra: Partial<ClaudeCodeModOptions> = {},
  write: Writer = (dir) => writeRunProject(dir, first),
): Promise<Run> => {
  const dir = await mkdtemp(join(tmpdir(), "claude-code-mod-run-"));

  await write(dir);

  let stderr = "";

  const sink = new Writable({
    write(chunk: unknown, _encoding, callback) {
      stderr += String(chunk);

      callback();
    },
  });

  const exitCode = process.exitCode;

  const vitest = await createVitest(
    { root: dir, config: false, watch: false, include: ["mod.test.js"], reporters: [] },
    { root: dir, plugins: [claudeCodeMod({ mod: "hooks/register.js", ...extra })] },
    { stderr: sink },
  );

  try {
    const { testModules } = await vitest.start();

    const tests = [...(testModules[0]?.children.allTests() ?? [])];
    const result = tests.length === 1 ? tests[0]?.result() : undefined;

    return {
      state: result?.state,
      messages: result?.state === "failed" ? result.errors.map((error) => error.message) : [],
      stderr,
    };
  } finally {
    await vitest.close();

    process.exitCode = exitCode;

    await rm(dir, { recursive: true, force: true });
  }
};

const TIMER_AT = /hooks\/timer\.js:2: timer "setTimeout"/;

describe("claudeCodeMod sandbox check in a real Vitest run", () => {
  const runs = new Map<string, Run>();

  const EARLY: ReadonlyArray<readonly [string, Early]> = [
    ["no early import", undefined],
    ["an early import of timer.js", "timer"],
    ["an early import of helper.js", "helper"],
  ];

  beforeAll(async () => {
    for (const [name, first] of EARLY) {
      runs.set(name, await runProject(first));
    }

    runs.set("warn", await runProject(undefined, { strictSandbox: false }));
  }, 120_000);

  it.each(EARLY)("fails the test that loads the mod with %s", (name) => {
    const run = runs.get(name);

    expect(run?.state).toBe("failed");
    expect(run?.messages).toContainEqual(expect.stringMatching(TIMER_AT));
  });

  it("passes and warns with file and line under strictSandbox: false", () => {
    const run = runs.get("warn");

    expect(run?.state).toBe("passed");
    expect(run?.stderr).toMatch(TIMER_AT);
  });
});

describe("claudeCodeMod imports rule in a real Vitest run", () => {
  const runs = new Map<string, Run>();

  beforeAll(async () => {
    runs.set(
      "bundled",
      await runProject(
        undefined,
        {},
        writeImportProject("import { pad } from \"bundled-dep\";", "pad(\"1\")", "<1>"),
      ),
    );

    runs.set(
      "node",
      await runProject(
        undefined,
        {},
        writeImportProject("import { readFileSync } from \"node:fs\";", "typeof readFileSync", "function"),
      ),
    );
  }, 120_000);

  it("passes a mod that imports an npm package the build bundles under the default strictSandbox", () => {
    expect(runs.get("bundled")?.state).toBe("passed");
  });

  it("fails a mod that imports node:fs", () => {
    const run = runs.get("node");

    expect(run?.state).toBe("failed");
    expect(run?.messages).toContainEqual(expect.stringMatching(/import "node:fs" is not allowed/));
  });
});

const writeTypeScriptProject = async (dir: string, body: string): Promise<void> => {
  await mkdir(join(dir, "hooks"), { recursive: true });

  await writeFile(join(dir, "package.json"), JSON.stringify({ name: "ts-run" }));

  await writeFile(join(dir, "hooks/register.ts"), body);

  await writeFile(
    join(dir, "mod.test.js"),
    [
      "import { expect, test } from \"claude-code/testing\";",
      "test(\"loads the mod\", async ($) => {",
      "  expect((await $.command.run({ command: \"go\" })).text).toBe(\"go 1\");",
      "});",
      "",
    ].join("\n"),
  );
};

const TYPESCRIPT_MOD = [
  "enum Level { Low, High }",
  "namespace Local { export const n: number = 1; }",
  "export function register(on: (event: string, filter: object, fn: () => object) => void): void {",
  "  on(\"command.run\", { command: \"go\" }, () => ({ text: `go ${Level.High * Local.n}` }));",
  "}",
  "",
].join("\n");

describe("claudeCodeMod with a TypeScript mod", () => {
  const runs = new Map<string, Run>();

  beforeAll(async () => {
    runs.set(
      "clean",
      await runProject(undefined, { mod: "hooks/register.ts" }, (dir) => writeTypeScriptProject(dir, TYPESCRIPT_MOD)),
    );

    runs.set(
      "forbidden",
      await runProject(
        undefined,
        { mod: "hooks/register.ts" },
        (dir) =>
          writeTypeScriptProject(
            dir,
            `import { readFileSync } from "node:fs";\n${TYPESCRIPT_MOD}export { readFileSync };\n`,
          ),
      ),
    );
  }, 120_000);

  it("checks a mod that uses enums and namespaces after it is transpiled and loads it", () => {
    expect(runs.get("clean")?.messages).toEqual([]);

    expect(runs.get("clean")?.state).toBe("passed");
  });

  it("reports a forbidden import of a TypeScript mod with its file", () => {
    expect(runs.get("forbidden")?.state).toBe("failed");

    expect(runs.get("forbidden")?.messages.join("\n")).toMatch(
      /hooks\/register\.ts:\d+: import "node:fs" is not allowed/,
    );
  });
});
