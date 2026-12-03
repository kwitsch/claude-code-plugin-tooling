import { posix } from "node:path";
import type { BuildEntry } from "../build-entry.js";
import type { Issue, IssueCode } from "../issue.js";
import type { JsonRecord } from "../json-guards.js";
import { isStringArray } from "../json-guards.js";
import { isAbsolute, nameOf } from "../source-path.js";
import type { IssuePath } from "../validate-manifest.js";
import { label, show } from "../validate-manifest.js";

const TYPESCRIPT_COMMAND = /^\S+\.m?ts(\s|$)/;

export const invalid: (path: IssuePath, value: unknown, reason: string, code?: IssueCode) => Issue = (
  path,
  value,
  reason,
  code = "template-invalid",
) => ({
  severity: "error",
  code,
  message: `${label(path)} ${show(value)}: ${reason}`,
  path,
});

export interface TemplateIssues {
  readonly issues: ReadonlyArray<Issue>;
}

export const notAnObject: (template: unknown) => TemplateIssues = (template) => ({
  issues: [{
    severity: "error",
    code: "template-invalid",
    message: `template ${show(template)}: must be an object`,
  }],
});

export const OUTPUT_DIRS = { hooks: "hooks", mcp: "mcp", bin: "bin", skills: "skills" } as const;

export type OutputDir = "hooks" | "mcp";

export function rewriteCommand(
  record: JsonRecord,
  path: IssuePath,
  outputDir: OutputDir,
  entries: Array<BuildEntry>,
  issues: Array<Issue>,
): JsonRecord {
  const command = record["command"];

  if (typeof command !== "string" || !TYPESCRIPT_COMMAND.test(command)) {
    return record;
  }

  const commandPath = [...path, "command"];
  const hasArgs = Object.hasOwn(record, "args");
  const found: Array<Issue> = [];

  if (/\s/.test(command)) {
    found.push(invalid(commandPath, command, `move arguments to "args"`));
  } else if (isAbsolute(command)) {
    found.push(invalid(commandPath, command, "must be a path relative to the template file"));
  }

  if (hasArgs && !isStringArray(record["args"])) {
    found.push(invalid([...path, "args"], record["args"], "must be an array of strings"));
  }

  if (found.length > 0) {
    issues.push(...found);

    return record;
  }

  const source = posix.normalize(command);
  const name = nameOf(source);
  const output = `${outputDir}/${name}.mjs`;
  const prior = entries.find((entry) => entry.kind === "script" && entry.output === output);

  const conflict = entries.find((entry) => entry.kind === "mod")?.source === source
    ? `${show(source)} is already the mod`
    : prior !== undefined && prior.source !== source
    ? `${output} is already built from ${show(prior.source)}`
    : undefined;

  if (conflict !== undefined) {
    issues.push({
      severity: "error",
      code: "entry-conflict",
      message: `${label(commandPath)} ${show(command)}: ${conflict}`,
      path: commandPath,
    });

    return record;
  }

  if (prior === undefined) {
    entries.push({ kind: "script", source, output });
  }

  const scriptArg = `\${CLAUDE_PLUGIN_ROOT}/${outputDir}/${name}.mjs`;

  return Object.fromEntries(
    Object.entries(record).flatMap(([key, value]) => {
      if (key === "command") {
        return hasArgs ? [["command", "node"]] : [["command", "node"], ["args", [scriptArg]]];
      }

      if (key === "args" && isStringArray(value)) {
        return [["args", [scriptArg, ...value]]];
      }

      return [[key, value]];
    }),
  );
}
