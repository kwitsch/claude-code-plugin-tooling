// oxlint-disable-next-line import/no-namespace -- vi.spyOn needs the module namespace object to observe claudeCode calls
import * as rolldownPlugin from "@kwitsch/rolldown-plugin-claude-code";
import { access, chmod, readdir, readFile, stat, symlink, writeFile } from "node:fs/promises";
import { join } from "node:path";
import type { OutExtensionContext, TsdownHooks, UserConfig } from "tsdown";
import { build } from "tsdown";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { PresetOptions } from "./plugin-config.js";
import { pluginConfig } from "./plugin-config.js";
import { project, tempDir, writeValidTree } from "./test-utils.js";

const PKG = JSON.stringify({ name: "demo", version: "1.0.0" });
const command = (path: string) => [{ hooks: [{ type: "command", command: path }] }];

const MOD_ONLY = {
  "package.json": PKG,
  "hooks.template.json": JSON.stringify({ mod: "./src/register.ts", hooks: {} }),
  "src/register.ts": "export function register(): void {}\n",
};

const THREE = {
  "package.json": PKG,
  "hooks.template.json": JSON.stringify({
    mod: "./src/register.ts",
    hooks: { SessionStart: command("./src/start.ts"), Stop: command("./src/stop.ts") },
  }),
  "src/register.ts": "export function register(): void {}\n",
  "src/start.ts": "#!/usr/bin/env node\nconsole.log(1);\n",
  "src/stop.ts": "console.log(2);\n",
};

const TEMPLATE = { hooksTemplate: "hooks.template.json" } as const;

const MCP_SOURCES = {
  "mcp.template.json": JSON.stringify({ mcpServers: { demo: { command: "./src/server.ts" } } }),
  "src/server.ts": "console.log(1);\n",
};

const MCP_ONLY = { "package.json": PKG, ...MCP_SOURCES };
const MCP = { mcpTemplate: "mcp.template.json" } as const;

const SCRIPT_SOURCES = {
  "src/bin/doctor.ts": "console.log(1);\n",
  "src/skills/hello/greet.ts": "console.log(2);\n",
  "assets/skills/hello/SKILL.md": "Run `node ${CLAUDE_SKILL_DIR}/greet.mjs`.\n",
};

const SCRIPTS = { scripts: { bin: ["src/bin/doctor.ts"], skills: { hello: ["src/skills/hello/greet.ts"] } } };

const entryKey = (config: UserConfig) => Object.keys(config.entry ?? {})[0];

function byKey(configs: ReadonlyArray<UserConfig>, key: string) {
  const config = configs.find((candidate) => entryKey(candidate) === key);

  if (config === undefined) {
    throw new Error(`no config for ${key}`);
  }

  return config;
}

const doneHook = (config: UserConfig | undefined) =>
  typeof config?.hooks === "object" ? config.hooks["build:done"] : undefined;

const claudeCodeSpy = vi.spyOn(rolldownPlugin, "claudeCode");

const EXT_CONTEXT: OutExtensionContext = { options: {}, format: "es" };

const doneContext = () => {
  const logger = { info: vi.fn<(message: string) => void>(), warn: vi.fn<(message: string) => void>() };
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion, quality/no-chained-type-assertions -- a partial test double of tsdown's large build context
  const ctx = { options: { logger } } as unknown as Parameters<TsdownHooks["build:done"]>[0];

  return { logger, ctx };
};

