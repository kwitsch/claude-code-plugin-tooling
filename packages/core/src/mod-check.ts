import { isNeverBundled } from "./bundle-entries.js";
import type { Issue } from "./issue.js";
import type { AstNode } from "./mod-check/ast.js";
import { childrenOf, isNode, isRelativeSpecifier, staticSpecifier } from "./mod-check/ast.js";
import { parse } from "./mod-check/parse.js";
import { collectUses, isBound, WATCHED } from "./mod-check/scope-walk.js";

/** A rule of `checkMod`; every issue names the rule that produced it. */
export type ModRule =
  | "fileName"
  | "shebang"
  | "syntax"
  | "imports"
  | "computedImport"
  | "register"
  | "globals"
  | "timers";

/** Options of `checkMod`. */
export interface ModCheckOptions {
  /** Switches rules on or off; omitted rules keep their default (all on except `globals` and `timers`). */
  readonly rules?: Readonly<Partial<Record<ModRule, boolean>>>;
  /** Accepts, besides relative paths, "claude-code" and its subpaths, every specifier this returns true for (default: none). */
  readonly allowImport?: (specifier: string) => boolean;
}

/** An issue found by `checkMod`: the rule that produced it and, where known, its 1-based line. */
export interface ModIssue extends Issue {
  readonly rule: ModRule;
  readonly line?: number;
}

export interface ModCheckResult {
  readonly issues: ReadonlyArray<ModIssue>;
}

const ALLOWED = "a mod may import only relative paths, \"claude-code\" and its subpaths";
const ALLOWED_BUNDLED =
  "a mod may import only relative paths, \"claude-code\", its subpaths and packages the build bundles";

const DEFAULT_ON: Readonly<Record<ModRule, boolean>> = {
  fileName: true,
  shebang: true,
  syntax: true,
  imports: true,
  computedImport: true,
  register: true,
  globals: false,
  timers: false,
};

// WARNING: oxc-parser segfaults on long flat binary chains (`1+1+...` between 100000 and 140000 chars, `"a"+` around 50000 terms), where 65536 keeps >= 1.5x margin, and on deep bracket nesting (`()=>{return ` and `function f(){` between 300 and 384 levels with a 1 MB stack, between 2000 and 3000 with 8 MB), where 128 keeps >= 2.3x margin for those two shapes down to a 1 MB stack and real mods peak at 12; the bracket count can miss nesting and overstate it (brackets in strings count), and non-bracket nesting is not covered; do not raise either limit.
const MAX_SOURCE_LENGTH = 65_536;

const MAX_NESTING_DEPTH = 128;

const nestsTooDeep = (code: string): boolean => {
  let depth = 0;

  for (const char of code) {
    if (char === "(" || char === "[" || char === "{") {
      depth += 1;

      if (depth > MAX_NESTING_DEPTH) {
        return true;
      }
    } else if ((char === ")" || char === "]" || char === "}") && depth > 0) {
      depth -= 1;
    }
  }

  return false;
};

const sandboxMessage = (rule: "globals" | "timers", name: string): string =>
  rule === "globals"
    ? `global "${name}" is not available in a mod; a mod runs without process, Buffer, fetch and require`
    : `timer "${name}" is not documented for a mod and may stop working; use $.clock instead`;

const collectImportSources = (root: AstNode, found: Array<AstNode>): void => {
  const stack: Array<AstNode> = [root];

  for (let node = stack.pop(); node !== undefined; node = stack.pop()) {
    const source = node["source"];

    if (node.type === "ImportExpression" && isNode(source)) {
      found.push(source);
    }

    const children = childrenOf(node);

    for (let i = children.length - 1; i >= 0; i--) {
      const entry = children[i];

      if (entry !== undefined) {
        stack.push(entry[1]);
      }
    }
  }
};

