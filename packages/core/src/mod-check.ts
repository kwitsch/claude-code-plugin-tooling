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
    issues: [...messages].map((message): Issue => ({
      severity: "error",
      code: "mod-invalid",
      file,
      message,
    })),
  });

  if (!file.endsWith(".js")) {
    messages.add("file name must end in \".js\"");
  }
  if (code.startsWith("#!")) {
    messages.add("a mod must not start with a shebang");
  }

  let parserResult;
  try {
    parserResult = parseSync(file, code, { sourceType: "module" });
  } catch (error) {
    messages.add(
      `cannot be read as an ES module: ${error instanceof Error ? error.message : String(error)}`,
    );
    return result();
  }

  if (parserResult.errors.length > 0) {
    messages.add(
      `cannot be read as an ES module: ${
        parserResult.errors
          .map((error) => error.message)
          .join("; ")
      }`,
    );
    return result();
  }

  const specifiers = [
    ...parserResult.module.staticImports.map(
      (specifier) => specifier.moduleRequest.value,
    ),
    ...parserResult.module.staticExports.flatMap((exportDeclaration) =>
      exportDeclaration.entries.flatMap((entry) => entry.moduleRequest ? [entry.moduleRequest.value] : [])
    ),
  ];

  for (const specifier of specifiers) {
    if (
      specifier !== "claude-code"
      && !isRelativeSpecifier(specifier)
    ) {
      messages.add(`import "${specifier}" is not allowed; ${ALLOWED}`);
    }
  }

  for (const dynamicImport of parserResult.module.dynamicImports) {
    const argument = code.slice(
      dynamicImport.moduleRequest.start,
      dynamicImport.moduleRequest.end,
    );

    if (
      argument.startsWith("\"")
      || argument.startsWith("'")
    ) {
      const specifier = JSON.parse(argument);

      if (
        specifier !== "claude-code"
        && !isRelativeSpecifier(specifier)
      ) {
        messages.add(`import "${specifier}" is not allowed; ${ALLOWED}`);
      }
    } else {
      messages.add(`dynamic import with a computed specifier; ${ALLOWED}`);
    }
  }

  const reExportsAll = parserResult.module.staticExports.some((exportDeclaration) =>
    exportDeclaration.entries.some(
      (entry) =>
        (entry.importName.kind === "All"
          || entry.importName.kind === "AllButDefault")
        && entry.exportName.kind === "None",
    )
  );

  if (
    !reExportsAll
    && !parserResult.module.staticExports.some((exportDeclaration) =>
      exportDeclaration.entries.some(
        (entry) => entry.exportName.name === "register",
      )
    )
  ) {
    messages.add(
      "no export named register (export function register(on, options) {...})",
    );
  }

  return result();
}