beforeEach(() => {
  claudeCodeSpy.mockClear();
});

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("config generation", () => {
  it("returns one config for one entry", async () => {
    const root = await project(MOD_ONLY);

    const configs = await pluginConfig({ root, ...TEMPLATE });

    expect(configs).toHaveLength(1);
    expect(configs[0]?.entry).toEqual({ "hooks/register": join(root, "src/register.ts") });
  });

  it("returns three configs and emits metadata only for the first", async () => {
    const root = await project(THREE);

    const configs = await pluginConfig({ root, ...TEMPLATE });

    expect(configs.map(entryKey)).toEqual(["hooks/register", "hooks/start", "hooks/stop"]);

    const calls = claudeCodeSpy.mock.calls.map(([options]) => options);

    expect(calls.map((options) => options?.emitMetadata)).toEqual([true, false, false]);

    for (const options of calls) {
      expect(options).toMatchObject({ root, strict: true, ...TEMPLATE });
    }
  });

  it("rejects a project without entries", async () => {
    const root = await project({ "package.json": PKG, "hooks.template.json": JSON.stringify({ hooks: {} }) });

    await expect(pluginConfig({ root, ...TEMPLATE })).rejects.toThrow(
      /\[claude-code\] 1 problem\n {2}error {2}the project defines no mod, command scripts, MCP servers, bin scripts, skill scripts or bundles; nothing to build/,
    );
  });

  it("removes outDir before returning", async () => {
    const root = await project({ ...MOD_ONLY, "plugin/stale.txt": "x" });

    await pluginConfig({ root, ...TEMPLATE });

    await expect(access(join(root, "plugin"))).rejects.toThrow(/ENOENT/);
  });

  it("refuses an outDir that contains the project root", async () => {
    const root = await project(MOD_ONLY);

    await expect(pluginConfig({ root, ...TEMPLATE, outDir: "." })).rejects.toThrow(
      /outDir "\." must not contain the project root/,
    );

    await expect(access(join(root, "package.json"))).resolves.toBeUndefined();
  });

  it("refuses an outDir that holds the sources", async () => {
    const root = await project(MOD_ONLY);

    await expect(pluginConfig({ root, ...TEMPLATE, outDir: "src" })).rejects.toThrow(/must not contain/);

    await expect(access(join(root, "src/register.ts"))).resolves.toBeUndefined();
  });

  it("refuses an outDir that holds a files source", async () => {
    const root = await project({ ...MOD_ONLY, "data/greeting.txt": "hello\n" });

    await expect(
      pluginConfig({ root, ...TEMPLATE, files: { "greeting.txt": "data/greeting.txt" }, outDir: "data" }),
    ).rejects.toThrow(/must not contain/);

    await expect(access(join(root, "data/greeting.txt"))).resolves.toBeUndefined();
  });

  it("refuses an outDir that holds a missing files source", async () => {
    const root = await project({ ...MOD_ONLY, "data/keep.txt": "keep\n" });

    await expect(
      pluginConfig({ root, ...TEMPLATE, files: { "greeting.txt": "data/nope.txt" }, outDir: "data" }),
    ).rejects.toThrow(/must not contain/);

    await expect(access(join(root, "data/keep.txt"))).resolves.toBeUndefined();
  });

  it("refuses an outDir that holds a looped files source", async () => {
    const root = await project({ ...MOD_ONLY, "data/keep.txt": "keep\n" });

    await symlink("loop.txt", join(root, "data/loop.txt"));

    await expect(
      pluginConfig({ root, ...TEMPLATE, files: { "greeting.txt": "data/loop.txt" }, outDir: "data" }),
    ).rejects.toThrow(/must not contain/);

    await expect(access(join(root, "data/keep.txt"))).resolves.toBeUndefined();
  });

  it.each<PresetOptions>([
    { assets: "data/assets" },
    { assets: "data" },
    { assets: "data/nope" },
    { hooksTemplate: "data/hooks.json" },
    { hooksTemplate: "data/nope.json" },
    { mcpTemplate: "data/mcp.json" },
    { mcpTemplate: "data/nope.json" },
  ])("refuses an outDir that holds the assets folder or a template: %j", async (options) => {
    const root = await project({
      "package.json": PKG,
      "src/bin/doctor.ts": "console.log(1);\n",
      "data/keep.txt": "keep\n",
      "data/assets/a.txt": "a\n",
      "data/hooks.json": JSON.stringify({ hooks: {} }),
      "data/mcp.json": JSON.stringify({ mcpServers: {} }),
    });

    await expect(
      pluginConfig({ root, scripts: { bin: ["src/bin/doctor.ts"] }, ...options, outDir: "data" }),
    ).rejects.toThrow(/outDir "data" must not contain the project root or its sources/);

    await expect(access(join(root, "data/keep.txt"))).resolves.toBeUndefined();
  });

  it.each<{ name: string; file: string; options: PresetOptions; outDir: string }>([
    { name: "that is the default assets folder", file: "assets/keep.txt", options: {}, outDir: "assets" },
    { name: "inside the assets folder", file: "assets/skills/s/SKILL.md", options: {}, outDir: "assets/skills" },
    {
      name: "in the project when the root is the assets folder",
      file: "docs/keep.txt",
      options: { assets: "" },
      outDir: "docs",
    },
  ])("refuses an outDir $name", async ({ file, options, outDir }) => {
    const root = await project({ ...MOD_ONLY, [file]: "keep\n" });

    await expect(pluginConfig({ root, ...TEMPLATE, ...options, outDir })).rejects.toThrow(
      `outDir "${outDir}" must not contain the project root or its sources`,
    );

    await expect(access(join(root, file))).resolves.toBeUndefined();
  });

  it("protects the default assets folder when source options are not strings", async () => {
    const root = await project({ ...MOD_ONLY, "assets/keep.txt": "keep\n" });

    const loaded = await rolldownPlugin.loadProject({ root, ...TEMPLATE });

    // oxlint-disable-next-line landmines/no-test-doubles -- the real loadProject throws on non-string options before the guard under test runs
    const loadSpy = vi.spyOn(rolldownPlugin, "loadProject").mockResolvedValueOnce(loaded);

    await expect(
      pluginConfig({
        root,
        outDir: "assets",
        // @ts-expect-error -- a non-string assets folder is the invalid input under test
        assets: 5,
        // @ts-expect-error -- a non-string hooks template is the invalid input under test
        hooksTemplate: 5,
        // @ts-expect-error -- a non-string mcp template is the invalid input under test
        mcpTemplate: 5,
      }),
    ).rejects.toThrow(/outDir "assets" must not contain the project root or its sources/);

    await expect(access(join(root, "assets/keep.txt"))).resolves.toBeUndefined();

    loadSpy.mockRestore();
  });

  it.each<{ name: string; files: Record<string, string>; options: PresetOptions; survivor: string }>([
    {
      name: "an unusable hookTypes path inside outDir",
      files: {
        ...MOD_ONLY,
        "hooks.template.json": JSON.stringify({ mod: "./src/register.ts", hookTypes: "data/types.d.ts", hooks: {} }),
        "data/types.d.ts/keep.txt": "keep\n",
      },
      options: TEMPLATE,
      survivor: "data/types.d.ts/keep.txt",
    },
    {
      name: "a source known only to an unusable template",
      files: {
        "package.json": PKG,
        "templates/x.txt": "x\n",
        "src/bin/doctor.ts": "console.log(1);\n",
        "data/register.ts": "export function register(): void {}\n",
      },
      options: { hooksTemplate: "templates", scripts: { bin: ["src/bin/doctor.ts"] } },
      survivor: "data/register.ts",
    },
  ])("keeps outDir when the project has an error: $name", async ({ files, options, survivor }) => {
    const root = await project(files);

    await expect(pluginConfig({ root, ...options, outDir: "data" })).resolves.not.toHaveLength(0);

    await expect(access(join(root, survivor))).resolves.toBeUndefined();
  });

  it("fails the build and keeps outDir when the project has an error", async () => {
    const root = await project({
      "package.json": PKG,
      "templates/x.txt": "x\n",
      "src/bin/doctor.ts": "console.log(1);\n",
      "data/keep.txt": "keep\n",
    });

    const [config] = await pluginConfig({
      root,
      hooksTemplate: "templates",
      scripts: { bin: ["src/bin/doctor.ts"] },
      outDir: "data",
      validate: false,
    });

    await expect(build({ ...config, config: false, logLevel: "silent" })).rejects.toThrow(
      /\[claude-code\] 1 problem[\s\S]*hooks template "templates" not found or not a file/,
    );

    await expect(access(join(root, "data/keep.txt"))).resolves.toBeUndefined();
  });

  it("an unusable template that is the only source of entries is named in the error", async () => {
    const root = await project({ "package.json": PKG, "templates/x.txt": "x\n" });

    const error: unknown = await pluginConfig({ root, hooksTemplate: "templates" }).then(
      () => undefined,
      (error_: unknown) => error_,
    );

    const message = error instanceof Error ? error.message : "";

    expect(message).toContain("hooks template \"templates\" not found or not a file");
    expect(message).not.toContain("nothing to build");
  });
});

