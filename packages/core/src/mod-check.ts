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
  "TSModuleDeclaration",
  "TSModuleBlock",
  "TSEnumDeclaration",
  "TSEnumBody",
  "TSEnumMember",
  "TSExportAssignment",
  "TSImportEqualsDeclaration",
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
  ["TSEnumDeclaration", ["id"]],
  ["TSModuleDeclaration", ["id"]],
  ["TSEnumMember", ["id"]],
  ["TSImportEqualsDeclaration", ["id"]],
]);

const AMBIENT: ReadonlySet<string> = new Set([
  "VariableDeclaration",
  "ClassDeclaration",
  "FunctionDeclaration",
  "TSModuleDeclaration",
  "TSEnumDeclaration",
]);

/** A relative import specifier: starts with "./" or "../". */
export const isRelativeSpecifier: (id: string) => boolean = (id) => id.startsWith("./") || id.startsWith("../");

const isNode = (value: unknown): value is AstNode =>
  isRecord(value) && typeof value["type"] === "string" && typeof value["start"] === "number";

const isSkipped = (node: AstNode): boolean =>
  (node.type.startsWith("TS") && !RUNTIME_TS.has(node.type))
  || (node.type === "ExportNamedDeclaration" && (isNode(node["source"]) || node["exportKind"] === "type"))
  || (AMBIENT.has(node.type) && node["declare"] === true)
  || node.type === "ImportDeclaration"
  || (node.type === "TSImportEqualsDeclaration" && node["importKind"] === "type");

const childrenOf = (node: AstNode): ReadonlyArray<readonly [string, AstNode]> =>
  (visitorKeys[node.type] ?? []).flatMap((key) => {
    const value = node[key];
    const list: ReadonlyArray<unknown> = Array.isArray(value) ? value : [value];

    return list.flatMap((child): ReadonlyArray<readonly [string, AstNode]> => (isNode(child) ? [[key, child]] : []));
  });

const isReference = (parent: AstNode, key: string): boolean =>
  parent["computed"] === true || !(NON_REFERENCE.get(parent.type)?.includes(key) ?? false);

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

interface Scope {
  readonly parent: Scope | undefined;
  readonly isFunction: boolean;
  readonly names: Map<string, number>;
}

interface Use {
  readonly node: AstNode;
  readonly name: string;
  readonly via: string;
  readonly scope: Scope;
  readonly hoisted?: true;
}

const FUNCTION_NODES: ReadonlySet<string> = new Set([
  "FunctionDeclaration",
  "FunctionExpression",
  "ArrowFunctionExpression",
]);

const FUNCTION_SCOPES: ReadonlySet<string> = new Set([
  ...FUNCTION_NODES,
  "StaticBlock",
  "TSModuleBlock",
  "TSEnumBody",
]);

const BLOCK_SCOPES: ReadonlySet<string> = new Set([
  "BlockStatement",
  "CatchClause",
  "ForStatement",
  "ForInStatement",
  "ForOfStatement",
  "SwitchStatement",
  "ClassExpression",
]);

const listOf = (value: unknown): ReadonlyArray<unknown> => (Array.isArray(value) ? value : []);

const newScope = (parent: Scope | undefined, isFunction: boolean): Scope => ({
  parent,
  isFunction,
  names: new Map(),
});

const bind = (scope: Scope, name: string, from: number): void => {
  scope.names.set(name, Math.min(scope.names.get(name) ?? from, from));
};

const bindPattern = (pattern: unknown, scope: Scope, from: number): void => {
  if (isNode(pattern)) {
    const names = new Set<string>();

    collectBindingNames(pattern, names);

    for (const name of names) {
      bind(scope, name, from);
    }
  }
};

const varScope = (scope: Scope): Scope => {
  let current = scope;

  while (!current.isFunction && current.parent !== undefined) {
    current = current.parent;
  }

  return current;
};

const isBound = (scope: Scope, name: string, at: number): boolean => {
  let crossed = false;

  for (let current: Scope | undefined = scope; current !== undefined; current = current.parent) {
    const from = current.names.get(name);

    if (from !== undefined && (crossed || at >= from)) {
      return true;
    }

    crossed ||= current.isFunction;
  }

  return false;
};

const TRANSPARENT: ReadonlySet<string> = new Set([
  "ParenthesizedExpression",
  "TSAsExpression",
  "TSSatisfiesExpression",
  "TSNonNullExpression",
  "TSTypeAssertion",
]);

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

const watchedKey = (computed: boolean, property: unknown): string | undefined => {
  if (!isNode(property)) {
    return undefined;
  }

  const key = !computed && property.type === "Identifier" ? property["name"] : staticSpecifier(property);

  return typeof key === "string" && WATCHED.has(key) ? key : undefined;
};

