import type { AstNode } from "./ast.js";
import { isNode, listOf, staticSpecifier } from "./ast.js";
import type { Scope, Use } from "./scope.js";

export const WATCHED: ReadonlyMap<string, "globals" | "timers"> = new Map<string, "globals" | "timers">([
  ["process", "globals"],
  ["Buffer", "globals"],
  ["fetch", "globals"],
  ["require", "globals"],
  ["setTimeout", "timers"],
  ["setInterval", "timers"],
]);

export const TRANSPARENT: ReadonlySet<string> = new Set([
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

export const unwrapped = (value: unknown): AstNode | undefined => {
  let current = value;

  while (isNode(current) && (TRANSPARENT.has(current.type) || current.type === "SequenceExpression")) {
    current = current.type === "SequenceExpression" ? listOf(current["expressions"]).at(-1) : current["expression"];
  }

  return isNode(current) ? current : undefined;
};

export const isGlobalThis = (value: unknown): boolean => {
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

export const accesses = (node: AstNode): ReadonlyArray<Access> => {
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

export const qualifiedUse = (reference: AstNode, scope: Scope): Use | undefined => {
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
