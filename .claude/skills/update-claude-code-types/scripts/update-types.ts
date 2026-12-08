#!/usr/bin/env node
// oxlint-disable landmines/no-scripts-directory -- this is the executable entrypoint for the type extraction skill
import { execFileSync, spawnSync } from "node:child_process";
import { lstatSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";

const REQUIRED_MODULES = ["claude-code", "claude-code/testing"];
const HEADER = /^\/\/ Written by Claude Code (\d+\.\d+\.\d+)\./;
const output = join(resolve(import.meta.dirname, "../../../.."), "types/claude-code.d.ts");

const args = process.argv.slice(2);
const sourceIndex = args.indexOf("--src");

if (sourceIndex >= 0 && args[sourceIndex + 1] === undefined) {
  throw new Error("--src requires a file path");
}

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

function generated(): string {
  const version = /^(\d+\.\d+\.\d+)/.exec(execFileSync("claude", ["--version"], { encoding: "utf8" }))?.[1];

  if (version === undefined) {
    throw new Error("claude --version did not print a version");
  }

  const folder = join(tmpdir(), `claude-${process.getuid?.() ?? 0}`, "bundled-skills", version);
  const startedAt = Date.now();
  const run = spawnSync("claude", ["-p", "--max-turns", "1", "/plugin-authoring"], { cwd: tmpdir(), encoding: "utf8" });

  if (run.error !== undefined) {
    throw run.error;
  }

  const candidates = readdirSync(folder).map((entry) => join(folder, entry, "plugin-authoring/types/claude-code.d.ts"));

  const fresh = candidates.filter((path) => {
    try {
      const stat = lstatSync(path);

      return stat.isFile() && stat.uid === process.getuid?.() && stat.mtimeMs >= startedAt - 5000;
    } catch {
      return false;
    }
  });

  if (fresh.length !== 1) {
    throw new Error(
      `Expected one declaration written by this run of /plugin-authoring under ${folder}, found ${fresh.length}; claude said:\n${run.stdout}${run.stderr}`,
    );
  }

  return validated(fresh[0], version);
}

const text = sourceIndex < 0 ? generated() : validated(resolve(args[sourceIndex + 1]));

mkdirSync(dirname(output), { recursive: true });
writeFileSync(output, text);
process.stdout.write(`Updated ${output} to Claude Code ${HEADER.exec(text)?.[1]}\n`);
