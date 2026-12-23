import { mkdir, mkdtemp, readdir, rm, stat, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterEach, beforeEach, expect, it } from "vitest";
import type { BuildEntry, Issue, IssueCode, LayoutInput, PluginManifest } from "./index.js";
import { validateLayout } from "./index.js";

import type { IssuePath } from "./validate-manifest.js";

type ManifestFields = Omit<PluginManifest, "name">;

const issue = (code: IssueCode, message: string, file: string, path?: IssuePath) => ({
  severity: "error",
  code,
  message,
  path,
  file,
} satisfies Issue);

const PLUGIN_JSON = ".claude-plugin/plugin.json";
const HOOKS_JSON = "hooks/hooks.json";
const MOD: BuildEntry = { kind: "mod", source: "register.ts", output: "hooks/register.js" };
const SCRIPT: BuildEntry = { kind: "script", source: "pre-tool.ts", output: "hooks/pre-tool.mjs" };
const MCP_JSON = ".mcp.json";
const MCP: BuildEntry = { kind: "script", source: "server.ts", output: "mcp/server.mjs" };
const mcpJsonMissing: Issue = issue("path-missing", `".mcp.json" is missing or not a file`, MCP_JSON);
const MCP_BUNDLE: BuildEntry = { kind: "bundle", source: "src/vendor/index.ts", output: "mcp/vendor/index.mjs" };
const HOOKS_BUNDLE: BuildEntry = { kind: "bundle", source: "src/lib/index.ts", output: "hooks/lib/index.mjs" };

const pluginJsonMissing: Issue = issue(
  "path-missing",
  `".claude-plugin/plugin.json" is missing or not a file`,
  PLUGIN_JSON,
);

const hooksJsonMissing: Issue = issue("path-missing", `"hooks/hooks.json" is missing or not a file`, HOOKS_JSON);

const entryMissing = (entry: BuildEntry) =>
  issue(
    "path-missing",
    `${JSON.stringify(entry.output)} built from ${JSON.stringify(entry.source)} is missing or not a file`,
    entry.output,
  );

const missing = (label: string, path: IssuePath, value: string, file: string) =>
  issue("path-missing", `${label} ${JSON.stringify(value)} does not exist`, file, path);

const wrongKind = (
  label: string,
  path: IssuePath,
  value: string,
  file: string,
  expected: string,
  found: string,
) => issue("path-invalid", `${label} ${JSON.stringify(value)} must be a ${expected}, found a ${found}`, file, path);

let dir = "";

beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), "validate-layout-"));
});

afterEach(async () => {
  await rm(dir, { recursive: true, force: true });
});

const build = async (files: ReadonlyArray<string>) => {
  for (const file of files) {
    if (file.endsWith("/")) {
      await mkdir(join(dir, file), { recursive: true });
    } else {
      await mkdir(dirname(join(dir, file)), { recursive: true });

      await writeFile(join(dir, file), "");
    }
  }
};

const check = (manifest: ManifestFields, entries?: ReadonlyArray<BuildEntry>) =>
  validateLayout({ outDir: dir, manifest: { name: "demo", ...manifest }, entries });

it("accepts a minimal layout with only plugin.json", async () => {
  await build([PLUGIN_JSON]);

  expect(await check({})).toEqual([]);
});

it("accepts a full layout with hooks.json, mod and script outputs", async () => {
  await build([PLUGIN_JSON, HOOKS_JSON, MOD.output, SCRIPT.output]);

  expect(await check({}, [MOD, SCRIPT])).toEqual([]);
});

it("reports a missing outDir once and stops", async () => {
  const outDir = join(dir, "nope");

  const result = await validateLayout({ outDir, manifest: { name: "demo", agents: "./agents/x.md" }, entries: [MOD] });

  expect(result).toEqual([issue("path-missing", `outDir ${JSON.stringify(outDir)} does not exist`, outDir)]);
});

it("reports an outDir that is a file once and stops", async () => {
  await build(["plain"]);

  const outDir = join(dir, "plain");

  const result = await validateLayout({ outDir, manifest: { name: "demo", agents: "./agents/x.md" }, entries: [MOD] });

  expect(result).toEqual([
    issue("path-invalid", `outDir ${JSON.stringify(outDir)} must be a directory, found a file`, outDir),
  ]);
});

it("reports a missing plugin.json", async () => {
  expect(await check({})).toEqual([pluginJsonMissing]);
});

it("reports a plugin.json that is a directory as missing", async () => {
  await build([`${PLUGIN_JSON}/`]);

  expect(await check({})).toEqual([pluginJsonMissing]);
});

it("reports a missing hooks.json when entries exist", async () => {
  await build([PLUGIN_JSON, MOD.output, SCRIPT.output]);

  expect(await check({}, [MOD, SCRIPT])).toEqual([hooksJsonMissing]);
});

it("does not require hooks.json without entries", async () => {
  await build([PLUGIN_JSON]);

  expect(await check({})).toEqual([]);

  expect(await check({}, [])).toEqual([]);
});

