import { parseSync, visitorKeys } from "oxc-parser";
import { isNeverBundled } from "./bundle-entries.js";
import type { Issue } from "./issue.js";
import type { JsonRecord } from "./json-guards.js";
import { isRecord } from "./json-guards.js";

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

type AstNode = JsonRecord & { readonly type: string; readonly start: number };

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

const WATCHED: ReadonlyMap<string, "globals" | "timers"> = new Map<string, "globals" | "timers">([
  ["process", "globals"],
  ["Buffer", "globals"],
  ["fetch", "globals"],
  ["require", "globals"],
  ["setTimeout", "timers"],
  ["setInterval", "timers"],
]);

const RUNTIME_TS: ReadonlySet<string> = new Set([
  "TSAsExpression",
  "TSSatisfiesExpression",
  "TSNonNullExpression",
  "TSTypeAssertion",
  "TSInstantiationExpression",
  "TSParameterProperty",
]);

const NON_REFERENCE: ReadonlyMap<string, ReadonlyArray<string>> = new Map([
  ["MemberExpression", ["property"]],
  ["Property", ["key"]],
  ["MethodDefinition", ["key"]],
  ["PropertyDefinition", ["key"]],
  ["AccessorProperty", ["key"]],
  ["LabeledStatement", ["label"]],
  ["BreakStatement", ["label"]],
  ["ContinueStatement", ["label"]],
  ["ImportSpecifier", ["imported"]],
  ["ExportSpecifier", ["exported"]],
  ["ExportAllDeclaration", ["exported"]],
  ["MetaProperty", ["meta", "property"]],
]);

const AMBIENT: ReadonlySet<string> = new Set(["VariableDeclaration", "ClassDeclaration", "FunctionDeclaration"]);

const BINDING_ROOTS: ReadonlyMap<string, ReadonlyArray<string>> = new Map([
  ["VariableDeclarator", ["id"]],
  ["FunctionDeclaration", ["id", "params"]],
  ["FunctionExpression", ["id", "params"]],
  ["ArrowFunctionExpression", ["params"]],
  ["ClassDeclaration", ["id"]],
  ["ClassExpression", ["id"]],
  ["CatchClause", ["param"]],
]);

/** A relative import specifier: starts with "./" or "../". */
export const isRelativeSpecifier: (id: string) => boolean = (id) => id.startsWith("./") || id.startsWith("../");

const isNode = (value: unknown): value is AstNode =>
  isRecord(value) && typeof value["type"] === "string" && typeof value["start"] === "number";

const isSkipped = (node: AstNode): boolean =>
  (node.type.startsWith("TS") && !RUNTIME_TS.has(node.type))
  || (node.type === "ExportNamedDeclaration" && (isNode(node["source"]) || node["exportKind"] === "type"));

const childrenOf = (node: AstNode): ReadonlyArray<readonly [string, AstNode]> =>
  (visitorKeys[node.type] ?? []).flatMap((key) => {
    const value = node[key];
    const list: ReadonlyArray<unknown> = Array.isArray(value) ? value : [value];

    return list.flatMap((child): ReadonlyArray<readonly [string, AstNode]> => (isNode(child) ? [[key, child]] : []));
  });

const isReference = (parent: AstNode, key: string): boolean =>
  parent["computed"] === true || !(NON_REFERENCE.get(parent.type)?.includes(key) ?? false);

const collectReferences = (root: AstNode, found: Array<AstNode>): void => {
  const stack: Array<readonly [AstNode, boolean]> = [[root, false]];

  for (let entry = stack.pop(); entry !== undefined; entry = stack.pop()) {
    const [node, isHit] = entry;

    if (isHit) {
      found.push(node);
    }

    const children = childrenOf(node);

    for (let i = children.length - 1; i >= 0; i--) {
      const pair = children[i];

      if (pair !== undefined && !isSkipped(pair[1])) {
        const [key, child] = pair;
        const name = child["name"];

        stack.push([
          child,
          child.type === "Identifier"
          && typeof name === "string"
          && WATCHED.has(name)
          && isReference(node, key),
        ]);
      }
    }
  }
};

