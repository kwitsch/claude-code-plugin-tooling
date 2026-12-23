#!/usr/bin/env node
// oxlint-disable landmines/no-scripts-directory -- this is the executable entrypoint for the type extraction skill
import { execFileSync, spawnSync } from "node:child_process";
import { existsSync, lstatSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";

interface ReadmeForm {
  readonly count: number;
  readonly before: string;
  readonly after: string;
}

const REQUIRED_MODULES = ["claude-code", "claude-code/testing"];
const HEADER = /^\/\/ Written by Claude Code (\d+\.\d+\.\d+)\./;
const REPOSITORY = resolve(import.meta.dirname, "../../../..");
const README_FORMS: ReadonlyArray<ReadmeForm> = [
  { count: 3, before: "`claude plugin test` ", after: "" },
  { count: 1, before: "(Claude Code ", after: ")" },
  { count: 1, before: "| ", after: " (Claude Code) |" },
];

function validated(path: string, expectedVersion?: string): string {
  const text = readFileSync(path, "utf8");
  const version = HEADER.exec(text)?.[1];
  const missing = REQUIRED_MODULES.filter((name) => !text.includes(`declare module '${name}'`));

  if (version === undefined || missing.length > 0) {
    throw new Error(
      `${path} is not a Claude Code declaration: it needs a "// Written by Claude Code X.Y.Z." first line and the modules ${
        REQUIRED_MODULES.join(", ")
      }`,
    );
  }

  if (expectedVersion !== undefined && version !== expectedVersion) {
    throw new Error(`${path} was written by Claude Code ${version}, but ${expectedVersion} is installed`);
  }

  return text;
}

function owned(path: string): number | undefined {
  try {
    const stat = lstatSync(path);

    return stat.isFile() && stat.uid === process.getuid?.() ? stat.mtimeMs : undefined;
  } catch {
    return undefined;
  }
}

function escaped(text: string): string {
  return text.replaceAll(/[\\^$.*+?()[\]{}|]/g, String.raw`\$&`);
}

function versionPattern(version: string, before = "", after = ""): RegExp {
  return new RegExp(String.raw`${escaped(before)}${escaped(version)}(?!\d)${escaped(after)}`, "g");
}

function changesetPath(root: string, version: string): string {
  return join(root, `.changeset/types-claude-code-${version.replaceAll(".", "-")}.md`);
}

function changesetText(pending: string, from: string, to: string): string {
  if (existsSync(pending)) {
    return readFileSync(pending, "utf8").replaceAll(versionPattern(from), to);
  }

  return `---
"@kwitsch/vitest-plugin-claude-code-mod": patch
---

Compatibility table names Claude Code ${to}, the version of the vendored \`claude-code\` declaration.
`;
}

export function generated(): string {
  const version = /^(\d+\.\d+\.\d+)/.exec(execFileSync("claude", ["--version"], { encoding: "utf8" }))?.[1];

  if (version === undefined) {
    throw new Error("claude --version did not print a version");
  }

  const folder = join(tmpdir(), `claude-${process.getuid?.() ?? 0}`, "bundled-skills", version);
  const run = spawnSync("claude", ["-p", "--max-turns", "1", "/plugin-authoring"], {
    cwd: tmpdir(),
    encoding: "utf8",
    timeout: 300_000,
  });

  if (run.error !== undefined) {
    throw run.error;
  }

  const found = (existsSync(folder) ? readdirSync(folder) : [])
    .map((entry) => join(folder, entry, "plugin-authoring/types/claude-code.d.ts"))
    .flatMap((path) => {
      const mtime = owned(path);

      return mtime === undefined ? [] : [{ path, mtime }];
    })
    .sort((x, y) => y.mtime - x.mtime);

  if (found.length === 0) {
    throw new Error(
      `No declaration under ${folder} after /plugin-authoring; claude said:\n${run.stdout}${run.stderr}`,
    );
  }

  return validated(found[0].path, version);
}

export function updateReadme(text: string, from: string, to: string): string {
  let result = text;

  for (const { count, before, after } of README_FORMS) {
    const pattern = versionPattern(from, before, after);
    const found = text.match(pattern)?.length ?? 0;

    if (found !== count) {
      throw new Error(
        `README.md: expected ${count} x "${before}${from}${after}", found ${found}; adapt updateReadme in update-types.ts`,
      );
    }

    result = result.replaceAll(pattern, () => `${before}${to}${after}`);
  }

  return result;
}

export function formatted(markdown: string): string {
  return execFileSync(join(REPOSITORY, "node_modules/.bin/dprint"), ["fmt", "--stdin", "README.md"], {
    cwd: REPOSITORY,
    input: markdown,
    encoding: "utf8",
  });
}

export function update(root: string, declaration: string): string {
  const to = HEADER.exec(declaration)?.[1];
  const from = readFileSync(join(root, "claude-code.version"), "utf8").trim();
  const types = join(root, "types/claude-code.d.ts");

  if (to === undefined) {
    throw new Error("The declaration has no \"// Written by Claude Code X.Y.Z.\" first line");
  }

  if (!/^\d+\.\d+\.\d+$/.test(from)) {
    throw new Error(`claude-code.version is not X.Y.Z: ${from}`);
  }

  if (from === to) {
    mkdirSync(dirname(types), { recursive: true });
    writeFileSync(types, declaration);

    return to;
  }

  const readmePath = join(root, "packages/vitest-plugin-claude-code-mod/README.md");
  const readme = formatted(updateReadme(readFileSync(readmePath, "utf8"), from, to));
  const pending = changesetPath(root, from);
  const changeset = formatted(changesetText(pending, from, to));

  mkdirSync(dirname(types), { recursive: true });
  writeFileSync(types, declaration);
  writeFileSync(join(root, "claude-code.version"), `${to}\n`);
  writeFileSync(readmePath, readme);
  writeFileSync(changesetPath(root, to), changeset);
  rmSync(pending, { force: true });

  return to;
}

if (import.meta.main) {
  const args = process.argv.slice(2);
  const sourceIndex = args.indexOf("--src");

  if (sourceIndex >= 0 && args[sourceIndex + 1] === undefined) {
    throw new Error("--src requires a file path");
  }

  const text = sourceIndex < 0 ? generated() : validated(resolve(args[sourceIndex + 1]));
  const version = update(REPOSITORY, text);

  process.stdout.write(`Updated ${REPOSITORY} to Claude Code ${version}\n`);
}