it("does not require .mcp.json for hook entries only", async () => {
  await build([PLUGIN_JSON, HOOKS_JSON, MOD.output, SCRIPT.output]);

  expect(await check({}, [MOD, SCRIPT])).toEqual([]);
});

it("reports a missing .mcp.json for an MCP entry", async () => {
  await build([PLUGIN_JSON, MCP.output]);

  expect(await check({}, [MCP])).toEqual([mcpJsonMissing]);
});

it("does not require hooks.json for MCP entries only", async () => {
  await build([PLUGIN_JSON, MCP_JSON, MCP.output]);

  expect(await check({}, [MCP])).toEqual([]);
});

it("reports hooks.json before .mcp.json", async () => {
  await build([PLUGIN_JSON, SCRIPT.output, MCP.output]);

  expect(await check({}, [SCRIPT, MCP])).toEqual([hooksJsonMissing, mcpJsonMissing]);
});

interface PathCase {
  readonly name: string;
  readonly manifest: ManifestFields;
  readonly present: string;
  readonly label: string;
  readonly path: IssuePath;
  readonly value: string;
  readonly file: string;
}

const PATH_CASES: ReadonlyArray<PathCase> = [
  {
    name: "types",
    manifest: { types: "./types/index.d.ts" },
    present: "types/index.d.ts",
    label: "types",
    path: ["types"],
    value: "./types/index.d.ts",
    file: "types/index.d.ts",
  },
  {
    name: "skills",
    manifest: { skills: "./extra-skills/" },
    present: "extra-skills/",
    label: "skills",
    path: ["skills"],
    value: "./extra-skills/",
    file: "extra-skills",
  },
  {
    name: "commands as a string",
    manifest: { commands: "./commands/deploy.md" },
    present: "commands/deploy.md",
    label: "commands",
    path: ["commands"],
    value: "./commands/deploy.md",
    file: "commands/deploy.md",
  },
  {
    name: "commands object source",
    manifest: { commands: { deploy: { source: "./commands/deploy.md" } } },
    present: "commands/deploy.md",
    label: "commands.deploy.source",
    path: ["commands", "deploy", "source"],
    value: "./commands/deploy.md",
    file: "commands/deploy.md",
  },
  {
    name: "agents",
    manifest: { agents: "./agents/reviewer.md" },
    present: "agents/reviewer.md",
    label: "agents",
    path: ["agents"],
    value: "./agents/reviewer.md",
    file: "agents/reviewer.md",
  },
  {
    name: "hooks",
    manifest: { hooks: "./config/hooks.json" },
    present: "config/hooks.json",
    label: "hooks",
    path: ["hooks"],
    value: "./config/hooks.json",
    file: "config/hooks.json",
  },
  {
    name: "mcpServers",
    manifest: { mcpServers: "./.mcp.json" },
    present: ".mcp.json",
    label: "mcpServers",
    path: ["mcpServers"],
    value: "./.mcp.json",
    file: ".mcp.json",
  },
  {
    name: "lspServers",
    manifest: { lspServers: "./.lsp.json" },
    present: ".lsp.json",
    label: "lspServers",
    path: ["lspServers"],
    value: "./.lsp.json",
    file: ".lsp.json",
  },
  {
    name: "outputStyles",
    manifest: { outputStyles: "./styles/" },
    present: "styles/",
    label: "outputStyles",
    path: ["outputStyles"],
    value: "./styles/",
    file: "styles",
  },
  {
    name: "experimental.themes",
    manifest: { experimental: { themes: "./themes/" } },
    present: "themes/",
    label: "experimental.themes",
    path: ["experimental", "themes"],
    value: "./themes/",
    file: "themes",
  },
  {
    name: "experimental.monitors",
    manifest: { experimental: { monitors: "./monitors.json" } },
    present: "monitors.json",
    label: "experimental.monitors",
    path: ["experimental", "monitors"],
    value: "./monitors.json",
    file: "monitors.json",
  },
];

for (const pathCase of PATH_CASES) {
  it(`accepts a present ${pathCase.name} path`, async () => {
    await build([PLUGIN_JSON, pathCase.present]);

    expect(await check(pathCase.manifest)).toEqual([]);
  });

  it(`reports a missing ${pathCase.name} path`, async () => {
    await build([PLUGIN_JSON]);

    expect(await check(pathCase.manifest)).toEqual([
      missing(pathCase.label, pathCase.path, pathCase.value, pathCase.file),
    ]);
  });
}

it("reports skills pointing to a file", async () => {
  await build([PLUGIN_JSON, "extra-skills"]);

  expect(await check({ skills: "./extra-skills/" })).toEqual([
    wrongKind("skills", ["skills"], "./extra-skills/", "extra-skills", "directory", "file"),
  ]);
});