const unwrap = (value: unknown): AstNode | undefined => {
  let current = value;

  while (isNode(current) && (TRANSPARENT.has(current.type) || current.type === "SequenceExpression")) {
    current = current.type === "SequenceExpression" ? listOf(current["expressions"]).at(-1) : current["expression"];
  }

  return isNode(current) ? current : undefined;
};

const isGlobalThis = (value: unknown): boolean => {
  const current = unwrap(value);

  return current?.type === "Identifier" && current["name"] === "globalThis";
};

const watchedMember = (node: AstNode): string | undefined =>
  isGlobalThis(node["object"]) ? watchedKey(node["computed"] === true, node["property"]) : undefined;

const DESTRUCTURING: ReadonlyMap<string, readonly [string, string]> = new Map([
  ["VariableDeclarator", ["id", "init"]],
  ["AssignmentExpression", ["left", "right"]],
  ["AssignmentPattern", ["left", "right"]],
  ["ForOfStatement", ["left", "right"]],
]);

const headPattern = (target: unknown): AstNode | undefined => {
  if (!isNode(target)) {
    return undefined;
  }

  if (target.type !== "VariableDeclaration") {
    return target;
  }

  const declarator = listOf(target["declarations"]).at(0);
  const id = isNode(declarator) ? declarator["id"] : undefined;

  return isNode(id) ? id : undefined;
};

const forOfSources = (node: AstNode): ReadonlyArray<unknown> => {
  const right = unwrap(node["right"]);

  return right?.type === "ArrayExpression" ? listOf(right["elements"]) : [];
};

const destructuredUses = (node: AstNode, scope: Scope): ReadonlyArray<Use> => {
  const keys = DESTRUCTURING.get(node.type);
  const pattern = keys === undefined ? undefined : headPattern(node[keys[0]]);

  if (keys === undefined || pattern?.type !== "ObjectPattern") {
    return [];
  }

  const sources = node.type === "ForOfStatement" ? forOfSources(node) : [node[keys[1]]];

  return listOf(pattern["properties"]).flatMap((property): ReadonlyArray<Use> => {
    const name = isNode(property) && property.type === "Property"
      ? watchedKey(property["computed"] === true, property["key"])
      : undefined;

    return isNode(property) && name !== undefined
      ? sources.filter(isGlobalThis).map((): Use => ({ node: property, name, via: "globalThis", scope }))
      : [];
  });
};

const bindIdentifier = (id: unknown, scope: Scope): void => {
  if (isNode(id) && id.type === "Identifier") {
    bindPattern(id, scope, 0);
  }
};

const TYPE_DECLARATIONS: ReadonlySet<string> = new Set(["TSInterfaceDeclaration", "TSTypeAliasDeclaration"]);

const isTypeOnlyNamespace = (node: AstNode): boolean => {
  const body = node["body"];

  return isNode(body) && listOf(body["body"]).every((item) => {
    const inner = isNode(item) && item.type === "ExportNamedDeclaration" ? item["declaration"] : item;

    return isNode(inner) && TYPE_DECLARATIONS.has(inner.type);
  });
};

const isDeferredInitializer = (node: AstNode, key: string): boolean =>
  key === "value" && (node.type === "PropertyDefinition" || node.type === "AccessorProperty")
  && node["static"] !== true;

const isFunctionBody = (node: AstNode, key: string): boolean => key === "body" && FUNCTION_NODES.has(node.type);

const childScope = (node: AstNode, key: string, outer: Scope, inner: Scope): Scope => {
  if (node.type === "SwitchStatement" && key === "discriminant") {
    return outer;
  }

  return isDeferredInitializer(node, key) || isFunctionBody(node, key) ? newScope(inner, true) : inner;
};

const enter = (node: AstNode, scope: Scope): Scope => {
  if (node.type === "VariableDeclaration") {
    const isVar = node["kind"] === "var";

    for (const declarator of listOf(node["declarations"])) {
      if (isNode(declarator)) {
        bindPattern(declarator["id"], isVar ? varScope(scope) : scope, isVar ? 0 : declarator.start);
      }
    }

    return scope;
  }

  if (node.type === "ClassDeclaration") {
    bindPattern(node["id"], scope, node.start);

    return scope;
  }

  if (FUNCTION_SCOPES.has(node.type) || BLOCK_SCOPES.has(node.type)) {
    const inner = newScope(scope, FUNCTION_SCOPES.has(node.type));

    if (node.type === "FunctionDeclaration") {
      bindPattern(node["id"], scope, 0);
    }

    if (node.type === "FunctionExpression" || node.type === "ClassExpression") {
      bindPattern(node["id"], inner, 0);
    }

    if (node.type === "FunctionDeclaration" || node.type === "FunctionExpression") {
      bind(inner, "arguments", 0);
    }

    if (FUNCTION_NODES.has(node.type)) {
      for (const param of listOf(node["params"])) {
        bindPattern(param, inner, 0);
      }
    }

    if (node.type === "CatchClause") {
      bindPattern(node["param"], inner, 0);
    }

    if (node.type === "TSEnumBody") {
      for (const member of listOf(node["members"])) {
        if (isNode(member)) {
          bindIdentifier(member["id"], inner);
        }
      }
    }

    return inner;
  }

  if (
    node.type === "TSEnumDeclaration"
    || (node.type === "TSModuleDeclaration" && !isTypeOnlyNamespace(node))
    || node.type === "TSImportEqualsDeclaration"
  ) {
    bindIdentifier(node["id"], scope);
  }

  return scope;
};

