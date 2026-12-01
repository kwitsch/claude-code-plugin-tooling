import { parseSync } from "oxc-parser";
import type { Issue } from "./issue.js";

export interface ModCheckResult {
  readonly issues: ReadonlyArray<Issue>;
}

const ALLOWED = "a mod may import only relative paths and \"claude-code\"";

/** A relative import specifier: starts with "./" or "../". */
export const isRelativeSpecifier: (id: string) => boolean = (id) => id.startsWith("./") || id.startsWith("../");

export function checkMod(code: string, file: string): ModCheckResult {
  const messages = new Set<string>();

  const result = () => ({
    issues: [...messages].map((message) => ({
      severity: "error",
      code: "mod-invalid",
      file,
      message,
    } satisfies Issue)),
  });

  if (!file.endsWith(".js")) {
    messages.add("file name must end in \".js\"");
  }

  if (code.startsWith("#!")) {
    messages.add("a mod must not start with a shebang");
  }

  const parserResult = parseSync(file, code, { sourceType: "module" });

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

  [
    ...parserResult.module.staticImports.map(
      (specifier) => specifier.moduleRequest.value,
    ),
    ...parserResult.module.staticExports.flatMap((exportDeclaration) =>
      exportDeclaration.entries.flatMap((entry) => entry.moduleRequest ? [entry.moduleRequest.value] : [])
    ),
  ].filter(specifier => specifier !== "claude-code" && !isRelativeSpecifier(specifier))
    .forEach(specifier => {
      messages.add(`import "${specifier}" is not allowed; ${ALLOWED}`);
    });

  parserResult.module.dynamicImports
    .map((dynamicImport) => {
      return code.slice(
        dynamicImport.moduleRequest.start,
        dynamicImport.moduleRequest.end,
      );
    })
    .filter((argument) => argument.startsWith("'") || argument.startsWith("\""))
    .map((argument) => {
      return argument.slice(1, -1);
    })
    .filter((argument) => argument !== "claude-code" && !isRelativeSpecifier(argument))
    .forEach((specifier) => {
      messages.add(`import "${specifier}" is not allowed; ${ALLOWED}`);
    });

  if (
    parserResult.module.dynamicImports
      .map((dynamicImport) => {
        return code.slice(
          dynamicImport.moduleRequest.start,
          dynamicImport.moduleRequest.end,
        );
      }).some((argument) => !argument.startsWith("'") && !argument.startsWith("\""))
  ) {
    messages.add(`dynamic import with a computed specifier; ${ALLOWED}`);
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