it("reports agents pointing to a directory", async () => {
  await build([PLUGIN_JSON, "agents/reviewer.md/"]);

  expect(await check({ agents: "./agents/reviewer.md" })).toEqual([
    wrongKind("agents", ["agents"], "./agents/reviewer.md", "agents/reviewer.md", "file", "directory"),
  ]);
});

it("accepts commands as a file or a directory", async () => {
  await build([PLUGIN_JSON, "commands/deploy.md", "more-commands/"]);

  expect(await check({ commands: ["./commands/deploy.md", "./more-commands"] })).toEqual([]);
});

it("accepts outputStyles as a file or a directory", async () => {
  await build([PLUGIN_JSON, "styles/terse.md", "more-styles/"]);

  expect(await check({ outputStyles: ["./styles/terse.md", "./more-styles"] })).toEqual([]);
});

it("accepts experimental.themes as a file or a directory", async () => {
  await build([PLUGIN_JSON, "themes/a.json", "more-themes/"]);

  expect(await check({ experimental: { themes: ["./themes/a.json", "./more-themes"] } })).toEqual([]);
});

it("reports experimental.monitors pointing to a directory", async () => {
  await build([PLUGIN_JSON, "monitors.json/"]);

  expect(await check({ experimental: { monitors: "./monitors.json" } })).toEqual([
    wrongKind(
      "experimental.monitors",
      ["experimental", "monitors"],
      "./monitors.json",
      "monitors.json",
      "file",
      "directory",
    ),
  ]);
});

it("reports a path below a file as missing", async () => {
  await build([PLUGIN_JSON, "agents"]);

  expect(await check({ agents: "./agents/x.md" })).toEqual([
    missing("agents", ["agents"], "./agents/x.md", "agents/x.md"),
  ]);
});

it("accepts skills \".\" as outDir itself", async () => {
  await build([PLUGIN_JSON]);

  expect(await check({ skills: "." })).toEqual([]);
});

it("skips https URLs in mcpServers", async () => {
  await build([PLUGIN_JSON]);

  expect(await check({ mcpServers: "https://example.com/mcp" })).toEqual([]);
});

it("skips an https icon URL", async () => {
  await build([PLUGIN_JSON]);

  expect(await check({ icon: "https://example.com/icon.png" })).toEqual([]);
});

it("skips inline objects in hooks", async () => {
  await build([PLUGIN_JSON]);

  expect(await check({ hooks: { PreToolUse: [] } })).toEqual([]);
});

it("skips paths with a .. segment", async () => {
  await build([PLUGIN_JSON]);

  expect(await check({ agents: ["../outside.md"] })).toEqual([]);
});

it("skips paths with a .. segment written with a backslash", async () => {
  await build([PLUGIN_JSON]);

  expect(await check({ agents: [String.raw`./..\outside.md`] })).toEqual([]);
});

it("reports the index of a missing array entry", async () => {
  await build([PLUGIN_JSON, "agents/a.md"]);

  expect(await check({ agents: ["./agents/a.md", "./agents/b.md"] })).toEqual([
    missing("agents[1]", ["agents", 1], "./agents/b.md", "agents/b.md"),
  ]);
});

it("reports a missing icon file", async () => {
  await build([PLUGIN_JSON]);

  expect(await check({ icon: "assets/missing.png" })).toEqual([
    missing("icon", ["icon"], "assets/missing.png", "assets/missing.png"),
  ]);
});

it("reports an icon pointing to a directory", async () => {
  await build([PLUGIN_JSON, "assets/icon.png/"]);

  expect(await check({ icon: "assets/icon.png" })).toEqual([
    wrongKind("icon", ["icon"], "assets/icon.png", "assets/icon.png", "file", "directory"),
  ]);
});

it("reports an overlong manifest path as missing", async () => {
  await build([PLUGIN_JSON]);

  const name = "a".repeat(5000);

  expect(await check({ skills: `./${name}` })).toEqual([missing("skills", ["skills"], `./${name}`, name)]);
});

it("reports a manifest path with a null byte as missing", async () => {
  await build([PLUGIN_JSON]);

  expect(await check({ icon: "a\u0000b" })).toEqual([missing("icon", ["icon"], "a\u0000b", "a\u0000b")]);
});

it("reports an unusable outDir as missing", async () => {
  for (const outDir of [join(dir, "a".repeat(5000)), join(dir, "a\u0000b")]) {
    expect(await validateLayout({ outDir, manifest: { name: "demo" } })).toEqual([
      issue("path-missing", `outDir ${JSON.stringify(outDir)} does not exist`, outDir),
    ]);
  }
});

it("reports an unusable build output as missing", async () => {
  await build([PLUGIN_JSON]);

  const overlong: BuildEntry = { ...HOOKS_BUNDLE, output: `lib/${"a".repeat(5000)}` };
  const nullByte: BuildEntry = { ...HOOKS_BUNDLE, output: "lib/a\u0000b" };

  expect(await check({}, [overlong, nullByte])).toEqual([entryMissing(overlong), entryMissing(nullByte)]);
});

