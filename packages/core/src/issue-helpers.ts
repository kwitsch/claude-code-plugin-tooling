import type { Issue, IssueCode } from "./issue.js";
import type { IssuePath } from "./validate-manifest.js";
import { label, show } from "./validate-manifest.js";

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

export const OUTPUT_DIRS = { hooks: "hooks", mcp: "mcp", bin: "bin", skills: "skills" } as const;
