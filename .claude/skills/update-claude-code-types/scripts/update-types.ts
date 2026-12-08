#!/usr/bin/env node
// oxlint-disable landmines/no-scripts-directory -- this is the executable entrypoint for the type extraction skill
import { spawnSync } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync, readdirSync, statSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join, resolve } from "node:path";

const args = process.argv.slice(2);
const sourceArgIndex = args.indexOf("--src");
const sourceArg = sourceArgIndex < 0 ? undefined : args[sourceArgIndex + 1];

if (sourceArgIndex >= 0 && sourceArg === undefined) {
  throw new Error("--src requires a file path");
}

const refresh = args.includes("--refresh") && sourceArg === undefined;
const skillDir = import.meta.dirname;
const repositoryRoot = resolve(skillDir, "../../../../");
const output = join(repositoryRoot, "types/claude-code.d.ts");

function list(directory: string) {
  return existsSync(directory)
    ? readdirSync(directory).map((entry) => join(directory, entry))
    : [];
}

function findSource() {
  const uid = process.getuid?.() ?? 1000;
  const bundledSkills = `/tmp/claude-${uid}/bundled-skills`;

  const candidates = list(bundledSkills).flatMap(list).map((entry) =>
    join(entry, "plugin-authoring/types/claude-code.d.ts")
  );

  const mods = join(homedir(), ".claude/dev-mods");

  for (const mod of list(mods).flatMap(list)) {
    candidates.push(join(mod, ".claude-plugin/types/claude-code/index.d.ts"));
  }

  return candidates
    .filter(existsSync)
    .sort((a, b) => statSync(b).mtimeMs - statSync(a).mtimeMs)[0];
}

let refreshStartedAt: number | undefined;

if (refresh) {
  refreshStartedAt = Date.now();

  const result = spawnSync(
    "claude",
    ["-p", "--max-turns", "1", "/plugin-authoring"],
    { cwd: "/tmp", encoding: "utf8", timeout: 300_000 },
  );

  if (result.error) {
    throw result.error;
  }

  if (result.signal !== null) {
    throw new Error(`Claude Code type refresh was terminated by ${result.signal}`);
  }

  const refreshLog = `${result.stdout}\n${result.stderr}`;

  if (result.status !== 0 && !refreshLog.includes("Reached max turns (1)")) {
    throw new Error(`Claude Code type refresh failed:\n${refreshLog.trim()}`);
  }
}

const source = sourceArg === undefined ? findSource() : resolve(sourceArg);

if (source === undefined || !existsSync(source)) {
  throw new Error("No generated Claude Code declarations found; use --refresh or pass --src FILE");
}

if (refreshStartedAt !== undefined && statSync(source).mtimeMs < refreshStartedAt - 5 * 1000) {
  throw new Error("Claude Code refresh did not produce a recent declaration file");
}

if (source === output) {
  throw new Error("Source and destination are the same file; pass the generated source with --src");
}

mkdirSync(dirname(output), { recursive: true });

copyFileSync(source, output);

process.stdout.write(`Updated ${output} from ${source}\n`);