describe("minify matrix", () => {
  it("sets the mod and script values", async () => {
    const root = await project(THREE);

    const configs = await pluginConfig({ root, ...TEMPLATE });

    const shared = {
      format: "esm",
      platform: "node",
      target: "node26",
      outDir: join(root, "plugin"),
      cwd: root,
      clean: false,
      dts: false,
      sourcemap: false,
    };

    const ctx = EXT_CONTEXT;
    const mod = byKey(configs, "hooks/register");

    expect(mod).toMatchObject({
      ...shared,
      minify: { compress: true, mangle: false },
      deps: { neverBundle: [/^claude-code(\/|$)/], alwaysBundle: [/./] },
    });

    expect(mod.outExtensions?.(ctx)).toEqual({ js: ".js" });

    const script = byKey(configs, "hooks/stop");

    expect(script).toMatchObject({ ...shared, minify: true, deps: { neverBundle: [], alwaysBundle: [/./] } });
    expect(script.outExtensions?.(ctx)).toEqual({ js: ".mjs" });
  });
});

describe("shebang", () => {
  it("adds the banner only to scripts without one", async () => {
    const root = await project(THREE);

    const configs = await pluginConfig({ root, ...TEMPLATE });

    expect(byKey(configs, "hooks/stop").banner).toBe("#!/usr/bin/env node");
    expect(byKey(configs, "hooks/start").banner).toBeUndefined();
    expect(byKey(configs, "hooks/register").banner).toBeUndefined();
  });
});

