import { checkMod } from "@kwitsch/claude-code-plugin-core";
import { chmod, mkdir, mkdtemp, readdir, readFile, realpath, stat, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, dirname, join, relative } from "node:path";
import type { InputOptions, OutputOptions, RolldownWatcherEvent } from "rolldown";
import { rolldown, watch } from "rolldown";
import { describe, expect, it } from "vitest";
import type { ClaudeCodeOptions } from "./claude-code.js";
import { claudeCode } from "./claude-code.js";

async function project(files: Record<string, string>) {
  const root = await realpath(await mkdtemp(join(tmpdir(), "ccp-")));

  for (const [file, content] of Object.entries(files)) {
    await mkdir(dirname(join(root, file)), { recursive: true });

    await writeFile(join(root, file), content);
  }

  return root;
}

async function build(
  root: string,
  options: ClaudeCodeOptions = {},
  input: Record<string, string> = { "hooks/register": "src/register.ts" },
  output: OutputOptions = {},
  extra: InputOptions = {},
) {
  const warnings: Array<string> = [];
  const out = join(root, "out");

  const bundle = await rolldown({
    input: Object.fromEntries(Object.entries(input).map(([name, file]) => [name, join(root, file)])),
    platform: "node",
    external: ["claude-code"],
    ...extra,
    plugins: [claudeCode({ root, ...options })],
    onLog(level, log) {
      if (level === "warn") {
        warnings.push(log.message);
      }
    },
  });

  try {
    await bundle.write({ dir: out, format: "es", entryFileNames: "[name].js", ...output });
  } finally {
    await bundle.close();
  }

  return { out, warnings };
}

type Watcher = ReturnType<typeof watch>;

const nextEnd = (watcher: Watcher) =>
  new Promise<void>((resolveEnd, rejectEnd) => {
    const listener = (event: RolldownWatcherEvent): void => {
      if (event.code === "BUNDLE_END") {
        void event.result.close();
      }

      if (event.code === "ERROR") {
        void event.result.close();

        watcher.off("event", listener);

        rejectEnd(event.error);
      }

      if (event.code === "END") {
        watcher.off("event", listener);

        resolveEnd();
      }
    };

    watcher.on("event", listener);
  });

async function files(dir: string) {
  const dirents = await readdir(dir, { recursive: true, withFileTypes: true });

  return dirents
    .filter((dirent) => dirent.isFile())
    .map((dirent) => relative(dir, join(dirent.parentPath, dirent.name)))
    .sort();
}

const json = (value: unknown) => `${JSON.stringify(value, null, 2)}\n`;

const MOD_FILES = {
  "package.json": JSON.stringify({ name: "demo", version: "1.0.0" }),
  "hooks.template.json": JSON.stringify({ mod: "./src/register.ts", hooks: {} }),
  "src/register.ts": "export function register(): void {}\n",
};

const TEMPLATE: ClaudeCodeOptions = { hooksTemplate: "hooks.template.json" };

const PLAIN_FILES = {
  "package.json": JSON.stringify({ name: "demo", version: "1.0.0" }),
  "src/index.ts": "export const value = 1;\n",
};

const PLAIN_INPUT = { index: "src/index.ts" };

const MCP_FILES = {
  "package.json": JSON.stringify({ name: "demo", version: "1.0.0" }),
  "mcp.template.json": JSON.stringify({ mcpServers: { demo: { command: "./src/server.ts" } } }),
  "src/server.ts": "console.log(1);\n",
};

const MCP_TEMPLATE: ClaudeCodeOptions = { mcpTemplate: "mcp.template.json" };
const MCP_INPUT = { "mcp/server": "src/server.ts" };
const MCP_OUTPUT: OutputOptions = { entryFileNames: "[name].mjs", banner: "#!/usr/bin/env node" };
const MCP_JSON = { mcpServers: { demo: { command: "node", args: ["${CLAUDE_PLUGIN_ROOT}/mcp/server.mjs"] } } };

describe("output", () => {
  it("emits plugin.json, hooks.json and the mod", async () => {
    const root = await project(MOD_FILES);

    const { out, warnings } = await build(root, TEMPLATE);

    expect(warnings).toEqual([]);

    expect(await files(out)).toEqual([".claude-plugin/plugin.json", "hooks/hooks.json", "hooks/register.js"]);

    expect(await readFile(join(out, ".claude-plugin/plugin.json"), "utf8")).toBe(
      json({ name: "demo", version: "1.0.0" }),
    );

    expect(await readFile(join(out, "hooks/hooks.json"), "utf8")).toBe(json({ modules: ["./register.js"], hooks: {} }));
  });

  it("emits no metadata with emitMetadata: false", async () => {
    const root = await project(MOD_FILES);

    const { out } = await build(root, { ...TEMPLATE, emitMetadata: false });

    expect(await files(out)).toEqual(["hooks/register.js"]);
  });

  it("emits only plugin.json without a template", async () => {
    const root = await project(PLAIN_FILES);

    const { out } = await build(root, {}, PLAIN_INPUT);

    expect(await files(out)).toEqual([".claude-plugin/plugin.json", "index.js"]);
  });

  it("writes manifest overrides into plugin.json", async () => {
    const root = await project(PLAIN_FILES);

    const { out } = await build(root, { manifest: { displayName: "X" } }, PLAIN_INPUT);

    expect(JSON.parse(await readFile(join(out, ".claude-plugin/plugin.json"), "utf8"))).toEqual({
      name: "demo",
      version: "1.0.0",
      displayName: "X",
    });
  });
});

