import type { ModIssue } from "./mod-check.js";
import { checkMod } from "./mod-check.js";

/** Checks a mod with the rule set the Rolldown plugin and `claude-code-check-mod` enforce (the default rules plus `globals`) and returns its issues with `file` as `<file>:<line>` where the line is known and the rule appended to the message as `<message> [<rule>]`. */
export function checkModSandbox(code: string, file: string): ReadonlyArray<ModIssue> {
  return checkMod(code, file, { rules: { globals: true } }).issues.map((issue) => ({
    ...issue,
    file: issue.line === undefined ? file : `${file}:${issue.line}`,
    message: `${issue.message} [${issue.rule}]`,
  }));
}