describe("overrides", () => {
  it("keeps alias but not minify or format", async () => {
    const root = await project(MOD_ONLY);

    const [config] = await pluginConfig({
      root,
      ...TEMPLATE,
      overrides: { alias: { a: "b" }, minify: false, format: "cjs" },
    });

    expect(config).toMatchObject({ alias: { a: "b" }, minify: { compress: true, mangle: false }, format: "esm" });
  });

  it("sets nodeProtocol unless overrides change it", async () => {
    const root = await project(MOD_ONLY);

    const [config] = await pluginConfig({ root, ...TEMPLATE });

    expect(config?.nodeProtocol).toBe(true);

    const [overridden] = await pluginConfig({ root, ...TEMPLATE, overrides: { nodeProtocol: false } });

    expect(overridden?.nodeProtocol).toBe(false);
  });
});

describe("final check", () => {
  it("runs exactly once after the last build", async () => {
    vi.stubEnv("PATH", await tempDir());

    const root = await project(THREE);

    const configs = await pluginConfig({ root, ...TEMPLATE });

    const loaded = await rolldownPlugin.loadProject({ root, ...TEMPLATE });

    const outDir = join(root, "plugin");

    await writeValidTree(outDir, loaded);

    const { logger, ctx } = doneContext();

    const scriptModes = async () =>
      Promise.all(
        loaded.entries.filter((entry) => entry.kind === "script").map(async (entry) =>
          (await stat(join(outDir, entry.output))).mode & 0o777
        ),
      );

    for (const config of configs.slice(0, -1)) {
      await expect(doneHook(config)?.(ctx)).resolves.toBeUndefined();

      expect(logger.info).not.toHaveBeenCalled();

      expect(await scriptModes()).toEqual([0o644, 0o644]);
    }

    await expect(doneHook(configs.at(-1))?.(ctx)).resolves.toBeUndefined();

    expect(logger.info).toHaveBeenCalledTimes(1);
    expect(logger.info).toHaveBeenCalledWith("[claude-code] claude not found on PATH; skipping claude plugin validate");

    expect(await scriptModes()).toEqual([0o755, 0o755]);

    await expect(doneHook(configs[0])?.(ctx)).resolves.toBeUndefined();

    expect(logger.info).toHaveBeenCalledTimes(1);
  });
});