it("reports a missing mod output", async () => {
  await build([PLUGIN_JSON, HOOKS_JSON, SCRIPT.output]);

  expect(await check({}, [MOD, SCRIPT])).toEqual([entryMissing(MOD)]);
});

it("reports a missing script output and names its source", async () => {
  await build([PLUGIN_JSON, HOOKS_JSON, MOD.output]);

  const result = await check({}, [MOD, SCRIPT]);

  expect(result).toEqual([entryMissing(SCRIPT)]);
  expect(result[0]?.message).toContain(`"pre-tool.ts"`);
});

it("accepts present mod and script outputs", async () => {
  await build([PLUGIN_JSON, HOOKS_JSON, MOD.output, SCRIPT.output]);

  expect(await check({}, [MOD, SCRIPT])).toEqual([]);
});

it("does not require .mcp.json or hooks.json for bundles under mcp/ and hooks/", async () => {
  await build([PLUGIN_JSON, MCP_BUNDLE.output, HOOKS_BUNDLE.output]);

  expect(await check({}, [MCP_BUNDLE, HOOKS_BUNDLE])).toEqual([]);
});

it("reports a missing bundle entry", async () => {
  await build([PLUGIN_JSON]);

  expect(await check({}, [MCP_BUNDLE])).toEqual([entryMissing(MCP_BUNDLE)]);
});

it("reports plugin.json, manifest paths, hooks.json and entries in that order", async () => {
  expect(await check({ agents: "./agents/x.md" }, [MOD])).toEqual([
    pluginJsonMissing,
    missing("agents", ["agents"], "./agents/x.md", "agents/x.md"),
    hooksJsonMissing,
    entryMissing(MOD),
  ]);
});

it("reports file relative to outDir with / and without ./", async () => {
  await build([PLUGIN_JSON]);

  const [found] = await check({ agents: "./agents/x.md" });

  expect(found?.file).toBe("agents/x.md");
});

const snapshot = async () => {
  const names = (await readdir(dir, { recursive: true })).toSorted();

  return Promise.all(
    names.map(async (name) => {
      const info = await stat(join(dir, name));

      return `${name} ${info.mtimeMs} ${info.size}`;
    }),
  );
};

it("leaves the output directory unchanged", async () => {
  await build([PLUGIN_JSON, "agents/", "extra-skills"]);

  const before = await snapshot();

  const result = await check({ skills: "./extra-skills/", agents: "./agents/x.md" }, [MOD]);

  expect(result.length).toBeGreaterThan(0);

  expect(await snapshot()).toEqual(before);
});

type Stray = NonNullable<LayoutInput["stray"]>;

const strayCheck = (manifest: ManifestFields, stray: Stray = { copies: [] }, entries?: ReadonlyArray<BuildEntry>) =>
  validateLayout({ outDir: dir, manifest: { name: "demo", ...manifest }, entries, stray });

const notNamed = (file: string) =>
  issue(
    "file-stray",
    `${JSON.stringify(file)} is not named by the manifest, a copied file, a build output or pluginBuild.assets`,
    file,
  );

const denied = (file: string, reason: string) =>
  issue(
    "file-stray",
    `${JSON.stringify(file)} is ${reason}; the plugin may not ship it unless pluginBuild.assets names this exact file`,
    file,
  );

const linked = (file: string) =>
  issue("file-stray", `${JSON.stringify(file)} is a symlink; symlinks are not allowed in the plugin`, file);

const listIssue = (code: IssueCode, message: string, path: IssuePath) => ({
  severity: "error",
  code,
  message,
  path,
  file: "package.json",
} satisfies Issue);

const redundant = (index: number, entry: string, reason: string) => ({
  severity: "warning",
  code: "asset-redundant",
  message: `pluginBuild.assets[${index}] ${JSON.stringify(entry)}: already allowed by ${reason}`,
  path: ["pluginBuild", "assets", index],
  file: "package.json",
} satisfies Issue);

it("stray check accepts files named by the manifest and copied files (acceptance a)", async () => {
  await build([PLUGIN_JSON, "types/index.d.ts", "icon.png", "skills/a/SKILL.md", "data/x.bin"]);

  expect(
    await strayCheck(
      { types: "./types/index.d.ts", icon: "./icon.png", skills: "./skills/" },
      { copies: ["data/x.bin"] },
    ),
  ).toEqual([]);
});

it("stray check accepts files named by experimental paths", async () => {
  await build([PLUGIN_JSON, "themes/a.json", "monitors.json"]);

  expect(await strayCheck({ experimental: { themes: "./themes/", monitors: "./monitors.json" } })).toEqual([]);
});

it("stray check always allows README.md, LICENSE.md, LICENSE and LICENSE.txt (acceptance b)", async () => {
  await build([PLUGIN_JSON, "README.md", "LICENSE.md", "LICENSE", "LICENSE.txt"]);

  expect(await strayCheck({})).toEqual([]);
});

