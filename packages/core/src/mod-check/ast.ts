import type { JsonRecord } from "../json-guards.js";
import { isRecord } from "../json-guards.js";

export type AstNode = JsonRecord & { readonly type: string; readonly start: number };

/** A relative import specifier: starts with "./" or "../". */
export const isRelativeSpecifier: (id: string) => boolean = (id) => id.startsWith("./") || id.startsWith("../");

export const isNode = (value: unknown): value is AstNode =>
  isRecord(value) && typeof value["type"] === "string" && typeof value["start"] === "number";

const VISITOR_KEYS: ReadonlyMap<string, ReadonlyArray<string>> = new Map(Object.entries({
  AccessorProperty: ["key", "value"],
  ArrayExpression: ["elements"],
  ArrayPattern: ["elements"],
  ArrowFunctionExpression: ["params", "body"],
  AssignmentExpression: ["left", "right"],
  AssignmentPattern: ["left", "right"],
  AwaitExpression: ["argument"],
  BinaryExpression: ["left", "right"],
  BlockStatement: ["body"],
  BreakStatement: ["label"],
  CallExpression: ["callee", "arguments"],
  CatchClause: ["param", "body"],
  ChainExpression: ["expression"],
  ClassBody: ["body"],
  ClassDeclaration: ["id", "superClass", "body"],
  ClassExpression: ["id", "superClass", "body"],
  ConditionalExpression: ["test", "consequent", "alternate"],
  ContinueStatement: ["label"],
  DoWhileStatement: ["body", "test"],
  ExportAllDeclaration: ["exported", "source", "attributes"],
  ExportDefaultDeclaration: ["declaration"],
  ExportNamedDeclaration: ["declaration", "specifiers", "source", "attributes"],
  ExportSpecifier: ["local", "exported"],
  ExpressionStatement: ["expression"],
  ForInStatement: ["left", "right", "body"],
  ForOfStatement: ["left", "right", "body"],
  ForStatement: ["init", "test", "update", "body"],
  FunctionDeclaration: ["id", "params", "body"],
  FunctionExpression: ["id", "params", "body"],
  IfStatement: ["test", "consequent", "alternate"],
  ImportAttribute: ["key", "value"],
  ImportDeclaration: ["specifiers", "source", "attributes"],
  ImportDefaultSpecifier: ["local"],
  ImportExpression: ["source", "options"],
  ImportNamespaceSpecifier: ["local"],
  ImportSpecifier: ["imported", "local"],
  LabeledStatement: ["label", "body"],
  LogicalExpression: ["left", "right"],
  MemberExpression: ["object", "property"],
  MetaProperty: ["meta", "property"],
  MethodDefinition: ["key", "value"],
  NewExpression: ["callee", "arguments"],
  ObjectExpression: ["properties"],
  ObjectPattern: ["properties"],
  ParenthesizedExpression: ["expression"],
  Program: ["body"],
  Property: ["key", "value"],
  PropertyDefinition: ["key", "value"],
  RestElement: ["argument"],
  ReturnStatement: ["argument"],
  SequenceExpression: ["expressions"],
  SpreadElement: ["argument"],
  StaticBlock: ["body"],
  SwitchCase: ["test", "consequent"],
  SwitchStatement: ["discriminant", "cases"],
  TaggedTemplateExpression: ["tag", "quasi"],
  TemplateLiteral: ["quasis", "expressions"],
  ThrowStatement: ["argument"],
  TryStatement: ["block", "handler", "finalizer"],
  UnaryExpression: ["argument"],
  UpdateExpression: ["argument"],
  VariableDeclaration: ["declarations"],
  VariableDeclarator: ["id", "init"],
  WhileStatement: ["test", "body"],
  WithStatement: ["object", "body"],
  YieldExpression: ["argument"],
}));

export const childrenOf = (node: AstNode): ReadonlyArray<readonly [string, AstNode]> =>
  (VISITOR_KEYS.get(node.type) ?? []).flatMap((key) => {
    const value = node[key];
    const list: ReadonlyArray<unknown> = Array.isArray(value) ? value : [value];

    return list.flatMap((child): ReadonlyArray<readonly [string, AstNode]> => (isNode(child) ? [[key, child]] : []));
  });

export const listOf = (value: unknown): ReadonlyArray<unknown> => (Array.isArray(value) ? value : []);

export const staticSpecifier = (source: AstNode): string | undefined => {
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