describe("mcp", () => {
  it("returns one script config for an MCP-only project", async () => {
    const root = await project(MCP_ONLY);

    const configs = await pluginConfig({ root, ...MCP });

    expect(configs).toHaveLength(1);

    const [config] = configs;

    expect(config).toMatchObject({
      entry: { "mcp/server": join(root, "src/server.ts") },
      minify: true,
      banner: "#!/usr/bin/env node",
      deps: { neverBundle: [], alwaysBundle: [/./] },
      format: "esm",
      platform: "node",
      target: "node26",
    });

    expect(config?.outExtensions?.(EXT_CONTEXT)).toEqual({ js: ".mjs" });

    const calls = claudeCodeSpy.mock.calls.map(([options]) => options);

    expect(calls.map((options) => options?.emitMetadata)).toEqual([true]);

    for (const options of calls) {
      expect(options).toMatchObject({ root, strict: true, ...MCP });
    }
  });

  it("appends MCP configs after the hooks configs", async () => {
    const root = await project({ ...MOD_ONLY, ...MCP_SOURCES });

    const configs = await pluginConfig({ root, ...TEMPLATE, ...MCP });

    expect(configs.map(entryKey)).toEqual(["hooks/register", "mcp/server"]);

    const calls = claudeCodeSpy.mock.calls.map(([options]) => options);

    expect(calls.map((options) => options?.emitMetadata)).toEqual([true, false]);
  });

  it("makes the MCP server executable in the final check", async () => {
    vi.stubEnv("PATH", await tempDir());

    const root = await project(MCP_ONLY);

    const configs = await pluginConfig({ root, ...MCP });

    const loaded = await rolldownPlugin.loadProject({ root, ...MCP });

    const outDir = join(root, "plugin");

    await writeValidTree(outDir, loaded);

    await expect(access(join(outDir, ".mcp.json"))).resolves.toBeUndefined();

    await expect(access(join(outDir, "hooks/hooks.json"))).rejects.toThrow(/ENOENT/);

    const { ctx } = doneContext();

    await expect(doneHook(configs[0])?.(ctx)).resolves.toBeUndefined();

    expect((await stat(join(outDir, "mcp/server.mjs"))).mode & 0o777).toBe(0o755);
  });
});

describe("bin and skill scripts", () => {
  it("returns one config for a project with only bin", async () => {
    const root = await project({ "package.json": PKG, "src/bin/doctor.ts": "console.log(1);\n" });

    const configs = await pluginConfig({ root, scripts: { bin: SCRIPTS.scripts.bin } });

    expect(configs.map(entryKey)).toEqual(["bin/doctor"]);
    expect(configs[0]?.entry).toEqual({ "bin/doctor": join(root, "src/bin/doctor.ts") });
  });

  it("gives bin and skill entries the script config", async () => {
    const root = await project({ "package.json": PKG, ...SCRIPT_SOURCES });

    const configs = await pluginConfig({ root, ...SCRIPTS });

    expect(configs.map(entryKey)).toEqual(["bin/doctor", "skills/hello/greet"]);

    for (const config of configs) {
      expect(config).toMatchObject({
        minify: true,
        banner: "#!/usr/bin/env node",
        deps: { neverBundle: [], alwaysBundle: [/./] },
        format: "esm",
        platform: "node",
        target: "node26",
        outDir: join(root, "plugin"),
      });

      expect(config.outExtensions?.(EXT_CONTEXT)).toEqual({ js: ".mjs" });
    }
  });

  it("forwards strict to claudeCode (true by default)", async () => {
    const root = await project({ "package.json": PKG, ...SCRIPT_SOURCES });

    await pluginConfig({ root, ...SCRIPTS });

    let calls = claudeCodeSpy.mock.calls.map(([options]) => options);

    expect(calls).toHaveLength(2);

    for (const options of calls) {
      expect(options).toMatchObject({ root, strict: true, ...SCRIPTS });
    }

    claudeCodeSpy.mockClear();

    await pluginConfig({ root, ...SCRIPTS, strict: false });

    calls = claudeCodeSpy.mock.calls.map(([options]) => options);

    for (const options of calls) {
      expect(options).toMatchObject({ strict: false });
    }
  });
});

