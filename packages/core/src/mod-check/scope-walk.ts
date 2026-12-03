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
}

interface Use {
  readonly node: AstNode;
  readonly name: string;
  readonly via: string;
  readonly scope: Scope;
  readonly hoisted?: true;
  readonly typeofOperand?: true;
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

export const isBound = (scope: Scope, name: string, at: number): boolean => {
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

const watchedKey = (computed: boolean, property: unknown): string | undefined => {
  if (!isNode(property)) {
    return undefined;
  }

  const key = !computed && property.type === "Identifier" ? property["name"] : staticSpecifier(property);

  return typeof key === "string" && WATCHED.has(key) ? key : undefined;
};

const isGlobalThis = (value: unknown): boolean => {
  let current = value;

  while (isNode(current) && (TRANSPARENT.has(current.type) || current.type === "SequenceExpression")) {
    current = current.type === "SequenceExpression" ? listOf(current["expressions"]).at(-1) : current["expression"];
  }

  return isNode(current) && current.type === "Identifier" && current["name"] === "globalThis";
};

const watchedMember = (node: AstNode): string | undefined =>
  isGlobalThis(node["object"]) ? watchedKey(node["computed"] === true, node["property"]) : undefined;

const DESTRUCTURING: ReadonlyMap<string, readonly [string, string]> = new Map([
  ["VariableDeclarator", ["id", "init"]],
  ["AssignmentExpression", ["left", "right"]],
  ["AssignmentPattern", ["left", "right"]],
]);

const destructuredUses = (node: AstNode, scope: Scope): ReadonlyArray<Use> => {
  const keys = DESTRUCTURING.get(node.type);
  const target = keys === undefined ? undefined : node[keys[0]];

  if (keys === undefined || !isNode(target) || target.type !== "ObjectPattern" || !isGlobalThis(node[keys[1]])) {
    return [];
  }

  return listOf(target["properties"]).flatMap((property): ReadonlyArray<Use> => {
    const name = isNode(property) && property.type === "Property"
      ? watchedKey(property["computed"] === true, property["key"])
      : undefined;

    return isNode(property) && name !== undefined ? [{ node: property, name, via: "globalThis", scope }] : [];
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
          (node.type === "UnaryExpression" && node["operator"] === "typeof")
          || (node.type === "ParenthesizedExpression" && typeofOperand),
        ]);
      }
    }
  }

  return uses;
};