const qualifiedUse = (reference: AstNode, scope: Scope): Use | undefined => {
  let level = reference;

  while (isNode(level["left"]) && level["left"].type === "TSQualifiedName") {
    level = level["left"];
  }

  const head = level["left"];
  const right = level["right"];

  if (!isNode(head) || head.type !== "Identifier") {
    return undefined;
  }

  const name = String(head["name"]);

  if (WATCHED.has(name)) {
    return { node: head, name, via: name, scope };
  }

  const member = name === "globalThis" && isNode(right) ? watchedKey(false, right) : undefined;

  return member === undefined ? undefined : { node: head, name: member, via: "globalThis", scope };
};

const collectUses = (
  program: AstNode,
  imported: ReadonlyArray<string>,
  watch: (name: string) => boolean,
): Array<Use> => {
  const root = newScope(undefined, true);

  for (const name of imported) {
    bind(root, name, 0);
  }

  const uses: Array<Use> = [];
  const exportLocals = new Set<AstNode>();
  const stack: Array<readonly [AstNode, Scope, boolean]> = [[program, root, false]];

  for (let entry = stack.pop(); entry !== undefined; entry = stack.pop()) {
    const [node, scope, isHit] = entry;

    if (isHit) {
      const name = String(node["name"]);

      uses.push(
        exportLocals.has(node) ? { node, name, via: name, scope, hoisted: true } : { node, name, via: name, scope },
      );
    }

    const local = node["local"];

    if (node.type === "ExportSpecifier" && isNode(local)) {
      exportLocals.add(local);
    }

    const inner = enter(node, scope);

    if (node.type === "MemberExpression") {
      const member = watchedMember(node);

      if (member !== undefined) {
        uses.push({ node, name: member, via: "globalThis", scope: inner });
      }
    }

    uses.push(...destructuredUses(node, inner));

    const reference = node["moduleReference"];

    if (
      node.type === "TSImportEqualsDeclaration" && isNode(reference) && reference.type === "TSExternalModuleReference"
    ) {
      uses.push({ node, name: "require", via: "require", scope: inner });
    }

    if (node.type === "TSImportEqualsDeclaration" && isNode(reference) && reference.type === "TSQualifiedName") {
      const use = qualifiedUse(reference, inner);

      if (use !== undefined) {
        uses.push(use);
      }
    }

    const children = childrenOf(node);

    for (let i = children.length - 1; i >= 0; i--) {
      const pair = children[i];

      if (pair !== undefined && !isSkipped(pair[1])) {
        const [key, child] = pair;
        const name = child["name"];

        stack.push([
          child,
          childScope(node, key, scope, inner),
          child.type === "Identifier"
          && typeof name === "string"
          && watch(name)
          && isReference(node, key),
        ]);
      }
    }
  }

  return uses;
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
    const imported = staticImports.flatMap((staticImport) =>
      staticImport.entries.filter((entry) => !entry.isType).map((entry) => entry.localName.value)
    );

    for (const use of collectUses(parserResult.program, imported, (name) => WATCHED.has(name))) {
      const rule = WATCHED.get(use.name);

      if (rule !== undefined && !isBound(use.scope, use.via, use.hoisted === true ? Infinity : use.node.start)) {
        add(rule, sandboxMessage(rule, use.name), use.node.start);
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

  const { program, errors, module } = parseSync("free-names.js", code, { sourceType: "module" });

  if (errors.length > 0 || !isNode(program)) {
    return undefined;
  }

  const names = new Set<string>();

  const imported = module.staticImports.flatMap((staticImport) =>
    staticImport.entries.filter((entry) => !entry.isType).map((entry) => entry.localName.value)
  );

  for (const use of collectUses(program, imported, () => true)) {
    if (use.via === use.name && !isBound(use.scope, use.name, Infinity)) {
      names.add(use.name);
    }
  }

  return [...names];
}
