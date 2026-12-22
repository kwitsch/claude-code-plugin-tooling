import type { Issue } from "@kwitsch/claude-code-plugin-core";
import { validateManifest } from "@kwitsch/claude-code-plugin-core";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterAll, beforeAll, expect, it } from "vitest";
import type { Level, ValidateReport } from "./claude.js";
import { validatePlugin } from "./claude.js";

const base = {
  name: "my-plugin",
  version: "1.0.0",
  description: "Rule comparison case.",
  author: { name: "Kwitsch" },
};

interface Case {
  readonly name: string;
  readonly manifest: object;
  readonly expected: Level;
  readonly cli?: Level;
  readonly file?: string;
}

const cases: ReadonlyArray<Case> = [
  { name: "valid minimal manifest", manifest: base, expected: "none" },
  { name: "reserved name claude-tools", manifest: { ...base, name: "claude-tools" }, expected: "error" },
  { name: "reserved word mcp-for-claude", manifest: { ...base, name: "mcp-for-claude" }, expected: "warning" },
  { name: "unknown top-level field", manifest: { ...base, foo: true }, expected: "warning" },
  { name: "homepage without URL scheme", manifest: { ...base, homepage: "example.com" }, expected: "error" },
  { name: "agents path without ./", manifest: { ...base, agents: "agents/reviewer.md" }, expected: "error" },
  { name: "skills path with ..", manifest: { ...base, skills: "./../shared-skills/" }, expected: "error" },
  { name: "icon path with ..", manifest: { ...base, icon: "../icon.png" }, expected: "error", cli: "none" },
  {
    name: "experimental themes path with ..",
    manifest: { ...base, experimental: { themes: "./../t" } },
    expected: "error",
  },
  {
    name: "experimental monitors path without .json",
    manifest: { ...base, experimental: { monitors: "./monitors.txt" } },
    file: "monitors.txt",
    expected: "error",
  },
  {
    name: "experimental themes as an object",
    manifest: { ...base, experimental: { themes: { name: "t" } } },
    expected: "error",
  },
  {
    name: "commands path with backslash ..",
    manifest: { ...base, commands: String.raw`./..\x.md` },
    expected: "error",
  },
  {
    name: "commands path with backslash separator",
    manifest: { ...base, commands: String.raw`./a\b.md` },
    file: "a/b.md",
    expected: "error",
  },
  {
    name: "commands path with slash separator",
    manifest: { ...base, commands: "./a/b.md" },
    file: "a/b.md",
    expected: "none",
  },
];

function coreLevel(issues: ReadonlyArray<Issue>) {
  if (issues.some((issue) => issue.severity === "error")) {
    return "error";
  }

  return issues.length > 0 ? "warning" : "none";
}

function cliLevel(report: ValidateReport) {
  if (report.manifest.errors.length > 0) {
    return "error";
  }

  return report.manifest.warnings.length > 0 ? "warning" : "none";
}

let root = "";

beforeAll(() => {
  root = mkdtempSync(join(tmpdir(), "e2e-rules-"));
});

afterAll(() => {
  rmSync(root, { recursive: true, force: true });
});

it.each(cases.map((testCase, index) => ({ ...testCase, index })))(
  "$name",
  ({ name, manifest, expected, cli: expectedCli = expected, file, index }) => {
    const dir = join(root, String(index));

    mkdirSync(join(dir, ".claude-plugin"), { recursive: true });

    writeFileSync(join(dir, ".claude-plugin", "plugin.json"), `${JSON.stringify(manifest, null, 2)}\n`);

    if (file !== undefined) {
      mkdirSync(dirname(join(dir, file)), { recursive: true });

      writeFileSync(join(dir, file), "---\ndescription: Test command.\n---\n\nSay hi.\n");
    }

    const core = coreLevel(validateManifest(manifest));
    const cli = cliLevel(validatePlugin(dir).report);

    expect({ case: name, core, cli }).toEqual({ case: name, core: expected, cli: expectedCli });
  },
);
