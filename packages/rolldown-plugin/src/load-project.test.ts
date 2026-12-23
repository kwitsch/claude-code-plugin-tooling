import type { PackageJson } from "@kwitsch/claude-code-plugin-core";
import { mkdir, mkdtemp, realpath, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { describe, expect, it } from "vitest";
import type { ProjectOptions } from "./load-project.js";
import { loadProject } from "./load-project.js";

async function project(files: Record<string, string>) {
  const root = await realpath(await mkdtemp(join(tmpdir(), "ccp-")));

  for (const [file, content] of Object.entries(files)) {
    await mkdir(dirname(join(root, file)), { recursive: true });

    await writeFile(join(root, file), content);
  }

  return root;
}

const pkg = (fields: Partial<PackageJson> = {}) => JSON.stringify({ name: "demo", version: "1.0.0", ...fields });

const conflict = (rel: string) => ({
  severity: "error",
  code: "entry-conflict",
  message: `asset "${rel}" collides with a generated file`,
  file: `assets/${rel}`,
});

interface McpToolHook {
  readonly type: string;
  readonly server: string;
  readonly tool: string;
  readonly input?: Record<string, number>;
}

const template = (hookTypes: string | undefined, hook: McpToolHook) => {
  const body = { hooks: { PreToolUse: [{ hooks: [hook] }] } };

  return JSON.stringify(hookTypes === undefined ? body : { hookTypes, ...body });
};

const stale = (message: string, file = "hooks.template.json") => ({
  severity: "error",
  code: "hook-types-stale",
  message,
  path: ["hookTypes"],
  file,
});

describe("loadProject", () => {
  it("reads only package.json when there is no template and no assets folder", async () => {
    const root = await project({ "package.json": pkg({ description: "Demo" }) });

    expect(await loadProject({ root })).toEqual({
      manifest: { name: "demo", version: "1.0.0", description: "Demo" },
      hooksJson: undefined,
      entries: [],
      root,
      assetsDir: join(root, "assets"),
      assets: [],
      files: [],
      issues: [],
    });
  });

  it("resolves entries against the template directory", async () => {
    const root = await project({
      "package.json": pkg(),
      "hooks/template.json": JSON.stringify({
        mod: "../src/register.ts",
        hooks: { PreToolUse: [{ hooks: [{ type: "command", command: "../src/pre.ts" }] }] },
      }),
      "src/register.ts": "export function register(): void {}\n",
      "src/pre.ts": "#!/usr/bin/env node\n",
    });

    const result = await loadProject({ root, hooksTemplate: "hooks/template.json" });

    expect(result.issues).toEqual([]);

    expect(result.entries).toEqual([
      {
        kind: "mod",
        source: "../src/register.ts",
        output: "hooks/register.js",
        sourcePath: join(root, "src/register.ts"),
      },
      { kind: "script", source: "../src/pre.ts", output: "hooks/pre.mjs", sourcePath: join(root, "src/pre.ts") },
    ]);

    expect(result.hooksJson).toEqual({
      modules: ["./register.js"],
      hooks: {
        PreToolUse: [{
          hooks: [{ type: "command", command: "node", args: ["${CLAUDE_PLUGIN_ROOT}/hooks/pre.mjs"] }],
        }],
      },
    });
  });

  it("throws when package.json is missing", async () => {
    const root = await project({});

    await expect(loadProject({ root })).rejects.toThrow(/cannot read .*package\.json/);
  });

  it("throws when package.json is not JSON", async () => {
    const root = await project({ "package.json": "{" });

    await expect(loadProject({ root })).rejects.toThrow(/cannot read .*package\.json/);
  });

  it("reports a missing template as path-missing", async () => {
    const root = await project({ "package.json": pkg() });

    const result = await loadProject({ root, hooksTemplate: "hooks.template.json" });

    expect(result.hooksJson).toBeUndefined();
    expect(result.entries).toEqual([]);

    expect(result.issues).toEqual([{
      severity: "error",
      code: "path-missing",
      message: "hooks template \"hooks.template.json\" not found",
      file: "hooks.template.json",
    }]);
  });

  it("reports a non-JSON template as template-invalid", async () => {
    const root = await project({ "package.json": pkg(), "hooks.template.json": "{" });

    const result = await loadProject({ root, hooksTemplate: "hooks.template.json" });

    expect(result.hooksJson).toBeUndefined();
    expect(result.issues).toHaveLength(1);

    expect(result.issues[0]).toMatchObject({
      severity: "error",
      code: "template-invalid",
      file: "hooks.template.json",
    });

    expect(result.issues[0]?.message).toMatch(/^hooks template is not valid JSON: /);
  });

  it("reports a missing entry source as path-missing and still returns the entry", async () => {
    const root = await project({
      "package.json": pkg(),
      "hooks.template.json": JSON.stringify({ mod: "./register.ts" }),
    });

    const result = await loadProject({ root, hooksTemplate: "hooks.template.json" });

    expect(result.entries).toHaveLength(1);

    expect(result.issues).toEqual([{
      severity: "error",
      code: "path-missing",
      message: "mod \"register.ts\" not found",
      file: "hooks.template.json",
    }]);
  });

  it("sets Issue.file for manifest and template issues", async () => {
    const root = await project({
      "package.json": pkg({ name: "claude-code" }),
      "hooks.template.json": JSON.stringify({ mod: "register.js" }),
    });

    const result = await loadProject({ root, hooksTemplate: "hooks.template.json" });

    expect(result.manifest).toEqual({ name: "claude-code", version: "1.0.0" });

    expect(result.issues).toEqual([
      {
        severity: "error",
        code: "name-reserved",
        message: "name \"claude-code\" is reserved for official Anthropic plugins",
        path: ["name"],
        file: "package.json",
      },
      expect.objectContaining({ code: "template-invalid", path: ["mod"], file: "hooks.template.json" }),
    ]);
  });

  const MCP_TEMPLATE = JSON.stringify({ mcpServers: { demo: { command: "./src/server.ts" } } });
  const SERVER = "#!/usr/bin/env node\n";

  it("loads only an MCP template", async () => {
    const root = await project({ "package.json": pkg(), "mcp.template.json": MCP_TEMPLATE, "src/server.ts": SERVER });

    const result = await loadProject({ root, mcpTemplate: "mcp.template.json" });

    expect(result.issues).toEqual([]);
    expect(result.hooksJson).toBeUndefined();

    expect(result.mcpJson).toEqual({
      mcpServers: { demo: { command: "node", args: ["${CLAUDE_PLUGIN_ROOT}/mcp/server.mjs"] } },
    });

    expect(result.entries).toEqual([
      { kind: "script", source: "src/server.ts", output: "mcp/server.mjs", sourcePath: join(root, "src/server.ts") },
    ]);
  });

  it("orders hook entries before MCP entries", async () => {
    const root = await project({
      "package.json": pkg(),
      "hooks.template.json": JSON.stringify({ mod: "./src/register.ts", hooks: {} }),
      "mcp.template.json": MCP_TEMPLATE,
      "src/register.ts": "export function register(): void {}\n",
      "src/server.ts": SERVER,
    });

    const result = await loadProject({ root, hooksTemplate: "hooks.template.json", mcpTemplate: "mcp.template.json" });

    expect(result.issues).toEqual([]);
    expect(result.entries.map((entry) => entry.output)).toEqual(["hooks/register.js", "mcp/server.mjs"]);
  });

  it("reports a missing MCP template as path-missing", async () => {
    const root = await project({ "package.json": pkg() });

    const result = await loadProject({ root, mcpTemplate: "mcp.template.json" });

    expect(result.mcpJson).toBeUndefined();
    expect(result.entries).toEqual([]);

    expect(result.issues).toEqual([{
      severity: "error",
      code: "path-missing",
      message: "mcp template \"mcp.template.json\" not found",
      file: "mcp.template.json",
    }]);
  });

  it("reports a non-JSON MCP template as template-invalid", async () => {
    const root = await project({ "package.json": pkg(), "mcp.template.json": "{" });

    const result = await loadProject({ root, mcpTemplate: "mcp.template.json" });

    expect(result.mcpJson).toBeUndefined();
    expect(result.issues).toHaveLength(1);
    expect(result.issues[0]).toMatchObject({ severity: "error", code: "template-invalid", file: "mcp.template.json" });
    expect(result.issues[0]?.message).toMatch(/^mcp template is not valid JSON: /);
  });

  it("reports a missing MCP server source as path-missing", async () => {
    const root = await project({ "package.json": pkg(), "mcp.template.json": MCP_TEMPLATE });

    const result = await loadProject({ root, mcpTemplate: "mcp.template.json" });

    expect(result.entries).toHaveLength(1);

    expect(result.issues).toEqual([{
      severity: "error",
      code: "path-missing",
      message: "script \"src/server.ts\" not found",
      file: "mcp.template.json",
    }]);
  });

  it("resolves MCP sources against the MCP template directory", async () => {
    const root = await project({
      "package.json": pkg(),
      "config/mcp.json": JSON.stringify({ mcpServers: { demo: { command: "../src/server.ts" } } }),
      "src/server.ts": SERVER,
    });

    const result = await loadProject({ root, mcpTemplate: "config/mcp.json" });

    expect(result.issues).toEqual([]);

    expect(result.entries).toEqual([
      { kind: "script", source: "../src/server.ts", output: "mcp/server.mjs", sourcePath: join(root, "src/server.ts") },
    ]);
  });
});

describe("loadProject assets", () => {
  it("lists nested files and dot-files sorted with / and skips empty directories", async () => {
    const root = await project({
      "package.json": pkg(),
      "assets/skills/hello/SKILL.md": "# Hello\n",
      "assets/.mcp.json": "{}\n",
      "assets/b.txt": "b\n",
    });

    await mkdir(join(root, "assets/empty"));

    const result = await loadProject({ root });

    expect(result.assets).toEqual([".mcp.json", "b.txt", "skills/hello/SKILL.md"]);
    expect(result.issues).toEqual([]);
  });

  it("reports an explicit missing assets folder as path-missing", async () => {
    const root = await project({ "package.json": pkg() });

    const result = await loadProject({ root, assets: "static" });

    expect(result.assets).toEqual([]);

    expect(result.issues).toEqual([{
      severity: "error",
      code: "path-missing",
      message: "assets folder \"static\" not found",
      file: "static",
    }]);
  });

  it("reports assets that collide with generated files as entry-conflict", async () => {
    const root = await project({
      "package.json": pkg(),
      "hooks.template.json": JSON.stringify({ mod: "./register.ts", hooks: {} }),
      "register.ts": "export function register(): void {}\n",
      "assets/.claude-plugin/plugin.json": "{}\n",
      "assets/hooks/hooks.json": "{}\n",
      "assets/hooks/register.js": "\n",
    });

    const result = await loadProject({ root, hooksTemplate: "hooks.template.json" });

    expect(result.issues).toEqual([
      conflict(".claude-plugin/plugin.json"),
      conflict("hooks/hooks.json"),
      conflict("hooks/register.js"),
    ]);
  });

  it("allows a hand-written hooks/hooks.json asset without a template", async () => {
    const root = await project({ "package.json": pkg(), "assets/hooks/hooks.json": "{}\n" });

    const result = await loadProject({ root });

    expect(result.assets).toEqual(["hooks/hooks.json"]);
    expect(result.issues).toEqual([]);
  });

  it("reports assets/.mcp.json as entry-conflict with an MCP template", async () => {
    const root = await project({
      "package.json": pkg(),
      "mcp.template.json": JSON.stringify({ mcpServers: { demo: { type: "http", url: "https://example.com/mcp" } } }),
      "assets/.mcp.json": "{}\n",
    });

    const result = await loadProject({ root, mcpTemplate: "mcp.template.json" });

    expect(result.issues).toEqual([{
      severity: "error",
      code: "entry-conflict",
      message: "asset \".mcp.json\" collides with a generated file",
      file: "assets/.mcp.json",
    }]);
  });

  it("allows a hand-written .mcp.json asset without an MCP template", async () => {
    const root = await project({ "package.json": pkg(), "assets/.mcp.json": "{}\n" });

    const result = await loadProject({ root });

    expect(result.assets).toEqual([".mcp.json"]);
    expect(result.issues).toEqual([]);
  });

  it("skips symlinks with a path-invalid warning", async () => {
    const root = await project({ "package.json": pkg(), "assets/real.txt": "real\n" });

    await symlink("real.txt", join(root, "assets/link.txt"));

    const result = await loadProject({ root });

    expect(result.assets).toEqual(["real.txt"]);

    expect(result.issues).toEqual([{
      severity: "warning",
      code: "path-invalid",
      message: "symlink \"link.txt\" is not copied",
      file: "assets/link.txt",
    }]);
  });
});

describe("loadProject scripts", () => {
  const DOCTOR = "console.log(1);\n";
  const GREET = "console.log(2);\n";
  const SKILL_MD = "---\nname: hello\ndescription: Hello.\n---\n\nRun `node ${CLAUDE_SKILL_DIR}/greet.mjs`.\n";
  const SCRIPTS = { bin: ["src/bin/doctor.ts"], skills: { hello: ["src/skills/hello/greet.ts"] } };

  const SCRIPT_FILES = {
    "package.json": pkg(),
    "src/bin/doctor.ts": DOCTOR,
    "src/skills/hello/greet.ts": GREET,
    "assets/skills/hello/SKILL.md": SKILL_MD,
  };

  it("appends bin and skill entries after the hooks and MCP entries", async () => {
    const root = await project({
      ...SCRIPT_FILES,
      "hooks.template.json": JSON.stringify({ mod: "./src/register.ts", hooks: {} }),
      "mcp.template.json": JSON.stringify({ mcpServers: { demo: { command: "./src/server.ts" } } }),
      "src/register.ts": "export function register(): void {}\n",
      "src/server.ts": "#!/usr/bin/env node\n",
    });

    const result = await loadProject({
      root,
      hooksTemplate: "hooks.template.json",
      mcpTemplate: "mcp.template.json",
      scripts: SCRIPTS,
    });

    expect(result.issues).toEqual([]);

    expect(result.entries.map((entry) => entry.output)).toEqual([
      "hooks/register.js",
      "mcp/server.mjs",
      "bin/doctor.mjs",
      "skills/hello/greet.mjs",
    ]);
  });

  it("resolves script sources against the project root, not a template", async () => {
    const root = await project({
      ...SCRIPT_FILES,
      "config/mcp.json": JSON.stringify({ mcpServers: { demo: { command: "../src/server.ts" } } }),
      "src/server.ts": "#!/usr/bin/env node\n",
    });

    const result = await loadProject({ root, mcpTemplate: "config/mcp.json", scripts: SCRIPTS });

    expect(result.issues).toEqual([]);

    expect(result.entries).toEqual([
      { kind: "script", source: "../src/server.ts", output: "mcp/server.mjs", sourcePath: join(root, "src/server.ts") },
      {
        kind: "script",
        source: "src/bin/doctor.ts",
        output: "bin/doctor.mjs",
        sourcePath: join(root, "src/bin/doctor.ts"),
      },
      {
        kind: "script",
        source: "src/skills/hello/greet.ts",
        output: "skills/hello/greet.mjs",
        sourcePath: join(root, "src/skills/hello/greet.ts"),
      },
    ]);
  });

  it("reports a missing script source as path-missing without file and keeps the entry", async () => {
    const root = await project({ "package.json": pkg() });

    const result = await loadProject({ root, scripts: { bin: SCRIPTS.bin } });

    expect(result.entries).toHaveLength(1);

    expect(result.issues).toEqual([{
      severity: "error",
      code: "path-missing",
      message: "script \"src/bin/doctor.ts\" not found",
    }]);
  });

  it("passes core issues through with their config path", async () => {
    const root = await project({ "package.json": pkg() });

    const result = await loadProject({ root, scripts: { bin: ["src/doctor.js"] } });

    expect(result.entries).toEqual([]);

    expect(result.issues).toEqual([{
      severity: "error",
      code: "path-invalid",
      message: "scripts.bin[0] \"src/doctor.js\": must be a relative path to a .ts or .mts file",
      path: ["scripts", "bin", 0],
    }]);
  });

  it("reports a skill without SKILL.md as path-missing", async () => {
    const root = await project({ "package.json": pkg(), "src/skills/hello/greet.ts": GREET });

    const result = await loadProject({ root, scripts: { skills: SCRIPTS.skills } });

    expect(result.issues).toEqual([{
      severity: "error",
      code: "path-missing",
      message: "SKILL.md of skill \"hello\" not found",
      file: "assets/skills/hello/SKILL.md",
    }]);
  });

  it("names the SKILL.md path inside a custom assets folder", async () => {
    const root = await project({
      "package.json": pkg(),
      "src/skills/hello/greet.ts": GREET,
      "static/readme.txt": "hi\n",
    });

    const result = await loadProject({ root, assets: "static", scripts: { skills: SCRIPTS.skills } });

    expect(result.issues).toEqual([{
      severity: "error",
      code: "path-missing",
      message: "SKILL.md of skill \"hello\" not found",
      file: "static/skills/hello/SKILL.md",
    }]);
  });

  it("warns with entry-unused when SKILL.md does not name the script", async () => {
    const root = await project({ ...SCRIPT_FILES, "assets/skills/hello/SKILL.md": "Reply with \"hello\".\n" });

    const result = await loadProject({ root, scripts: SCRIPTS });

    expect(result.issues).toEqual([{
      severity: "warning",
      code: "entry-unused",
      message: "\"greet.mjs\" is not named in SKILL.md",
      file: "assets/skills/hello/SKILL.md",
    }]);
  });

  it("accepts a SKILL.md that names the script", async () => {
    const root = await project(SCRIPT_FILES);

    const result = await loadProject({ root, scripts: SCRIPTS });

    expect(result.issues).toEqual([]);
    expect(result.assets).toEqual(["skills/hello/SKILL.md"]);
  });

  it("reports assets/bin/doctor.mjs next to bin script doctor as entry-conflict", async () => {
    const root = await project({ "package.json": pkg(), "src/bin/doctor.ts": DOCTOR, "assets/bin/doctor.mjs": "\n" });

    const result = await loadProject({ root, scripts: { bin: SCRIPTS.bin } });

    expect(result.issues).toEqual([{
      severity: "error",
      code: "entry-conflict",
      message: "asset \"bin/doctor.mjs\" collides with a generated file",
      file: "assets/bin/doctor.mjs",
    }]);
  });
});

describe("loadProject bundles and files", () => {
  const SHARED = "export const value = 1;\n";
  const BUNDLES = { "lib/shared": "src/lib/shared/index.ts" };

  it("appends bundles after all other entries", async () => {
    const root = await project({
      "package.json": pkg(),
      "hooks.template.json": JSON.stringify({ mod: "./src/register.ts", hooks: {} }),
      "src/register.ts": "export function register(): void {}\n",
      "src/bin/one.ts": "console.log(1);\n",
      "src/lib/shared/index.ts": SHARED,
    });

    const result = await loadProject({
      root,
      hooksTemplate: "hooks.template.json",
      scripts: { bin: ["src/bin/one.ts"] },
      bundles: BUNDLES,
    });

    expect(result.issues).toEqual([]);

    expect(result.entries.map((entry) => entry.output)).toEqual([
      "hooks/register.js",
      "bin/one.mjs",
      "lib/shared/index.mjs",
    ]);

    expect(result.entries.at(-1)).toEqual({
      kind: "bundle",
      source: "src/lib/shared/index.ts",
      output: "lib/shared/index.mjs",
      sourcePath: join(root, "src/lib/shared/index.ts"),
    });
  });

  it("reports a missing bundle source as path-missing without file and keeps the entry", async () => {
    const root = await project({ "package.json": pkg() });

    const result = await loadProject({ root, bundles: BUNDLES });

    expect(result.entries).toHaveLength(1);

    expect(result.issues).toEqual([{
      severity: "error",
      code: "path-missing",
      message: "bundle \"src/lib/shared/index.ts\" not found",
    }]);
  });

  it("passes core issues through with their config path", async () => {
    const root = await project({ "package.json": pkg() });

    const result = await loadProject({ root, bundles: { "lib/shared": "src/lib/shared/index.js" } });

    expect(result.entries).toEqual([]);

    expect(result.issues).toEqual([{
      severity: "error",
      code: "path-invalid",
      message: "bundles.lib/shared \"src/lib/shared/index.js\": must be a relative path to a .ts or .mts file",
      path: ["bundles", "lib/shared"],
    }]);
  });

  it("resolves relative files sources against the root and keeps absolute ones", async () => {
    const root = await project({ "package.json": pkg(), "data/greeting.txt": "hello\n" });

    const outside = await project({ "main.wasm": "wasm" });

    const result = await loadProject({
      root,
      files: { "lib/greeting.txt": "data/greeting.txt", "mcp/main.wasm": join(outside, "main.wasm") },
    });

    expect(result.issues).toEqual([]);

    expect(result.files).toEqual([
      { source: join(root, "data/greeting.txt"), output: "lib/greeting.txt" },
      { source: join(outside, "main.wasm"), output: "mcp/main.wasm" },
    ]);
  });

  it("reports a missing files source as path-missing and drops it", async () => {
    const root = await project({ "package.json": pkg() });

    const result = await loadProject({ root, files: { "a.txt": "data/missing.txt" } });

    expect(result.files).toEqual([]);

    expect(result.issues).toEqual([{
      severity: "error",
      code: "path-missing",
      message: "file \"data/missing.txt\" for \"a.txt\" not found or not a file",
    }]);
  });

  it("reports a files source that is a directory as path-missing and drops it", async () => {
    const root = await project({ "package.json": pkg(), "data/dir/x.txt": "x\n" });

    const result = await loadProject({ root, files: { a: "data/dir" } });

    expect(result.files).toEqual([]);

    expect(result.issues).toEqual([{
      severity: "error",
      code: "path-missing",
      message: "file \"data/dir\" for \"a\" not found or not a file",
    }]);
  });

  it("reports a files source in a symbolic link loop as path-missing and drops it", async () => {
    const root = await project({ "package.json": pkg() });

    await symlink("loop.txt", join(root, "loop.txt"));

    const result = await loadProject({ root, files: { "a.txt": "loop.txt" } });

    expect(result.files).toEqual([]);

    expect(result.issues).toEqual([{
      severity: "error",
      code: "path-missing",
      message: "file \"loop.txt\" for \"a.txt\" not found or not a file",
    }]);
  });

  it("reports a files source with a too long name as path-missing and drops it", async () => {
    const root = await project({ "package.json": pkg() });
    const source = "x".repeat(5000);

    const result = await loadProject({ root, files: { "a.txt": source } });

    expect(result.files).toEqual([]);

    expect(result.issues).toEqual([{
      severity: "error",
      code: "path-missing",
      message: `file "${source}" for "a.txt" not found or not a file`,
    }]);
  });

  it("reports a files target equal to a generated file as entry-conflict and drops it", async () => {
    const root = await project({ "package.json": pkg(), "data/plugin.json": "{}\n" });

    const result = await loadProject({ root, files: { ".claude-plugin/plugin.json": "data/plugin.json" } });

    expect(result.files).toEqual([]);

    expect(result.issues).toEqual([{
      severity: "error",
      code: "entry-conflict",
      message: "file \".claude-plugin/plugin.json\" collides with a generated file",
    }]);
  });

  it("reports an asset equal to a files target as entry-conflict", async () => {
    const root = await project({ "package.json": pkg(), "data/readme.txt": "a\n", "assets/readme.txt": "b\n" });

    const result = await loadProject({ root, files: { "readme.txt": "data/readme.txt" } });

    expect(result.issues).toEqual([{
      severity: "error",
      code: "entry-conflict",
      message: "asset \"readme.txt\" collides with a generated file",
      file: "assets/readme.txt",
    }]);
  });

  it("reports an asset inside a bundle folder as entry-conflict", async () => {
    const root = await project({
      "package.json": pkg(),
      "src/lib/shared/index.ts": SHARED,
      "assets/lib/shared/extra.txt": "x\n",
    });

    const result = await loadProject({ root, bundles: BUNDLES });

    expect(result.issues).toEqual([{
      severity: "error",
      code: "entry-conflict",
      message: "asset \"lib/shared/extra.txt\" lies in bundle folder \"lib/shared\"",
      file: "assets/lib/shared/extra.txt",
    }]);
  });

  it("reports a script output inside a bundle folder as entry-conflict", async () => {
    const root = await project({
      "package.json": pkg(),
      "src/one.ts": "console.log(1);\n",
      "src/lib/index.ts": SHARED,
    });

    const result = await loadProject({ root, scripts: { bin: ["src/one.ts"] }, bundles: { bin: "src/lib/index.ts" } });

    expect(result.issues).toEqual([{
      severity: "error",
      code: "entry-conflict",
      message: "script output \"bin/one.mjs\" lies in bundle folder \"bin\"",
    }]);
  });
});

describe("loadProject hook input types", () => {
  const SOURCE = [
    "// Generated by claude-code-hook-types from the hooks template. Do not edit.",
    "export interface McpToolHookInputs {",
    `  "s": {`,
    `    "t": { "a": 1 };`,
    "  };",
    "}",
    "",
  ].join("\n");

  const VALID = { type: "mcp_tool", server: "s", tool: "t", input: { a: 1 } };

  it("accepts a matching file resolved against the template directory and drops hookTypes from hooks.json", async () => {
    const root = await project({
      "package.json": pkg(),
      "config/hooks.json": template("types/hook-types.d.ts", VALID),
      "config/types/hook-types.d.ts": SOURCE,
    });

    const result = await loadProject({ root, hooksTemplate: "config/hooks.json" });

    expect(result.issues).toEqual([]);
    expect(result.hooksJson).toEqual({ hooks: { PreToolUse: [{ hooks: [VALID] }] } });
  });

  it("rejects a hookTypes path outside the template directory without reading it", async () => {
    const root = await project({
      "package.json": pkg(),
      "config/hooks.json": template("../x.d.ts", VALID),
      "x.d.ts": SOURCE,
    });

    const result = await loadProject({ root, hooksTemplate: "config/hooks.json" });

    expect(result.issues).toEqual([{
      severity: "error",
      code: "path-invalid",
      message: `"hookTypes" must stay inside the template directory: "../x.d.ts"`,
      path: ["hookTypes"],
      file: "config/hooks.json",
    }]);
  });

  it("accepts a hookTypes file whose name starts with two dots", async () => {
    const root = await project({
      "package.json": pkg(),
      "config/hooks.json": template("..types.d.ts", VALID),
      "config/..types.d.ts": SOURCE,
    });

    const result = await loadProject({ root, hooksTemplate: "config/hooks.json" });

    expect(result.issues).toEqual([]);
  });

  it("rejects an absolute hookTypes path as template-invalid", async () => {
    const root = await project({
      "package.json": pkg(),
      "x.d.ts": SOURCE,
    });

    await writeFile(join(root, "hooks.template.json"), template(join(root, "x.d.ts"), VALID));

    const result = await loadProject({ root, hooksTemplate: "hooks.template.json" });

    expect(result.issues.map((issue) => issue.code)).toEqual(["template-invalid"]);
  });

  it("reports a missing file as hook-types-stale", async () => {
    const root = await project({
      "package.json": pkg(),
      "hooks.template.json": template("src/hook-types.d.ts", VALID),
    });

    const result = await loadProject({ root, hooksTemplate: "hooks.template.json" });

    expect(result.issues).toEqual([
      stale(`hook types file "src/hook-types.d.ts" not found; run claude-code-hook-types`),
    ]);
  });

  it("reports a differing file as hook-types-stale", async () => {
    const root = await project({
      "package.json": pkg(),
      "hooks.template.json": template("src/hook-types.d.ts", VALID),
      "src/hook-types.d.ts": SOURCE.replace("1", "2"),
    });

    const result = await loadProject({ root, hooksTemplate: "hooks.template.json" });

    expect(result.issues).toEqual([
      stale(`hook types file "src/hook-types.d.ts" is stale; run claude-code-hook-types`),
    ]);
  });

  it("reports an invalid mcp_tool input as hook-input-invalid and skips the file check", async () => {
    const root = await project({
      "package.json": pkg(),
      "hooks.template.json": template("src/hook-types.d.ts", { type: "mcp_tool", server: "s", tool: "t" }),
    });

    const result = await loadProject({ root, hooksTemplate: "hooks.template.json" });

    expect(result.issues).toEqual([{
      severity: "error",
      code: "hook-input-invalid",
      message: "hooks.PreToolUse[0].hooks[0].input undefined: must be an object",
      path: ["hooks", "PreToolUse", 0, "hooks", 0, "input"],
      file: "hooks.template.json",
    }]);
  });

  it("neither validates mcp_tool hooks nor reads a file without hookTypes", async () => {
    const root = await project({
      "package.json": pkg(),
      "hooks.template.json": template(undefined, { type: "mcp_tool", server: "s", tool: "t" }),
    });

    const result = await loadProject({ root, hooksTemplate: "hooks.template.json" });

    expect(result.issues).toEqual([]);
  });
});

async function unusableProject(files: Record<string, string> = {}) {
  const root = await project({
    "package.json": pkg(),
    "dir/x.txt": "x\n",
    "dir.ts/x.txt": "x\n",
    plain: "x\n",
    ...files,
  });

  await symlink("loop", join(root, "loop"));

  await symlink("loop.d.ts", join(root, "loop.d.ts"));

  return root;
}

describe("loadProject unusable paths", () => {
  const TOO_LONG = "x".repeat(5000);
  const NULL_BYTE = "a\u0000b";
  const HOOK = { type: "mcp_tool", server: "s", tool: "t", input: { a: 1 } };

  interface TemplateCase {
    readonly name: string;
    readonly options: ProjectOptions;
    readonly label: string;
    readonly value: string;
  }

  const templatePaths = [
    { kind: "a folder", value: "dir" },
    { kind: "a path below a file", value: "plain/x" },
    { kind: "a self-referencing link", value: "loop" },
    { kind: "a too long name", value: TOO_LONG },
    { kind: "a null byte", value: NULL_BYTE },
  ];

  const templateCases: Array<TemplateCase> = templatePaths.flatMap(({ kind, value }) => [
    { name: `hooksTemplate naming ${kind}`, options: { hooksTemplate: value }, label: "hooks template", value },
    { name: `mcpTemplate naming ${kind}`, options: { mcpTemplate: value }, label: "mcp template", value },
  ]);

  it.each<TemplateCase>(templateCases)("reports $name as path-missing", async ({ options, label, value }) => {
    const root = await unusableProject();

    const result = await loadProject({ root, ...options });

    expect(result.issues).toEqual([{
      severity: "error",
      code: "path-missing",
      message: `${label} "${value}" not found or not a file`,
      file: value,
    }]);
  });

  it.each([
    { name: "a file", value: "plain" },
    { name: "a path below a file", value: "plain/x" },
    { name: "a self-referencing link", value: "loop" },
    { name: "a too long name", value: TOO_LONG },
    { name: "a null byte", value: NULL_BYTE },
  ])("reports assets naming $name as path-missing", async ({ value }) => {
    const root = await unusableProject();

    const result = await loadProject({ root, assets: value });

    expect(result.issues).toEqual([{
      severity: "error",
      code: "path-missing",
      message: `assets folder "${value}" not found or not a folder`,
      file: value,
    }]);
  });

  it("reports a default assets folder that is a file as path-missing", async () => {
    const root = await unusableProject({ assets: "x\n" });

    const result = await loadProject({ root });

    expect(result.issues).toEqual([{
      severity: "error",
      code: "path-missing",
      message: "assets folder \"assets\" not found or not a folder",
      file: "assets",
    }]);
  });

  it.each([
    { name: "a folder", value: "dir.ts" },
    { name: "a path below a file", value: "plain/x.d.ts" },
    { name: "a self-referencing link", value: "loop.d.ts" },
    { name: "a too long name", value: `${TOO_LONG}.d.ts` },
    { name: "a null byte", value: `${NULL_BYTE}.d.ts` },
  ])("reports hookTypes naming $name as hook-types-stale", async ({ value }) => {
    const root = await unusableProject({ "hooks.template.json": template(value, HOOK) });

    const result = await loadProject({ root, hooksTemplate: "hooks.template.json" });

    expect(result.issues).toEqual([stale(`hook types file "${value}" not found; run claude-code-hook-types`)]);
  });

  it("reports a files source with a null byte as path-missing", async () => {
    const root = await unusableProject();

    const result = await loadProject({ root, files: { "o.txt": NULL_BYTE } });

    expect(result.files).toEqual([]);

    expect(result.issues).toEqual([{
      severity: "error",
      code: "path-missing",
      message: `file "${NULL_BYTE}" for "o.txt" not found or not a file`,
    }]);
  });
});
