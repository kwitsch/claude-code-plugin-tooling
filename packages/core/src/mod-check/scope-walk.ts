import type { AstNode } from "./ast.js";
import { childrenOf, isNode, listOf, staticSpecifier } from "./ast.js";

export const WATCHED: ReadonlyMap<string, "globals" | "timers"> = new Map<string, "globals" | "timers">([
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

const isSkipped = (node: AstNode): boolean =>
  (node.type.startsWith("TS") && !RUNTIME_TS.has(node.type))
  || (node.type === "ExportNamedDeclaration" && (isNode(node["source"]) || node["exportKind"] === "type"))
  || (AMBIENT.has(node.type) && node["declare"] === true)
  || node.type === "ImportDeclaration"
  || (node.type === "TSImportEqualsDeclaration" && node["importKind"] === "type");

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
  readonly repeated: Set<string>;
}

interface Use {
  readonly node: AstNode;
  readonly name: string;
  readonly via: string;
  readonly scope: Scope;
  readonly hoisted?: true;
  readonly typeofOperand?: true;
  readonly aliased?: true;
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

const newScope = (parent: Scope | undefined, isFunction: boolean): Scope => ({
  parent,
  isFunction,
  names: new Map(),
  repeated: new Set(),
});

const bind = (scope: Scope, name: string, from: number): void => {
  if (scope.names.has(name)) {
    scope.repeated.add(name);
  }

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

const bindingScope = (scope: Scope, name: string, at: number): Scope | undefined => {
  let crossed = false;

  for (let current: Scope | undefined = scope; current !== undefined; current = current.parent) {
    const from = current.names.get(name);

    if (from !== undefined && (crossed || at >= from)) {
      return current;
    }

    crossed ||= current.isFunction;
  }

  return undefined;
};

export const isBound = (scope: Scope, name: string, at: number): boolean => bindingScope(scope, name, at) !== undefined;

const TRANSPARENT: ReadonlySet<string> = new Set([
  "ParenthesizedExpression",
  "TSAsExpression",
  "TSSatisfiesExpression",
  "TSNonNullExpression",
  "TSTypeAssertion",
]);

const watchedKey = (computed: boolean, property: unknown): string | undefined => {
  if (!isNode(property)) {
    return undefined;
  }

  const key = !computed && property.type === "Identifier" ? property["name"] : staticSpecifier(property);

  return typeof key === "string" && WATCHED.has(key) ? key : undefined;
};

const unwrapped = (value: unknown): AstNode | undefined => {
  let current = value;

  while (isNode(current) && (TRANSPARENT.has(current.type) || current.type === "SequenceExpression")) {
    current = current.type === "SequenceExpression" ? listOf(current["expressions"]).at(-1) : current["expression"];
  }

  return isNode(current) ? current : undefined;
};

const isGlobalThis = (value: unknown): boolean => {
  const current = unwrapped(value);

  return isNode(current) && current.type === "Identifier" && current["name"] === "globalThis";
};

const DESTRUCTURING: ReadonlyMap<string, readonly [string, string]> = new Map([
  ["VariableDeclarator", ["id", "init"]],
  ["AssignmentExpression", ["left", "right"]],
  ["AssignmentPattern", ["left", "right"]],
]);

interface Access {
  readonly node: AstNode;
  readonly name: string;
  readonly source: unknown;
}

const patternAccesses = (target: unknown, sources: ReadonlyArray<unknown>): ReadonlyArray<Access> => {
  if (!isNode(target) || target.type !== "ObjectPattern") {
    return [];
  }

  const properties = listOf(target["properties"]);

  return sources.flatMap((source) =>
    properties.flatMap((property): ReadonlyArray<Access> => {
      const name = isNode(property) && property.type === "Property"
        ? watchedKey(property["computed"] === true, property["key"])
        : undefined;

      return isNode(property) && name !== undefined ? [{ node: property, name, source }] : [];
    })
  );
};

const forOfTarget = (left: unknown): AstNode | undefined => {
  if (!isNode(left)) {
    return undefined;
  }

  if (left.type !== "VariableDeclaration") {
    return left;
  }

  const declarator = listOf(left["declarations"])[0];
  const id = isNode(declarator) ? declarator["id"] : undefined;

  return isNode(id) ? id : undefined;
};

const accesses = (node: AstNode): ReadonlyArray<Access> => {
  if (node.type === "MemberExpression") {
    const name = watchedKey(node["computed"] === true, node["property"]);

    return name === undefined ? [] : [{ node, name, source: node["object"] }];
  }

  if (node.type === "ForOfStatement") {
    const right = node["right"];
    const sources = isNode(right) && right.type === "ArrayExpression" ? listOf(right["elements"]) : [];

    return patternAccesses(forOfTarget(node["left"]), sources);
  }

  const keys = DESTRUCTURING.get(node.type);

  return keys === undefined ? [] : patternAccesses(node[keys[0]], [node[keys[1]]]);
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

  if (isFunctionBody(node, key)) {
    const body = newScope(inner, true);

    for (const param of listOf(node["params"])) {
      bindPattern(param, body, 0);
    }

    return body;
  }

  return isDeferredInitializer(node, key) ? newScope(inner, true) : inner;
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

interface Alias {
  readonly name: string;
  readonly scope: Scope;
  readonly site: Scope;
  readonly at: number;
}

const aliasNames = (id: unknown): ReadonlyArray<string> => {
  if (isNode(id) && id.type === "Identifier") {
    return [String(id["name"])];
  }

  if (!isNode(id) || id.type !== "ObjectPattern") {
    return [];
  }

  return listOf(id["properties"]).flatMap((property): ReadonlyArray<string> => {
    const argument = isNode(property) && property.type === "RestElement" ? property["argument"] : undefined;

    return isNode(argument) && argument.type === "Identifier" ? [String(argument["name"])] : [];
  });
};

const aliasesOf = (node: AstNode, scope: Scope): ReadonlyArray<Alias> => {
  if (node.type !== "VariableDeclaration") {
    return [];
  }

  const target = node["kind"] === "var" ? varScope(scope) : scope;

  return listOf(node["declarations"]).flatMap((declarator): ReadonlyArray<Alias> =>
    isNode(declarator) && isGlobalThis(declarator["init"])
      ? aliasNames(declarator["id"]).map((name) => ({ name, scope: target, site: scope, at: declarator.start }))
      : []
  );
};

interface Write {
  readonly name: string;
  readonly scope: Scope;
  readonly at: number;
}

const writtenNames = (target: unknown): ReadonlyArray<string> => {
  if (!isNode(target)) {
    return [];
  }

  if (target.type === "Identifier") {
    return [String(target["name"])];
  }

  if (TRANSPARENT.has(target.type)) {
    return writtenNames(target["expression"]);
  }

  if (target.type === "AssignmentPattern") {
    return writtenNames(target["left"]);
  }

  if (target.type === "RestElement") {
    return writtenNames(target["argument"]);
  }

  if (target.type === "ArrayPattern") {
    return listOf(target["elements"]).flatMap(writtenNames);
  }

  if (target.type === "ObjectPattern") {
    return listOf(target["properties"]).flatMap((property) =>
      isNode(property) && property.type === "Property" ? writtenNames(property["value"]) : writtenNames(property)
    );
  }

  return [];
};

const writesOf = (node: AstNode, scope: Scope): ReadonlyArray<Write> => {
  const target = node.type === "AssignmentExpression" || node.type === "ForInStatement"
      || node.type === "ForOfStatement"
    ? node["left"]
    : node.type === "UpdateExpression"
    ? node["argument"]
    : undefined;

  return writtenNames(target).map((name) => ({ name, scope, at: node.start }));
};

const isAliasUse = (use: Use, aliases: ReadonlyArray<Alias>, writes: ReadonlyArray<Write>): boolean => {
  const scope = bindingScope(use.scope, use.via, use.node.start);

  return scope !== undefined
    && !scope.repeated.has(use.via)
    && !writes.some((write) => write.name === use.via && bindingScope(write.scope, write.name, write.at) === scope)
    && aliases.some((alias) =>
      alias.scope === scope && alias.name === use.via && !isBound(alias.site, "globalThis", alias.at)
    );
};

export const collectUses = (
  program: AstNode,
  imported: ReadonlyArray<string>,
  watch: (name: string) => boolean,
): Array<Use> => {
  const root = newScope(undefined, true);

  for (const name of imported) {
    bind(root, name, 0);
  }

  const uses: Array<Use> = [];
  const aliases: Array<Alias> = [];
  const writes: Array<Write> = [];
  const exportLocals = new Set<AstNode>();
  const stack: Array<readonly [AstNode, Scope, boolean, boolean]> = [[program, root, false, false]];

  for (let entry = stack.pop(); entry !== undefined; entry = stack.pop()) {
    const [node, scope, isHit, typeofOperand] = entry;

    if (isHit) {
      const name = String(node["name"]);
      const tag = typeofOperand ? { typeofOperand: true as const } : {};

      uses.push(
        exportLocals.has(node)
          ? { node, name, via: name, scope, hoisted: true, ...tag }
          : { node, name, via: name, scope, ...tag },
      );
    }

    const local = node["local"];

    if (node.type === "ExportSpecifier" && isNode(local)) {
      exportLocals.add(local);
    }

    const inner = enter(node, scope);

    aliases.push(...aliasesOf(node, scope));

    writes.push(...writesOf(node, inner));

    for (const access of accesses(node)) {
      const head = unwrapped(access.source);

      if (isNode(head) && head.type === "Identifier") {
        const via = String(head["name"]);

        if (via === "globalThis") {
          uses.push({ node: access.node, name: access.name, via, scope: inner });
        } else {
          uses.push({ node: access.node, name: access.name, via, scope: inner, aliased: true });
        }
      }
    }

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
          (node.type === "UnaryExpression" && node["operator"] === "typeof")
          || (node.type === "ParenthesizedExpression" && typeofOperand),
        ]);
      }
    }
  }

  return uses.filter((use) => use.aliased !== true || isAliasUse(use, aliases, writes));
};