it("stray check warns about a pluginBuild.assets entry covered by types (acceptance c)", async () => {
  await build([PLUGIN_JSON, "types/index.d.ts"]);

  expect(await strayCheck({ types: "./types/index.d.ts" }, { copies: [], allow: ["types/index.d.ts"] })).toEqual([
    {
      severity: "warning",
      code: "asset-redundant",
      message: "pluginBuild.assets[0] \"types/index.d.ts\": already allowed by types",
      path: ["pluginBuild", "assets", 0],
      file: "package.json",
    },
  ]);
});

it("stray check warns about a pluginBuild.assets entry covered by icon", async () => {
  await build([PLUGIN_JSON, "icon.png"]);

  expect(await strayCheck({ icon: "./icon.png" }, { copies: [], allow: ["icon.png"] })).toEqual([
    redundant(0, "icon.png", "icon"),
  ]);
});

it("stray check reports an undeclared file by name (acceptance d)", async () => {
  await build([PLUGIN_JSON, "notes.txt"]);

  const result = await strayCheck({});

  expect(result).toEqual([notNamed("notes.txt")]);
  expect(result[0]?.message).toContain("\"notes.txt\"");
});

it("stray check accepts a file named by a pluginBuild.assets file entry", async () => {
  await build([PLUGIN_JSON, "notes.txt"]);

  expect(await strayCheck({}, { copies: [], allow: ["notes.txt"] })).toEqual([]);
});

it("stray check accepts files under a pluginBuild.assets folder entry", async () => {
  await build([PLUGIN_JSON, "docs/a/b.txt"]);

  expect(await strayCheck({}, { copies: [], allow: ["docs"] })).toEqual([]);
});

it("stray check reports a symlink even when pluginBuild.assets names it", async () => {
  await build([PLUGIN_JSON, "real.txt"]);

  await symlink(join(dir, "real.txt"), join(dir, "link.txt"));

  expect(await strayCheck({}, { copies: [], allow: ["real.txt"] })).toEqual([linked("link.txt")]);

  expect(await strayCheck({}, { copies: [], allow: ["real.txt", "link.txt"] })).toEqual([linked("link.txt")]);
});

it("stray check accepts entry outputs, bundle chunks and split-mod chunks", async () => {
  await build([
    PLUGIN_JSON,
    HOOKS_JSON,
    MOD.output,
    SCRIPT.output,
    MCP_BUNDLE.output,
    "mcp/vendor/x-abc.mjs",
    "hooks/register-part-x.js",
    "hooks/rolldown-runtime-y.js",
  ]);

  expect(await strayCheck({}, { copies: [] }, [MOD, SCRIPT, MCP_BUNDLE])).toEqual([]);
});

it("stray check reports a pluginBuild.assets value that is not an array", async () => {
  await build([PLUGIN_JSON]);

  expect(await strayCheck({}, { copies: [], allow: "x" })).toEqual([
    listIssue("field-type", "pluginBuild.assets \"x\": must be an array of strings", ["pluginBuild", "assets"]),
  ]);
});

it("stray check reports a pluginBuild.assets element that is not a string", async () => {
  await build([PLUGIN_JSON]);

  expect(await strayCheck({}, { copies: [], allow: [1] })).toEqual([
    listIssue("field-type", "pluginBuild.assets[0] 1: must be a string", ["pluginBuild", "assets", 0]),
  ]);
});

it("stray check reports invalid pluginBuild.assets paths and does not allow them", async () => {
  await build([PLUGIN_JSON]);

  const entries = ["", "/abs", "../x", String.raw`a\b`];

  expect(await strayCheck({}, { copies: [], allow: entries })).toEqual(
    entries.map((entry, index) =>
      listIssue(
        "path-invalid",
        `pluginBuild.assets[${index}] ${JSON.stringify(entry)}: must be a relative path without ".."`,
        ["pluginBuild", "assets", index],
      )
    ),
  );
});

it("stray check orders existing checks, list errors, redundancy warnings and stray files", async () => {
  await build(["types/index.d.ts", "notes.txt"]);

  expect(await strayCheck({ types: "./types/index.d.ts" }, { copies: [], allow: [1, "types/index.d.ts"] })).toEqual([
    pluginJsonMissing,
    listIssue("field-type", "pluginBuild.assets[0] 1: must be a string", ["pluginBuild", "assets", 0]),
    redundant(1, "types/index.d.ts", "types"),
    notNamed("notes.txt"),
  ]);
});

it("does not scan for stray files without stray", async () => {
  await build([PLUGIN_JSON, "notes.txt"]);

  expect(await check({})).toEqual([]);
});

it("leaves the output directory unchanged with stray", async () => {
  await build([PLUGIN_JSON, "agents/", "extra-skills", "notes.txt"]);

  const before = await snapshot();

  const result = await strayCheck(
    { skills: "./extra-skills/", agents: "./agents/x.md" },
    { copies: [], allow: ["x"] },
    [MOD],
  );

  expect(result.length).toBeGreaterThan(0);

  expect(await snapshot()).toEqual(before);
});

