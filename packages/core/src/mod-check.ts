import {init, parse } from "es-module-lexer";
import type { Issue } from "./issue.js";

export interface ModCheckResult {
  readonly issues: readonly Issue[];
}

const ALLOWED = "a mod may import only relative paths and \"claude-code\"";

await init();

/** A relative import specifier: starts with "./" or "../". */
export const isRelativeSpecifier = (id: string): boolean => id.startsWith("./") || id.startsWith("../");

export function checkMod(code: string, file: string): ModCheckResult {
  const messages = new Set<string>();
  const result = (): ModCheckResult => ({
    issues: [...messages].map((message): Issue => ({ severity: "error", code: "mod-invalid", file, message })),
  });
  if (!file.endsWith(".js")) messages.add("file name must end in \".js\"");
  if (code.startsWith("#!")) messages.add("a mod must not start with a shebang");
  const source = code.replace(/^#![^\n]*/, (line) => " ".repeat(line.length));
  try {
    const [imports, exports] = parse(source);
    for (const i of imports) {
      if (i.type === "import-meta") {
        continue;
      } else if (i.type === "dynamic") {
        messages.add(`dynamic import is not allowed; ${ALLOWED}`);
      } else if (i.type === "static") {
        if (i.specifier !== "claude-code" && !isRelativeSpecifier(i.specifier)) {
          messages.add(`import "${i.specifier}" is not allowed; ${ALLOWED}`);
        }
      }
    }
    
    if (!exports.some(e => e.type === "direct" && e.name === "register")) {
      messages.add("no export named register (export function register(on, options) {...})");
    }
  } catch (error) {
    messages.add(`cannot be read as an ES module: ${error instanceof Error ? error.message : String(error)}`);
  }

  return result();
}