const collectBindingNames = (root: AstNode, names: Set<string>): void => {
  const stack: Array<AstNode> = [root];

  for (let node = stack.pop(); node !== undefined; node = stack.pop()) {
    const name = node["name"];

    if (node.type === "Identifier" && typeof name === "string") {
      names.add(name);
    }

    for (const [key, child] of childrenOf(node)) {
      const isDefaultValue = node.type === "AssignmentPattern" && key === "right";
      const isPropertyKey = node.type === "Property" && key === "key";

      if (!isSkipped(child) && !isDefaultValue && !isPropertyKey && key !== "decorators") {
        stack.push(child);
      }
    }
  }
};

const collectDeclarations = (root: AstNode, names: Set<string>): void => {
  const stack: Array<AstNode> = [root];

  for (let node = stack.pop(); node !== undefined; node = stack.pop()) {
    if (AMBIENT.has(node.type) && node["declare"] === true) {
      continue;
    }

    const roots = BINDING_ROOTS.get(node.type) ?? [];

    for (const [key, child] of childrenOf(node)) {
      if (isSkipped(child)) {
        continue;
      }

      if (roots.includes(key)) {
        collectBindingNames(child, names);
      }

      stack.push(child);
    }
  }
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

const staticSpecifier = (source: AstNode): string | undefined => {
  if (source.type === "Literal") {
    const value = source["value"];

    return typeof value === "string" ? value : undefined;
  }

  const quasis = source["quasis"];
  const first: unknown = Array.isArray(quasis) ? quasis[0] : undefined;
  const cooked = isRecord(first) && isRecord(first["value"]) ? first["value"]["cooked"] : undefined;
  const expressions = source["expressions"];

  return source.type === "TemplateLiteral" && Array.isArray(expressions) && expressions.length === 0
      && typeof cooked === "string"
    ? cooked
    : undefined;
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

  const parserResult = parseSync(file, code, { sourceType: "module" });

  if (parserResult.errors.length > 0) {
    add(
      "syntax",
      `cannot be read as an ES module: ${parserResult.errors.map((error) => error.message).join("; ")}`,
    );

    return result();
  }

  const { staticImports, staticExports } = parserResult.module;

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

  for (const staticImport of staticImports) {
    const typeOnly = staticImport.entries.length > 0 && staticImport.entries.every((entry) => entry.isType);

    if (!typeOnly) {
      checkSpecifier(staticImport.moduleRequest.value, staticImport.moduleRequest.start);
    }
  }

  for (const entry of staticExports.flatMap((exportDeclaration) => exportDeclaration.entries)) {
    if (entry.moduleRequest !== null && !entry.isType) {
      checkSpecifier(entry.moduleRequest.value, entry.moduleRequest.start);
    }
  }

  const sources: Array<AstNode> = [];

  if (isNode(parserResult.program)) {
    collectImportSources(parserResult.program, sources);
  }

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

  if ((isOn("globals") || isOn("timers")) && isNode(parserResult.program)) {
    const found: Array<AstNode> = [];

    const declared = new Set(
      staticImports.flatMap((staticImport) =>
        staticImport.entries.filter((entry) => !entry.isType).map((entry) => entry.localName.value)
      ),
    );

    collectReferences(parserResult.program, found);

    collectDeclarations(parserResult.program, declared);

    for (const node of found) {
      const name = String(node["name"]);
      const rule = WATCHED.get(name);

      if (rule !== undefined && !declared.has(name)) {
        add(rule, sandboxMessage(rule, name), node.start);
      }
    }
  }

  const reExportsAll = staticExports.some((exportDeclaration) =>
    exportDeclaration.entries.some(
      (entry) =>
        (entry.importName.kind === "All"
          || entry.importName.kind === "AllButDefault")
        && entry.exportName.kind === "None",
    )
  );

  if (
    !reExportsAll
    && !staticExports.some((exportDeclaration) =>
      exportDeclaration.entries.some(
        (entry) => entry.exportName.name === "register",
      )
    )
  ) {
    add("register", "no export named register (export function register(on, options) {...})");
  }

  return result();
}