it.each([
  ["skills/a/helper.test.ts", "a test file"],
  ["skills/a/tests/case.md", "a test file"],
  ["skills/a/x.ts", "a TypeScript source file"],
  ["skills/a/x.mts", "a TypeScript source file"],
  ["skills/a/x.cts", "a TypeScript source file"],
  ["skills/a/x.tsx", "a TypeScript source file"],
  ["skills/a/CLAUDE.md", "a CLAUDE.md file"],
])("stray check forbids %s under a manifest folder as %s", async (file, reason) => {
  await build([PLUGIN_JSON, "skills/a/SKILL.md", file]);

  expect(await strayCheck({ skills: "./skills/" })).toEqual([denied(file, reason)]);
});

it("stray check forbids a test file inside a bundle folder", async () => {
  await build([PLUGIN_JSON, MCP_BUNDLE.output, "mcp/vendor/foo.test.mjs"]);

  expect(await strayCheck({}, { copies: [] }, [MCP_BUNDLE])).toEqual([
    denied("mcp/vendor/foo.test.mjs", "a test file"),
  ]);
});

it("stray check lets the deny rule beat copies and pluginBuild.assets folder entries", async () => {
  await build([PLUGIN_JSON, "data/x.test.json", "src/a.mts"]);

  expect(await strayCheck({}, { copies: ["data/x.test.json"], allow: ["src"] })).toEqual([
    denied("data/x.test.json", "a test file"),
    denied("src/a.mts", "a TypeScript source file"),
  ]);
});

it("stray check lifts the deny rule for an exact pluginBuild.assets entry without a redundancy warning", async () => {
  await build([PLUGIN_JSON, "skills/a/x.ts"]);

  expect(await strayCheck({ skills: "./skills/" }, { copies: [], allow: ["skills/a/x.ts"] })).toEqual([]);
});

it("stray check forbids a present manifest-named TypeScript source", async () => {
  await build([PLUGIN_JSON, "types/index.ts"]);

  expect(await strayCheck({ types: "./types/index.ts" })).toEqual([
    denied("types/index.ts", "a TypeScript source file"),
  ]);
});

it("stray check accepts a manifest-named TypeScript source listed exactly in pluginBuild.assets", async () => {
  await build([PLUGIN_JSON, "types/index.ts"]);

  expect(await strayCheck({ types: "./types/index.ts" }, { copies: [], allow: ["types/index.ts"] })).toEqual([]);
});

it("stray check reports only path-missing for an absent manifest-named TypeScript source", async () => {
  await build([PLUGIN_JSON]);

  expect(await strayCheck({ types: "./types/index.ts" })).toEqual([
    missing("types", ["types"], "./types/index.ts", "types/index.ts"),
  ]);
});

it.each([
  "skills/a/api.d.ts",
  "skills/a/api.d.mts",
  "skills/a/api.d.cts",
  "skills/a/api.spec.md",
  "skills/a/x.spec.mjs",
])("stray check does not forbid %s", async (file) => {
  await build([PLUGIN_JSON, "skills/a/SKILL.md", file]);

  expect(await strayCheck({ skills: "./skills/" })).toEqual([]);
});

it("stray check reports a symlinked outDir once and skips the walk", async () => {
  await build(["real/.claude-plugin/plugin.json", "real/notes.txt"]);

  const outDir = join(dir, "link");

  await symlink(join(dir, "real"), outDir);

  const manifest = { name: "demo" };

  expect(await validateLayout({ outDir, manifest, stray: { copies: [] } })).toEqual([
    issue(
      "path-invalid",
      `outDir ${JSON.stringify(outDir)} is a symlink; the plugin output must be a real directory`,
      outDir,
    ),
  ]);

  expect(await validateLayout({ outDir, manifest })).toEqual([]);
});

it("stray check reports a symlinked directory once and does not enter it", async () => {
  await build([PLUGIN_JSON, "real/a.txt"]);

  await symlink(join(dir, "real"), join(dir, "linkdir"));

  expect(await strayCheck({}, { copies: [], allow: ["real"] })).toEqual([linked("linkdir")]);
});

it("stray check terminates on a symlink cycle", async () => {
  await build([PLUGIN_JSON, "real/a.txt"]);

  await symlink(dir, join(dir, "real", "loop"));

  expect(await strayCheck({}, { copies: [], allow: ["real"] })).toEqual([linked("real/loop")]);
});

it("reports a manifest path in a symlink loop as missing", async () => {
  await build([PLUGIN_JSON]);

  await symlink("loop", join(dir, "loop"));

  const loopMissing = missing("skills", ["skills"], "./loop", "loop");

  expect(await check({ skills: "./loop" })).toEqual([loopMissing]);
  expect(await strayCheck({ skills: "./loop" })).toEqual([loopMissing, linked("loop")]);
});

