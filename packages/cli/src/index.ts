#!/usr/bin/env node
import { parseArgs } from "node:util";
import { hookTypes, messageOf } from "./hook-types.js";

const USAGE = "usage: claude-code-hook-types [--check] [--strict] [template]";

function parse() {
  try {
    const { values, positionals } = parseArgs({
      options: { check: { type: "boolean" }, strict: { type: "boolean" } },
      allowPositionals: true,
    });

    if (positionals.length > 1) {
      return undefined;
    }

    return {
      check: values.check === true,
      strict: values.strict === true,
      template: positionals[0] ?? "hooks.template.json",
    };
  } catch {
    return undefined;
  }
}

const args = parse();

if (args === undefined) {
  process.stderr.write(`${USAGE}\n`);

  process.exitCode = 1;
} else {
  try {
    const result = await hookTypes(args.template, args.check, args.strict);

    for (const line of result.lines) {
      (result.code === 0 ? process.stdout : process.stderr).write(`${line}\n`);
    }

    process.exitCode = result.code;
  } catch (error) {
    process.stderr.write(`error: ${messageOf(error)}\n`);

    process.exitCode = 1;
  }
}