describe("assets", () => {
  it("copies nested files and dot-files", async () => {
    const root = await project({
      ...MOD_FILES,
      "assets/skills/hello/SKILL.md": "# Hello\n",
      "assets/.mcp.json": "{}\n",
    });

    const { out } = await build(root, TEMPLATE);

    expect(await readFile(join(out, "skills/hello/SKILL.md"), "utf8")).toBe("# Hello\n");

    expect(await readFile(join(out, ".mcp.json"), "utf8")).toBe("{}\n");
  });

  it("keeps the file mode", async () => {
    const root = await project({ ...MOD_FILES, "assets/run.sh": "#!/bin/sh\n" });

    await chmod(join(root, "assets/run.sh"), 0o755);

    const { out } = await build(root, TEMPLATE);

    expect((await stat(join(out, "run.sh"))).mode & 0o777).toBe(0o755);
  });

  it("accepts a missing default assets folder", async () => {
    const root = await project(MOD_FILES);

    const { warnings } = await build(root, TEMPLATE);

    expect(warnings).toEqual([]);
  });

  it("rejects a missing explicit assets folder", async () => {
    const root = await project(MOD_FILES);

    await expect(build(root, { ...TEMPLATE, assets: "static" })).rejects.toThrow(
      /path-missing\s+static: assets folder "static" not found/,
    );
  });

  it("rejects an asset that collides with hooks/hooks.json", async () => {
    const root = await project({ ...MOD_FILES, "assets/hooks/hooks.json": "{}\n" });

    await expect(build(root, TEMPLATE)).rejects.toThrow(
      /entry-conflict\s+assets\/hooks\/hooks\.json: asset "hooks\/hooks\.json" collides with a generated file/,
    );
  });

  it("copies nothing with emitMetadata: false", async () => {
    const root = await project({ ...MOD_FILES, "assets/readme.txt": "hi\n" });

    const { out } = await build(root, { ...TEMPLATE, emitMetadata: false });

    expect(await files(out)).toEqual(["hooks/register.js"]);
  });
});