it.each(["link", "link/"])("stray check detects a symlinked outDir given as %s", async (name) => {
  await build(["real/.claude-plugin/plugin.json"]);

  await symlink(join(dir, "real"), join(dir, "link"));

  const outDir = join(dir, name);

  expect(await validateLayout({ outDir, manifest: { name: "demo" }, stray: { copies: [] } })).toEqual([
    issue(
      "path-invalid",
      `outDir ${JSON.stringify(outDir)} is a symlink; the plugin output must be a real directory`,
      outDir,
    ),
  ]);
});

it("stray check accepts a real outDir with a trailing separator", async () => {
  await build([PLUGIN_JSON]);

  expect(await validateLayout({ outDir: `${dir}/`, manifest: { name: "demo" }, stray: { copies: [] } })).toEqual([]);
});

const ROOT_SKILLS_CASES: ReadonlyArray<ManifestFields> = [{ skills: "." }, { skills: "./" }, { skills: ["./"] }];

it.each(ROOT_SKILLS_CASES)("root skills: stray check allows skill folders with skills $skills", async (manifest) => {
  await build([PLUGIN_JSON, "s/SKILL.md", "s/reference.md"]);

  expect(await strayCheck(manifest)).toEqual([]);
});

it("root skills: stray check still reports what Claude Code does not load", async () => {
  await build([PLUGIN_JSON, "s/SKILL.md", "g/s/SKILL.md", "low/skill.md", "notes.txt", "other/notes.md"]);

  expect(await strayCheck({ skills: "./" })).toEqual([
    notNamed("g/s/SKILL.md"),
    notNamed("low/skill.md"),
    notNamed("notes.txt"),
    notNamed("other/notes.md"),
  ]);
});

it("root skills: stray check allows a root SKILL.md", async () => {
  await build([PLUGIN_JSON, "SKILL.md"]);

  expect(await strayCheck({ skills: "./" })).toEqual([]);
});

it("root skills: stray check allows only the root SKILL.md when there is one", async () => {
  await build([PLUGIN_JSON, "SKILL.md", "s/SKILL.md", "s/reference.md"]);

  expect(await strayCheck({ skills: "./" })).toEqual([notNamed("s/SKILL.md"), notNamed("s/reference.md")]);
});

it("root skills: stray check forbids a TypeScript source in a skill folder", async () => {
  await build([PLUGIN_JSON, "s/SKILL.md", "s/x.ts"]);

  expect(await strayCheck({ skills: "./" })).toEqual([denied("s/x.ts", "a TypeScript source file")]);
});

it("root skills: stray check warns about a pluginBuild.assets entry that repeats a skill folder", async () => {
  await build([PLUGIN_JSON, "s/SKILL.md"]);

  expect(await strayCheck({ skills: "./" }, { copies: [], allow: ["s"] })).toEqual([redundant(0, "s", "skills")]);
});

it("root skills: stray check leaves a root outputStyles value unchanged", async () => {
  await build([PLUGIN_JSON, "s/SKILL.md"]);

  expect(await strayCheck({ outputStyles: "./" })).toEqual([notNamed("s/SKILL.md")]);
});

it("root skills: stray check does not scan a symlinked outDir", async () => {
  await build(["real/.claude-plugin/plugin.json", "real/s/SKILL.md"]);

  const outDir = join(dir, "link");

  await symlink(join(dir, "real"), outDir);

  const manifest = { name: "demo", skills: "./" };

  expect(await validateLayout({ outDir, manifest, stray: { copies: [], allow: ["s"] } })).toEqual([
    issue(
      "path-invalid",
      `outDir ${JSON.stringify(outDir)} is a symlink; the plugin output must be a real directory`,
      outDir,
    ),
  ]);
});

const DEFAULT_FOLDER_CASES: ReadonlyArray<ManifestFields> = [{}, { skills: "./" }, { skills: "./extra/" }];

it.each(DEFAULT_FOLDER_CASES)("default skills: stray check allows a skill below skills/ with %j", async (manifest) => {
  await build([PLUGIN_JSON, "extra/", "skills/a/SKILL.md", "skills/a/extra.md"]);

  expect(await strayCheck(manifest)).toEqual([]);
});

it("default skills: stray check allows only skills/SKILL.md when there is one", async () => {
  await build([PLUGIN_JSON, "skills/SKILL.md", "skills/d/SKILL.md", "skills/notes.md"]);

  expect(await strayCheck({})).toEqual([notNamed("skills/d/SKILL.md"), notNamed("skills/notes.md")]);
});

it("default skills: stray check allows a root SKILL.md without a skills entry", async () => {
  await build([PLUGIN_JSON, "SKILL.md"]);

  expect(await strayCheck({})).toEqual([]);
});

const NO_ROOT_SKILL_CASES: ReadonlyArray<ManifestFields> = [{}, { skills: [] }];

