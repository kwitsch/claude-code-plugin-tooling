import { parseSync } from "oxc-parser";
import type { Issue } from "./issue.js";

export interface ModCheckResult {
  readonly issues: readonly Issue[];
}

const ALLOWED = "a mod may import only relative paths and \"claude-code\"";

/** A relative import specifier: starts with "./" or "../". */
export const isRelativeSpecifier = (id: string): boolean => id.startsWith("./") || id.startsWith("../");

export function checkMod(code: string, file: string): ModCheckResult {
  const messages = new Set<string>();
  const result = (): ModCheckResult => ({
    issues: [...messages].map((message): Issue => ({ severity: "error", code: "mod-invalid", file, message })),
  });
  if (!file.endsWith(".js")) messages.add("file name must end in \".js\"");
  if (code.startsWith("#!")) messages.add("a mod must not start with a shebang");
  try {
    const parserResult = parseSync(file, code);
    if (parserResult.module.dynamicImports.length > 0) {
      messages.add(`dynamic import is not allowed; ${ALLOWED}`);
    }
    parserResult.module.staticImports
      .filter(i => i.moduleRequest.value !== "claude-code" && !isRelativeSpecifier(i.moduleRequest.value))
      .forEach(i => {
        messages.add(`import "${i.moduleRequest.value}" is not allowed; ${ALLOWED}`);
      });
    if (!parserResult.module.staticExports.some(e => e.entries.some(entry => entry.exportName.name === "register"))) {
      messages.add("no export named register (export function register(on, options) {...})");
    }
  } catch (error) {
    messages.add(`cannot be read as an ES module: ${error instanceof Error ? error.message : String(error)}`);
  }

  return result();
}