describe("output checks", () => {
  it("allows claude-code imports in a mod", async () => {
    const root = await project({
      ...MOD_FILES,
      "src/register.ts": "import { on } from \"claude-code\";\nexport function register(): unknown { return on; }\n",
    });

    const { out } = await build(root, TEMPLATE);

    expect(await files(out)).toContain("hooks/register.js");
  });

  it("rejects a node:* import in a mod", async () => {
    const root = await project({
      ...MOD_FILES,
      "src/register.ts":
        "import { readFileSync } from \"node:fs\";\nexport function register(): unknown { return readFileSync; }\n",
    });

    await expect(build(root, TEMPLATE)).rejects.toThrow(
      /import "node:fs" is not allowed; a mod may import only relative paths, "claude-code" and its subpaths/,
    );
  });

  it("rejects a mod that uses process", async () => {
    const root = await project({
      ...MOD_FILES,
      "src/register.ts": "export function register(): unknown { return process.env.X; }\n",
    });

    await expect(build(root, TEMPLATE)).rejects.toThrow(
      /hooks\/register\.js:\d+: global "process" is not available in a mod.*\[globals\]/,
    );
  });

  it("builds a mod whose only use of process is a typeof guard", async () => {
    const root = await project({
      ...MOD_FILES,
      "src/register.ts": "export function register(): boolean { return typeof process !== \"undefined\"; }\n",
    });

    const { out } = await build(root, TEMPLATE);

    expect(await files(out)).toContain("hooks/register.js");
  });

  it("prints an oversized mod without a line", async () => {
    const root = await project({
      ...MOD_FILES,
      "src/register.ts": `export function register(): string { return "${"a".repeat(70_000)}"; }\n`,
    });

    await expect(build(root, TEMPLATE)).rejects.toThrow(
      /mod-invalid {2}hooks\/register\.js: source is longer than 65536 UTF-16 code units and is not parsed; split the mod into modules \[syntax\]/,
    );
  });

  it("rejects an input that is not an entry of the template", async () => {
    const root = await project({ ...MOD_FILES, "src/other.ts": "export const x = 1;\n" });

    await expect(build(root, TEMPLATE, { "hooks/other": "src/other.ts" })).rejects.toThrow(
      /is not an entry of the hooks template/,
    );
  });

  it("rejects a second chunk", async () => {
    const root = await project({
      ...MOD_FILES,
      "src/register.ts": "export async function register(): Promise<unknown> { return import(\"./lazy.ts\"); }\n",
      "src/lazy.ts": "export const lazy = 1;\n",
    });

    await expect(build(root, TEMPLATE)).rejects.toThrow(/bundle has \d chunks; expected exactly one/);
  });

  it("rejects a wrong file name", async () => {
    const root = await project(MOD_FILES);

    await expect(build(root, TEMPLATE, undefined, { entryFileNames: "[name].mjs" })).rejects.toThrow(
      /file name must be "hooks\/register\.js"/,
    );
  });

  it("prints a mod issue without a line as file, message and rule only", async () => {
    const root = await project(MOD_FILES);

    await expect(build(root, TEMPLATE, undefined, { entryFileNames: "[name].mjs" })).rejects.toThrow(
      /mod-invalid {2}hooks\/register\.mjs: file name must end in "\.js" \[fileName\]/,
    );
  });

  it("rejects a non-es format", async () => {
    const root = await project(MOD_FILES);

    await expect(build(root, TEMPLATE, undefined, { format: "cjs" })).rejects.toThrow(
      /output\.format must be "es", got "cjs"/,
    );
  });

  it("rejects a bare external import in a script with a builtin hint", async () => {
    const root = await project({
      "package.json": JSON.stringify({ name: "demo", version: "1.0.0" }),
      "hooks.template.json": JSON.stringify({
        hooks: { PreToolUse: [{ hooks: [{ type: "command", command: "./src/pre.ts" }] }] },
      }),
      "src/pre.ts": "import { readFileSync } from \"fs\";\nconsole.log(readFileSync);\n",
    });

    await expect(build(root, TEMPLATE, { "hooks/pre": "src/pre.ts" }, MCP_OUTPUT)).rejects.toThrow(
      /import "fs" is not allowed; only node:\* may stay external; "fs" is a Node builtin, import "node:fs" instead \(tsdown option nodeProtocol: true/,
    );
  });

  it("rejects a bare external import in a mod", async () => {
    const root = await project({
      ...MOD_FILES,
      "src/register.ts":
        "import { readFileSync } from \"fs\";\nexport function register(): unknown { return readFileSync; }\n",
    });

    await expect(build(root, TEMPLATE)).rejects.toThrow(
      /import "fs" is not allowed; a mod may import only relative paths, "claude-code" and its subpaths/,
    );
  });

  it("rejects a shebang in a mod", async () => {
    const root = await project({
      ...MOD_FILES,
      "src/register.ts": "#!/usr/bin/env node\nexport function register(): void {}\n",
    });

    await expect(build(root, TEMPLATE)).rejects.toThrow(/a mod must not start with a shebang/);
  });

  it("rejects a script without a shebang", async () => {
    const root = await project({
      "package.json": JSON.stringify({ name: "demo", version: "1.0.0" }),
      "hooks.template.json": JSON.stringify({
        hooks: { PreToolUse: [{ hooks: [{ type: "command", command: "./src/pre.ts" }] }] },
      }),
      "src/pre.ts": "console.log(1);\n",
    });

    await expect(
      build(root, TEMPLATE, { "hooks/pre": "src/pre.ts" }, { entryFileNames: "[name].mjs" }),
    ).rejects.toThrow(/a script must start with a shebang/);
  });
});

describe("error output", () => {
  it("reports two load errors in one message", async () => {
    const root = await project({
      "package.json": JSON.stringify({ name: "claude-code", version: "1.0.0" }),
      "hooks.template.json": JSON.stringify({ mod: "./src/register.ts", hooks: {} }),
      "src/other.ts": "export const x = 1;\n",
    });

    const error: unknown = await build(root, TEMPLATE, { "hooks/other": "src/other.ts" }).then(
      () => undefined,
      (error_: unknown) => error_,
    );

    expect(error).toBeInstanceOf(Error);

    expect(error instanceof Error ? error.message : "").toContain(
      "[claude-code] 2 problems\n"
        + "  error    name-reserved  package.json: name \"claude-code\" is reserved for official Anthropic plugins\n"
        + "  error    path-missing   hooks.template.json: mod \"src/register.ts\" not found",
    );
  });

  it("emits a warning without strict", async () => {
    const root = await project({ ...PLAIN_FILES, "package.json": JSON.stringify({ name: "Demo_Name" }) });

    const { warnings } = await build(root, {}, PLAIN_INPUT);

    expect(warnings).toEqual(["warning  name-invalid  package.json: name \"Demo_Name\" should be kebab-case"]);
  });

  it("fails on a warning with strict", async () => {
    const root = await project({ ...PLAIN_FILES, "package.json": JSON.stringify({ name: "Demo_Name" }) });

    await expect(build(root, { strict: true }, PLAIN_INPUT)).rejects.toThrow(
      /\[claude-code\] 1 problem\n {2}warning {2}name-invalid {2}package\.json: name "Demo_Name" should be kebab-case/,
    );
  });

  it("requires output.dir", async () => {
    const root = await project(PLAIN_FILES);

    await expect(build(root, {}, PLAIN_INPUT, { dir: undefined, file: join(root, "out.js") })).rejects.toThrow(
      /output\.dir is required \(output\.file is not supported\)/,
    );
  });

  it("reports unusable paths as problems instead of a file system error", async () => {
    const root = await project(MOD_FILES);

    await symlink("loop", join(root, "loop"));

    const error: unknown = await build(root, { hooksTemplate: "loop", assets: "a\u0000b" }).then(
      () => undefined,
      (error_: unknown) => error_,
    );

    expect(error instanceof Error ? error.message : "").toContain(
      "[claude-code] 2 problems\n"
        + "  error    path-missing  loop: hooks template \"loop\" not found or not a file\n"
        + "  error    path-missing  a\u0000b: assets folder \"a\u0000b\" not found or not a folder",
    );
  });
});

describe("mcp", () => {
  it("emits .mcp.json and the server with mcpTemplate", async () => {
    const root = await project(MCP_FILES);

    const { out, warnings } = await build(root, MCP_TEMPLATE, MCP_INPUT, MCP_OUTPUT);

    expect(warnings).toEqual([]);

    expect(await files(out)).toEqual([".claude-plugin/plugin.json", ".mcp.json", "mcp/server.mjs"]);

    expect(await readFile(join(out, ".mcp.json"), "utf8")).toBe(json(MCP_JSON));
  });

  it("emits no .mcp.json with emitMetadata: false", async () => {
    const root = await project(MCP_FILES);

    const { out } = await build(root, { ...MCP_TEMPLATE, emitMetadata: false }, MCP_INPUT, MCP_OUTPUT);

    expect(await files(out)).toEqual(["mcp/server.mjs"]);
  });

  it("emits no .mcp.json without mcpTemplate", async () => {
    const root = await project({ ...MOD_FILES, "mcp.template.json": MCP_FILES["mcp.template.json"] ?? "" });

    const { out } = await build(root, TEMPLATE);

    expect(await files(out)).toEqual([".claude-plugin/plugin.json", "hooks/hooks.json", "hooks/register.js"]);
  });

  it("rejects an MCP server chunk without a shebang", async () => {
    const root = await project(MCP_FILES);

    await expect(build(root, MCP_TEMPLATE, MCP_INPUT, { entryFileNames: "[name].mjs" })).rejects.toThrow(
      /a script must start with a shebang/,
    );
  });

  it("builds the MCP output of a source that both templates use", async () => {
    const root = await project({
      ...MCP_FILES,
      "hooks.template.json": JSON.stringify({
        hooks: { Stop: [{ hooks: [{ type: "command", command: "./src/server.ts" }] }] },
      }),
    });

    const { out } = await build(root, { ...TEMPLATE, ...MCP_TEMPLATE }, MCP_INPUT, MCP_OUTPUT);

    expect(await files(out)).toEqual([
      ".claude-plugin/plugin.json",
      ".mcp.json",
      "hooks/hooks.json",
      "mcp/server.mjs",
    ]);
  });
});

describe("bin and skill scripts", () => {
  const SCRIPT_FILES = {
    "package.json": JSON.stringify({ name: "demo", version: "1.0.0" }),
    "src/bin/doctor.ts": "console.log(1);\n",
    "src/skills/hello/greet.ts": "console.log(2);\n",
    "assets/skills/hello/SKILL.md": "Run `node ${CLAUDE_SKILL_DIR}/greet.mjs`.\n",
  };

  const SCRIPTS: ClaudeCodeOptions = {
    scripts: { bin: ["src/bin/doctor.ts"], skills: { hello: ["src/skills/hello/greet.ts"] } },
  };

  const BIN_INPUT = { "bin/doctor": "src/bin/doctor.ts" };
  const SKILL_INPUT = { "skills/hello/greet": "src/skills/hello/greet.ts" };
  const UNUSED = "warning  entry-unused  assets/skills/hello/SKILL.md: \"greet.mjs\" is not named in SKILL.md";

  it("builds chunks under bin/ and skills/<skill>/ that pass the output checks", async () => {
    const root = await project(SCRIPT_FILES);

    const bin = await build(root, SCRIPTS, BIN_INPUT, MCP_OUTPUT);

    const skill = await build(root, { ...SCRIPTS, emitMetadata: false }, SKILL_INPUT, MCP_OUTPUT);

    expect([...bin.warnings, ...skill.warnings]).toEqual([]);

    expect(await files(bin.out)).toEqual([
      ".claude-plugin/plugin.json",
      "bin/doctor.mjs",
      "skills/hello/SKILL.md",
      "skills/hello/greet.mjs",
    ]);

    expect(await readFile(join(bin.out, "bin/doctor.mjs"), "utf8")).toMatch(/^#!\/usr\/bin\/env node\n/);
  });

  it("rejects a wrong file name", async () => {
    const root = await project(SCRIPT_FILES);

    await expect(build(root, SCRIPTS, BIN_INPUT, { ...MCP_OUTPUT, entryFileNames: "[name].js" })).rejects.toThrow(
      /file name must be "bin\/doctor\.mjs"/,
    );
  });

  it("fails on entry-unused with strict", async () => {
    const root = await project({ ...SCRIPT_FILES, "assets/skills/hello/SKILL.md": "Reply with \"hello\".\n" });

    await expect(build(root, { ...SCRIPTS, strict: true }, BIN_INPUT, MCP_OUTPUT)).rejects.toThrow(UNUSED);
  });

  it("only warns on entry-unused without strict", async () => {
    const root = await project({ ...SCRIPT_FILES, "assets/skills/hello/SKILL.md": "Reply with \"hello\".\n" });

    const { out, warnings } = await build(root, { ...SCRIPTS, strict: false }, BIN_INPUT, MCP_OUTPUT);

    expect(warnings).toEqual([UNUSED]);

    expect(await files(out)).toContain("bin/doctor.mjs");
  });
});

describe("watch", () => {
  it("rebuilds .mcp.json when the MCP template changes", async () => {
    const root = await project(MCP_FILES);

    const out = join(root, "out");

    const watcher = watch({
      input: { "mcp/server": join(root, "src/server.ts") },
      platform: "node",
      plugins: [claudeCode({ root, ...MCP_TEMPLATE })],
      output: { dir: out, format: "es", ...MCP_OUTPUT },
    });

    try {
      await nextEnd(watcher);

      expect(JSON.parse(await readFile(join(out, ".mcp.json"), "utf8"))).toEqual(MCP_JSON);

      const docs = { type: "http", url: "https://example.com/mcp" };
      const rebuilt = nextEnd(watcher);

      await writeFile(
        join(root, "mcp.template.json"),
        JSON.stringify({ mcpServers: { demo: { command: "./src/server.ts" }, docs } }),
      );

      await rebuilt;

      expect(JSON.parse(await readFile(join(out, ".mcp.json"), "utf8"))).toEqual({
        mcpServers: { ...MCP_JSON.mcpServers, docs },
      });
    } finally {
      await watcher.close();
    }
  });

  it("copies a files source again when it changes", async () => {
    const root = await project({ ...PLAIN_FILES, "data/greeting.txt": "hello\n" });

    const out = join(root, "out");

    const watcher = watch({
      input: { index: join(root, "src/index.ts") },
      platform: "node",
      plugins: [claudeCode({ root, files: { "greeting.txt": "data/greeting.txt" } })],
      output: { dir: out, format: "es", entryFileNames: "[name].js" },
    });

    try {
      await nextEnd(watcher);

      expect(await readFile(join(out, "greeting.txt"), "utf8")).toBe("hello\n");

      const rebuilt = nextEnd(watcher);

      await writeFile(join(root, "data/greeting.txt"), "hi again\n");

      await rebuilt;

      expect(await readFile(join(out, "greeting.txt"), "utf8")).toBe("hi again\n");
    } finally {
      await watcher.close();
    }
  });
});

describe("bundle builds", () => {
  const SHARED_INDEX = "import { readFileSync } from \"node:fs\";\n"
    + "export const read = (): unknown => readFileSync;\n"
    + "export async function loadHeavy(): Promise<string> { return (await import(\"./heavy.js\")).heavy(); }\n";

  const BUNDLE_FILES = {
    "package.json": JSON.stringify({ name: "demo", version: "1.0.0" }),
    "src/lib/shared/index.ts": SHARED_INDEX,
    "src/lib/shared/heavy.ts": "export function heavy(): string { return \"heavy\"; }\n",
  };

  const BUNDLES: ClaudeCodeOptions = { bundles: { "lib/shared": "src/lib/shared/index.ts" } };
  const BUNDLE_INPUT = { "lib/shared/index": "src/lib/shared/index.ts" };
  const BUNDLE_OUTPUT: OutputOptions = { entryFileNames: "[name].mjs", chunkFileNames: "lib/shared/[name]-[hash].mjs" };

  it("builds the entry and a lazily loaded chunk inside the bundle folder", async () => {
    const root = await project(BUNDLE_FILES);

    const { out, warnings } = await build(root, BUNDLES, BUNDLE_INPUT, BUNDLE_OUTPUT);

    expect(warnings).toEqual([]);

    const names = await files(out);

    expect(names).toContain("lib/shared/index.mjs");
    expect(names.filter((name) => /^lib\/shared\/heavy-[\w-]+\.mjs$/.test(name))).toHaveLength(1);
  });

  it("rejects a chunk outside the bundle folder", async () => {
    const root = await project(BUNDLE_FILES);

    await expect(
      build(root, BUNDLES, BUNDLE_INPUT, { ...BUNDLE_OUTPUT, chunkFileNames: "[name]-[hash].mjs" }),
    ).rejects.toThrow(/chunk must lie in "lib\/shared\/" and end in "\.mjs"/);
  });

  it("rejects an external npm import", async () => {
    const root = await project({
      ...BUNDLE_FILES,
      "src/lib/shared/index.ts": "import { on } from \"claude-code\";\nexport const value = on;\n",
    });

    await expect(build(root, BUNDLES, BUNDLE_INPUT, BUNDLE_OUTPUT)).rejects.toThrow(
      /import "claude-code" is not allowed; only node:\* and chunks of this bundle may stay external/,
    );
  });

  it("rejects a shebang", async () => {
    const root = await project(BUNDLE_FILES);

    await expect(
      build(root, BUNDLES, BUNDLE_INPUT, { ...BUNDLE_OUTPUT, banner: "#!/usr/bin/env node" }),
    ).rejects.toThrow(/a bundle must not start with a shebang/);
  });

  it("rejects a non-es format", async () => {
    const root = await project({ ...BUNDLE_FILES, "src/lib/shared/index.ts": "export const value = 1;\n" });

    await expect(build(root, BUNDLES, BUNDLE_INPUT, { ...BUNDLE_OUTPUT, format: "cjs" })).rejects.toThrow(
      /output\.format must be "es", got "cjs"/,
    );
  });
});

describe("bundle imports", () => {
  const PKG = JSON.stringify({ name: "demo", version: "1.0.0" });
  const SHARED = "export const greeting = (): string => \"hello\";\n";
  const LIB = { bundles: { "lib/shared": "src/lib/shared/index.ts" } } as const;
  const BIN: ClaudeCodeOptions = { ...LIB, scripts: { bin: ["src/bin/one.ts"] } };
  const BIN_INPUT = { "bin/one": "src/bin/one.ts" };
  const ONE = "import { greeting } from \"../lib/shared/index.js\";\nconsole.log(greeting());\n";

  const BIN_FILES = {
    "package.json": PKG,
    "src/lib/shared/index.ts": SHARED,
    "src/bin/one.ts": ONE,
  };

  it("rewrites the import of a sibling folder and passes the script checks", async () => {
    const root = await project(BIN_FILES);

    const { out, warnings } = await build(root, BIN, BIN_INPUT, MCP_OUTPUT);

    expect(warnings).toEqual([]);

    const code = await readFile(join(out, "bin/one.mjs"), "utf8");

    expect(code).toContain("\"../lib/shared/index.mjs\"");
    expect(code).not.toContain("hello");
  });

  it("rewrites an import at the same depth", async () => {
    const root = await project({
      ...MCP_FILES,
      "src/vendor/index.ts": SHARED,
      "src/server.ts": "import { greeting } from \"./vendor/index.js\";\nconsole.log(greeting());\n",
    });

    const { out } = await build(
      root,
      { ...MCP_TEMPLATE, bundles: { "mcp/vendor": "src/vendor/index.ts" } },
      MCP_INPUT,
      MCP_OUTPUT,
    );

    expect(await readFile(join(out, "mcp/server.mjs"), "utf8")).toContain("\"./vendor/index.mjs\"");
  });

  it("rewrites an import from a deeper output", async () => {
    const root = await project({
      "package.json": PKG,
      "src/lib/shared/index.ts": SHARED,
      "src/skills/a/x.ts": "import { greeting } from \"../../lib/shared/index.js\";\nconsole.log(greeting());\n",
      "assets/skills/a/SKILL.md": "Run `node ${CLAUDE_SKILL_DIR}/x.mjs`.\n",
    });

    const { out } = await build(
      root,
      { ...LIB, scripts: { skills: { a: ["src/skills/a/x.ts"] } } },
      { "skills/a/x": "src/skills/a/x.ts" },
      MCP_OUTPUT,
    );

    expect(await readFile(join(out, "skills/a/x.mjs"), "utf8")).toContain("\"../../lib/shared/index.mjs\"");
  });

  it("rewrites an import through an alias", async () => {
    const root = await project({
      ...BIN_FILES,
      "src/bin/one.ts": "import { greeting } from \"@shared\";\nconsole.log(greeting());\n",
    });

    const { out } = await build(root, BIN, BIN_INPUT, MCP_OUTPUT, {
      resolve: { alias: { "@shared": join(root, "src/lib/shared/index.ts") } },
    });

    expect(await readFile(join(out, "bin/one.mjs"), "utf8")).toContain("\"../lib/shared/index.mjs\"");
  });

  it("rewrites a dynamic import", async () => {
    const root = await project({
      ...BIN_FILES,
      "src/bin/one.ts": "const shared = await import(\"../lib/shared/index.js\");\nconsole.log(shared.greeting());\n",
    });

    const { out } = await build(root, BIN, BIN_INPUT, MCP_OUTPUT);

    expect(await readFile(join(out, "bin/one.mjs"), "utf8")).toContain("../lib/shared/index.mjs");
  });

  it("rejects an import of another file in the bundle source folder", async () => {
    const root = await project({
      ...BIN_FILES,
      "src/lib/shared/helper.ts": "export const helper = 1;\n",
      "src/bin/one.ts": "import { helper } from \"../lib/shared/helper.js\";\nconsole.log(helper);\n",
    });

    await expect(build(root, BIN, BIN_INPUT, MCP_OUTPUT)).rejects.toThrow(
      /import "\.\.\/lib\/shared\/helper\.js" points into bundle folder of "src\/lib\/shared\/index\.ts"; import "src\/lib\/shared\/index\.ts" instead/,
    );
  });

  it("rejects a mod that imports a bundle", async () => {
    const root = await project({
      ...MOD_FILES,
      "src/lib/shared/index.ts": SHARED,
      "src/register.ts":
        "import { greeting } from \"./lib/shared/index.js\";\nexport function register(): unknown { return greeting; }\n",
    });

    await expect(build(root, { ...TEMPLATE, ...LIB })).rejects.toThrow(
      /import "\.\.\/lib\/shared\/index\.mjs" is not allowed; a mod must not import a bundle or another file/,
    );
  });

  it("rejects another relative external import in a script", async () => {
    const root = await project({ ...BIN_FILES, "src/bin/one.ts": "import \"./other.mjs\";\nconsole.log(1);\n" });

    await expect(
      build(root, BIN, BIN_INPUT, MCP_OUTPUT, { external: ["claude-code", "./other.mjs"] }),
    ).rejects.toThrow(/import ".*other\.mjs" is not allowed; only node:\* and bundle entries may stay external/);
  });
});

describe("files", () => {
  it("copies a files source with mode 0644 whatever the source mode", async () => {
    const root = await project({ ...PLAIN_FILES, "data/tool.sh": "#!/bin/sh\n", "data/plain.txt": "x\n" });

    await chmod(join(root, "data/tool.sh"), 0o755);

    await chmod(join(root, "data/plain.txt"), 0o664);

    const { out, warnings } = await build(
      root,
      { files: { "lib/tool.sh": "data/tool.sh", "lib/plain.txt": "data/plain.txt" } },
      PLAIN_INPUT,
    );

    expect(warnings).toEqual([]);

    expect(await readFile(join(out, "lib/tool.sh"), "utf8")).toBe("#!/bin/sh\n");

    expect((await stat(join(out, "lib/tool.sh"))).mode & 0o777).toBe(0o644);

    expect((await stat(join(out, "lib/plain.txt"))).mode & 0o777).toBe(0o644);
  });

  it("copies nothing with emitMetadata: false", async () => {
    const root = await project({ ...PLAIN_FILES, "data/greeting.txt": "hello\n" });

    const { out } = await build(
      root,
      { files: { "greeting.txt": "data/greeting.txt" }, emitMetadata: false },
      PLAIN_INPUT,
    );

    expect(await files(out)).toEqual(["index.js"]);
  });
});

const part = (name: string, first: string, second: string) =>
  `export const ${name}: ReadonlyArray<string> = [\n  "${first.repeat(12_500)}",\n  "${second.repeat(12_500)}",\n];\n`;

const isPart = (name: string) => /^hooks\/register-part-[\w-]+\.js$/.test(name);

describe("mod split", () => {
  const MARKER = "part chunk evaluated";

  const MARKER_SOURCE = `export function partMarker(): string {\n  return "${MARKER}";\n}\n`;

  const REGISTER = [
    "import { PART_1, partMarker } from \"./part-1.js\";",
    "import { PART_2 } from \"./part-2.js\";",
    "import { PART_3 } from \"./part-3.js\";",
    "export function register(): string {",
    "  return partMarker() + String(PART_1.length + PART_2.length + PART_3.length);",
    "}",
    "",
  ].join("\n");

  const SPLIT_FILES = {
    ...MOD_FILES,
    "src/part-1.ts": `${part("PART_1", "a", "b")}${MARKER_SOURCE}`,
    "src/part-2.ts": part("PART_2", "c", "d"),
    "src/part-3.ts": part("PART_3", "e", "f"),
    "src/register.ts": REGISTER,
  };

  const SPLIT: ClaudeCodeOptions = { ...TEMPLATE, modSplit: true };

  it("rejects the oversized mod without modSplit", async () => {
    const root = await project(SPLIT_FILES);

    await expect(build(root, TEMPLATE)).rejects.toThrow(/source is longer than 65536 UTF-16 code units/);
  });

  it("splits the oversized mod into checked part chunks of its folder", async () => {
    const root = await project(SPLIT_FILES);

    const { out, warnings } = await build(root, SPLIT);

    expect(warnings).toEqual([]);

    const names = await files(out);
    const parts = names.filter(isPart);

    expect(names).toContain("hooks/register.js");
    expect(parts.length).toBeGreaterThanOrEqual(1);

    const read = async (name: string) => readFile(join(out, name), "utf8");
    const main = await read("hooks/register.js");
    const codes = await Promise.all(parts.map(async (name) => ({ name, code: await read(name) })));
    const emitted = await Promise.all(names.filter((name) => name.endsWith(".js")).map(read));

    for (const code of emitted) {
      expect(code.length).toBeLessThanOrEqual(65_536);
    }

    expect(checkMod(main, "hooks/register.js", { rules: { globals: true } })).toEqual({ issues: [] });

    for (const { name, code } of codes) {
      expect(checkMod(code, name, { rules: { globals: true, register: false } })).toEqual({ issues: [] });
    }

    expect(main).not.toContain(MARKER);

    const marked = codes.filter(({ code }) => code.includes(MARKER));

    expect(marked).toHaveLength(1);
    expect(main).toContain(`"./${basename(marked[0]?.name ?? "missing")}"`);
  });

  it("still rejects a single module above the limit", async () => {
    const root = await project({
      ...MOD_FILES,
      "src/big.ts": `export function big(): string {\n  return "${"a".repeat(70_000)}";\n}\n`,
      "src/register.ts": "import { big } from \"./big.js\";\nexport function register(): string { return big(); }\n",
    });

    await expect(build(root, SPLIT)).rejects.toThrow(/longer than 65536 UTF-16 code units/);
  });

  it("builds a mod with a dynamic import", async () => {
    const root = await project({
      ...MOD_FILES,
      "src/register.ts": "export async function register(): Promise<unknown> { return import(\"./lazy.ts\"); }\n",
      "src/lazy.ts": "export const lazy = 1;\n",
    });

    const { out } = await build(root, SPLIT);

    const scripts = (await files(out)).filter((name) => name.endsWith(".js"));

    expect(scripts).toContain("hooks/register.js");
    expect(scripts.length).toBeGreaterThanOrEqual(2);
    expect(scripts.every((name) => name.startsWith("hooks/"))).toBe(true);
  });

  it("keeps exactly one chunk for a script entry", async () => {
    const root = await project({
      "package.json": JSON.stringify({ name: "demo", version: "1.0.0" }),
      "hooks.template.json": JSON.stringify({
        hooks: { PreToolUse: [{ hooks: [{ type: "command", command: "./src/pre.ts" }] }] },
      }),
      "src/pre.ts": "const lazy = await import(\"./lazy.ts\");\nconsole.log(lazy);\n",
      "src/lazy.ts": "export const lazy = 1;\n",
    });

    await expect(build(root, SPLIT, { "hooks/pre": "src/pre.ts" }, MCP_OUTPUT)).rejects.toThrow(
      /bundle has \d chunks; expected exactly one/,
    );
  });

  it("names the codeSplitting group of a split mod, so rolldown reports no unnamed function group", async () => {
    const root = await project(SPLIT_FILES);
    let group: unknown;

    const output: OutputOptions = {
      plugins: [{
        name: "capture",
        outputOptions: (outputOptions) => {
          const { codeSplitting } = outputOptions;

          group = typeof codeSplitting === "object" ? codeSplitting.groups?.[0] : undefined;

          return null;
        },
      }],
    };

    await build(root, SPLIT, undefined, output);

    expect(group).toMatchObject({ debugName: expect.any(String) });
  });

  it("rejects a part chunk outside the mod folder", async () => {
    const root = await project(SPLIT_FILES);

    const output: OutputOptions = {
      plugins: [{
        name: "rename",
        outputOptions: (outputOptions) => ({ ...outputOptions, chunkFileNames: "[name]-[hash].js" }),
      }],
    };

    await expect(build(root, SPLIT, undefined, output)).rejects.toThrow(
      /chunk must lie in "hooks\/" and end in "\.js"/,
    );
  });

  it("keeps the register rule on the main file of a split mod", async () => {
    const root = await project({
      ...SPLIT_FILES,
      "src/register.ts":
        "import { PART_1, partMarker } from \"./part-1.js\";\nexport function other(): string { return partMarker() + String(PART_1.length); }\n",
    });

    const error: unknown = await build(root, SPLIT).then(
      () => undefined,
      (error_: unknown) => error_,
    );

    const message = error instanceof Error ? error.message : "";

    expect(message).toMatch(/hooks\/register\.js(:\d+)?: no export named register/);
    expect(message).not.toMatch(/register-part-[\w-]+\.js(:\d+)?: no export named register/);
  });
});