it.each(NO_ROOT_SKILL_CASES)("default skills: root SKILL.md is stray beside skills/ with %j", async (manifest) => {
  await build([PLUGIN_JSON, "SKILL.md", "skills/a/SKILL.md"]);

  expect(await strayCheck(manifest)).toEqual([notNamed("SKILL.md")]);
});

it("default skills: stray check reports a root SKILL.md beside a skills/ folder without a skill", async () => {
  await build([PLUGIN_JSON, "SKILL.md", "skills/notes.txt"]);

  expect(await strayCheck({})).toEqual([notNamed("SKILL.md"), notNamed("skills/notes.txt")]);
});

const SKILLS_FIELD_CASES: ReadonlyArray<ManifestFields> = [{ skills: [] }, { skills: "./extra/" }];

it.each(SKILLS_FIELD_CASES)("default skills: stray check reports a root SKILL.md with %j", async (manifest) => {
  await build([PLUGIN_JSON, "extra/", "SKILL.md"]);

  expect(await strayCheck(manifest)).toEqual([notNamed("SKILL.md")]);
});

it("default skills: stray check reports a root SKILL.md with a malformed skills value", async () => {
  await build([PLUGIN_JSON, "SKILL.md"]);

  // @ts-expect-error -- a non-string skills value is the invalid input under test
  expect(await strayCheck({ skills: 5 })).toEqual([notNamed("SKILL.md")]);
});

it("default skills: stray check still reports what Claude Code does not load from skills/", async () => {
  await build([PLUGIN_JSON, "skills/a/notes.md", "skills/g/d/SKILL.md", "skills/low/skill.md"]);

  expect(await strayCheck({})).toEqual([
    notNamed("skills/a/notes.md"),
    notNamed("skills/g/d/SKILL.md"),
    notNamed("skills/low/skill.md"),
  ]);
});

it("default skills: stray check forbids CLAUDE.md and TypeScript sources in a skill folder", async () => {
  await build([PLUGIN_JSON, "skills/a/SKILL.md", "skills/a/CLAUDE.md", "skills/a/x.ts"]);

  expect(await strayCheck({})).toEqual([
    denied("skills/a/CLAUDE.md", "a CLAUDE.md file"),
    denied("skills/a/x.ts", "a TypeScript source file"),
  ]);
});

it("default skills: stray check warns about a pluginBuild.assets entry that repeats a skill folder", async () => {
  await build([PLUGIN_JSON, "skills/a/SKILL.md"]);

  expect(await strayCheck({}, { copies: [], allow: ["skills/a"] })).toEqual([
    redundant(0, "skills/a", "the default skills folder"),
  ]);
});

it("default skills: stray check warns about a pluginBuild.assets entry that repeats the root skill", async () => {
  await build([PLUGIN_JSON, "SKILL.md"]);

  expect(await strayCheck({}, { copies: [], allow: ["SKILL.md"] })).toEqual([
    redundant(0, "SKILL.md", "the default root skill"),
  ]);
});

it("default skills: stray check names the skills field when the manifest names the root", async () => {
  await build([PLUGIN_JSON, "skills/SKILL.md"]);

  expect(await strayCheck({ skills: "./" }, { copies: [], allow: ["skills/SKILL.md"] })).toEqual([
    redundant(0, "skills/SKILL.md", "skills"),
  ]);
});

it("default skills: stray check reports a root SKILL.md beside a file named skills", async () => {
  await build([PLUGIN_JSON, "SKILL.md", "skills"]);

  expect(await strayCheck({})).toEqual([notNamed("SKILL.md"), notNamed("skills")]);
});

it("default skills: stray check does not follow a symlinked skills folder", async () => {
  await build([PLUGIN_JSON, "SKILL.md", "real/a/SKILL.md"]);

  await symlink(join(dir, "real"), join(dir, "skills"));

  expect(await strayCheck({}, { copies: [], allow: ["real", "skills/a"] })).toEqual([
    notNamed("SKILL.md"),
    linked("skills"),
  ]);
});

it("default skills: stray check does not follow a symlinked skill folder", async () => {
  await build([PLUGIN_JSON, "real/SKILL.md", "skills/"]);

  await symlink(join(dir, "real"), join(dir, "skills", "a"));

  expect(await strayCheck({}, { copies: [], allow: ["real", "skills/a"] })).toEqual([linked("skills/a")]);
});

it("default skills: stray check does not scan a symlinked outDir", async () => {
  await build(["real/.claude-plugin/plugin.json", "real/skills/a/SKILL.md"]);

  const outDir = join(dir, "link");

  await symlink(join(dir, "real"), outDir);

  const manifest = { name: "demo" };

  expect(await validateLayout({ outDir, manifest, stray: { copies: [], allow: ["skills/a"] } })).toEqual([
    issue(
      "path-invalid",
      `outDir ${JSON.stringify(outDir)} is a symlink; the plugin output must be a real directory`,
      outDir,
    ),
  ]);
});
