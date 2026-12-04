import type { AstNode } from "./ast.js";
import { childrenOf, isNode, listOf } from "./ast.js";
import type { Scope } from "./scope.js";
import { bind, newScope } from "./scope.js";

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

export const isSkipped = (node: AstNode): boolean =>
  (node.type.startsWith("TS") && !RUNTIME_TS.has(node.type))
  || (node.type === "ExportNamedDeclaration" && (isNode(node["source"]) || node["exportKind"] === "type"))
  || (AMBIENT.has(node.type) && node["declare"] === true)
  || node.type === "ImportDeclaration"
  || (node.type === "TSImportEqualsDeclaration" && node["importKind"] === "type");

export const isReference = (parent: AstNode, key: string): boolean =>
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

const bindPattern = (pattern: unknown, scope: Scope, from: number): void => {
  if (isNode(pattern)) {
    const names = new Set<string>();

    collectBindingNames(pattern, names);

    for (const name of names) {
      bind(scope, name, from);
    }
  }
};

export const varScope = (scope: Scope): Scope => {
  let current = scope;

  while (!current.isFunction && current.parent !== undefined) {
    current = current.parent;
  }

  return current;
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

export const childScope = (node: AstNode, key: string, outer: Scope, inner: Scope): Scope => {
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

export const enter = (node: AstNode, scope: Scope): Scope => {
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