describe("bundles", () => {
  const BUNDLE_SOURCES = {
    "src/bin/one.ts": "console.log(1);\n",
    "src/lib/shared/index.ts": "export const value = 1;\n",
  };

  const BUNDLE_OPTIONS = {
    scripts: { bin: ["src/bin/one.ts"] },
    bundles: { "lib/shared": "src/lib/shared/index.ts" },
  };

  it("gives a bundle its own config after the scripts", async () => {
    const root = await project({ "package.json": PKG, ...BUNDLE_SOURCES });

    const configs = await pluginConfig({
      root,
      ...BUNDLE_OPTIONS,
      overrides: { outputOptions: { comments: true, exports: "named" } },
    });

    expect(configs.map(entryKey)).toEqual(["bin/one", "lib/shared/index"]);

    const bundle = byKey(configs, "lib/shared/index");

    expect(bundle).toMatchObject({
      entry: { "lib/shared/index": join(root, "src/lib/shared/index.ts") },
      minify: true,
      deps: { neverBundle: [], alwaysBundle: [/./] },
      format: "esm",
      platform: "node",
      target: "node26",
      outDir: join(root, "plugin"),
    });

    expect(typeof bundle.outputOptions).toBe("function");

    const merged = typeof bundle.outputOptions === "function"
      ? await bundle.outputOptions({ dir: "plugin" }, "es", { cjsDts: false })
      : undefined;

    expect(merged).toEqual({
      dir: "plugin",
      exports: "named",
      chunkFileNames: "lib/shared/[name]-[hash].mjs",
      comments: false,
    });

    expect(bundle.banner).toBeUndefined();
    expect(bundle.outExtensions?.(EXT_CONTEXT)).toEqual({ js: ".mjs" });

    const script = byKey(configs, "bin/one");

    expect(script.outputOptions).toEqual({ comments: true, exports: "named" });
    expect(script.banner).toBe("#!/usr/bin/env node");

    const calls = claudeCodeSpy.mock.calls.map(([options]) => options);

    expect(calls.map((options) => options?.emitMetadata)).toEqual([true, false]);

    for (const options of calls) {
      expect(options).toMatchObject({ root, strict: true, ...BUNDLE_OPTIONS });
    }
  });

  it("keeps the bundle entry and chunks at 0644 after the final check", async () => {
    vi.stubEnv("PATH", await tempDir());

    const root = await project({ "package.json": PKG, ...BUNDLE_SOURCES });

    const configs = await pluginConfig({ root, ...BUNDLE_OPTIONS });

    const loaded = await rolldownPlugin.loadProject({ root, ...BUNDLE_OPTIONS });

    const outDir = join(root, "plugin");

    await writeValidTree(outDir, loaded);

    const chunk = join(outDir, "lib/shared/heavy-abc123.mjs");

    await writeFile(chunk, "export {};\n");

    await chmod(chunk, 0o644);

    const { ctx } = doneContext();

    for (const config of configs) {
      await expect(doneHook(config)?.(ctx)).resolves.toBeUndefined();
    }

    const mode = async (file: string) => (await stat(join(outDir, file))).mode & 0o777;

    expect(await mode("bin/one.mjs")).toBe(0o755);

    expect(await mode("lib/shared/index.mjs")).toBe(0o644);

    expect(await mode("lib/shared/heavy-abc123.mjs")).toBe(0o644);
  });
});

describe("mod imports", () => {
  it("keeps a claude-code subpath import external in a built mod", async () => {
    const root = await project({
      ...MOD_ONLY,
      "src/register.ts":
        "import { test } from \"claude-code/testing\";\nexport function register(): unknown { return test; }\n",
    });

    const [config] = await pluginConfig({ root, ...TEMPLATE, validate: false });

    await build({ ...config, config: false, logLevel: "silent" });

    await expect(readFile(join(root, "plugin/hooks/register.js"), "utf8")).resolves.toContain("claude-code/testing");
  });
});

const part = (name: string, first: string, second: string) =>
  `export const ${name}: ReadonlyArray<string> = [\n  "${first.repeat(12_500)}",\n  "${second.repeat(12_500)}",\n];\n`;

describe("mod split", () => {
  const SPLIT_ONLY = {
    ...MOD_ONLY,
    "src/part-1.ts": part("PART_1", "a", "b"),
    "src/part-2.ts": part("PART_2", "c", "d"),
    "src/part-3.ts": part("PART_3", "e", "f"),
    "src/register.ts": [
      "import { PART_1 } from \"./part-1.js\";",
      "import { PART_2 } from \"./part-2.js\";",
      "import { PART_3 } from \"./part-3.js\";",
      "export function register(): number {",
      "  return PART_1.length + PART_2.length + PART_3.length;",
      "}",
      "",
    ].join("\n"),
  };

  it("forwards modSplit only to the mod build", async () => {
    const root = await project(THREE);

    await pluginConfig({ root, ...TEMPLATE, modSplit: true });

    const calls = claudeCodeSpy.mock.calls.map(([options]) => options);

    expect(calls.map((options) => options?.modSplit)).toEqual([true, false, false]);
  });

  it("builds a split mod with tsdown", async () => {
    const root = await project(SPLIT_ONLY);

    const [config] = await pluginConfig({ root, ...TEMPLATE, validate: false, modSplit: true });

    await build({ ...config, config: false, logLevel: "silent" });

    const names = await readdir(join(root, "plugin/hooks"));

    expect(names).toContain("register.js");
    expect(names.filter((name) => /^register-part-[\w-]+\.js$/.test(name)).length).toBeGreaterThanOrEqual(1);
  });
});
