import { visitorKeys } from "oxc-parser";
import type { JsonRecord } from "../json-guards.js";
import { isRecord } from "../json-guards.js";

export type AstNode = JsonRecord & { readonly type: string; readonly start: number };

/** A relative import specifier: starts with "./" or "../". */
export const isRelativeSpecifier: (id: string) => boolean = (id) => id.startsWith("./") || id.startsWith("../");

export const isNode = (value: unknown): value is AstNode =>
  isRecord(value) && typeof value["type"] === "string" && typeof value["start"] === "number";

export const childrenOf = (node: AstNode): ReadonlyArray<readonly [string, AstNode]> =>
  (visitorKeys[node.type] ?? []).flatMap((key) => {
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
