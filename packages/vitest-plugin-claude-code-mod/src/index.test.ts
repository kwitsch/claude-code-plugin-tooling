import type { PackageJson } from "@kwitsch/claude-code-plugin-core";
import { checkMod } from "@kwitsch/claude-code-plugin-core";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import type { ConfigEnv, Plugin, UserConfig } from "vite";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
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
          claudeCodeMod: { plugin: "my-mod", mods: [join(root, "hooks/register.js")], userConfig: { greeting: "hi" } },
        },
        server: {
          deps: { inline: [expect.objectContaining({ source: inlinePattern(dirname(TESTING)).source })] },
        },
      },
    });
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

  it("ships a conformance mod that passes the core mod check", async () => {
    const code = await readFile(new URL("../conformance/hooks/register.js", import.meta.url), "utf8");

    expect(checkMod(code, "register.js").issues).toEqual([]);
  });
});