export function checkMod(code: string, file: string, options?: ModCheckOptions): ModCheckResult {
  const messages = new Map<string, { readonly rule: ModRule; readonly line: number | undefined }>();

  const isOn = (rule: ModRule) => options?.rules?.[rule] ?? DEFAULT_ON[rule];

  const add = (rule: ModRule, message: string, offset?: number) => {
    if (isOn(rule) && !messages.has(message)) {
      messages.set(message, {
        rule,
        line: offset === undefined ? undefined : code.slice(0, offset).split("\n").length,
      });
    }
  };

  const result = (): ModCheckResult => ({
    issues: [...messages].map(([message, { rule, line }]): ModIssue => {
      const issue: ModIssue = { severity: "error", code: "mod-invalid", file, message, rule };

      return line === undefined ? issue : { ...issue, line };
    }),
  });

  if (!file.endsWith(".js")) {
    add("fileName", "file name must end in \".js\"");
  }

  if (code.startsWith("#!")) {
    add("shebang", "a mod must not start with a shebang", 0);
  }

  if (code.length > MAX_SOURCE_LENGTH) {
    messages.set(
      `source is longer than ${MAX_SOURCE_LENGTH} UTF-16 code units and is not parsed; split the mod into modules`,
      { rule: "syntax", line: undefined },
    );

    return result();
  }

  if (nestsTooDeep(code)) {
    messages.set(
      `source nests brackets deeper than ${MAX_NESTING_DEPTH} levels and is not parsed; flatten the nesting`,
      { rule: "syntax", line: undefined },
    );

    return result();
  }

  const parsed = parse(code, file);

  if ("error" in parsed) {
    add("syntax", `cannot be read as an ES module: ${parsed.error}`);

    return result();
  }

  const { program, imports, exports: exported } = parsed;

  const checkSpecifier = (specifier: string, offset: number) => {
    if (
      !isNeverBundled(specifier) && !isRelativeSpecifier(specifier) && !options?.allowImport?.(specifier)
    ) {
      add(
        "imports",
        `import "${specifier}" is not allowed; ${options?.allowImport ? ALLOWED_BUNDLED : ALLOWED}`,
        offset,
      );
    }
  };

  for (const staticImport of imports) {
    checkSpecifier(staticImport.request.value, staticImport.request.start);
  }

  for (const exportDeclaration of exported) {
    if (exportDeclaration.request !== undefined) {
      checkSpecifier(exportDeclaration.request.value, exportDeclaration.request.start);
    }
  }

  const sources: Array<AstNode> = [];

  collectImportSources(program, sources);

  const specifiers = sources.map((source) => ({ start: source.start, specifier: staticSpecifier(source) }));

  for (const { start, specifier } of specifiers) {
    if (specifier !== undefined) {
      checkSpecifier(specifier, start);
    }
  }

  const computed = specifiers.find(({ specifier }) => specifier === undefined);

  if (computed !== undefined) {
    add("computedImport", `dynamic import with a computed specifier; ${ALLOWED}`, computed.start);
  }

  if (isOn("globals") || isOn("timers")) {
    const imported = imports.flatMap((staticImport) => staticImport.locals);

    for (const use of collectUses(program, imported, (name) => WATCHED.has(name))) {
      const rule = WATCHED.get(use.name);

      if (
        rule !== undefined
        && !(rule === "globals" && use.typeofOperand === true && !isBound(use.scope, use.via, Infinity))
        && (use.aliased === true || !isBound(use.scope, use.via, use.hoisted === true ? Infinity : use.node.start))
      ) {
        add(rule, sandboxMessage(rule, use.name), use.node.start);
      }
    }
  }

  if (!exported.some((declaration) => declaration.reExportsAll || declaration.names.includes("register"))) {
    add("register", "no export named register (export function register(on, options) {...})");
  }

  return result();
}

/**
 * The names a script reads or writes without binding them itself, for example the variables a function's source closes over.
 *
 * @param code - JavaScript source, parsed as a module.
 * @returns Each unbound name once, in source order; `undefined` when the source does not parse or exceeds the parser's size or nesting limits.
 */
export function freeNames(code: string): ReadonlyArray<string> | undefined {
  if (code.length > MAX_SOURCE_LENGTH || nestsTooDeep(code)) {
    return undefined;
  }

  const parsed = parse(code);

  if ("error" in parsed) {
    return undefined;
  }

  const names = new Set<string>();

  const imported = parsed.imports.flatMap((staticImport) => staticImport.locals);

  for (const use of collectUses(parsed.program, imported, () => true)) {
    if (use.via === use.name && !isBound(use.scope, use.name, Infinity)) {
      names.add(use.name);
    }
  }

  return [...names];
}
