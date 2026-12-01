#!/usr/bin/env node
import { parseArgs } from "node:util";
import { checkModPath } from "./check-mod.js";
import { messageOf } from "./hook-types.js";

const USAGE = "usage: claude-code-check-mod <path>";

function parse() {
  try {
    const { positionals } = parseArgs({ options: {}, allowPositionals: true });

    return positionals.length === 1 ? positionals[0] : undefined;
  } catch {
    return undefined;
  }
}

const path = parse();

if (path === undefined) {
  process.stderr.write(`${USAGE}\n`);

  process.exitCode = 1;
} else {
  try {
    const result = await checkModPath(path);

    for (const line of result.lines) {
      (result.code === 0 ? process.stdout : process.stderr).write(`${line}\n`);
    }

    process.exitCode = result.code;
  } catch (error) {
    process.stderr.write(`error: ${messageOf(error)}\n`);

    process.exitCode = 1;
  }
}
