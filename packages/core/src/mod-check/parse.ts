import { stripTypeScriptTypes } from "node:module";
import { parseModule } from "meriyah";
import { isRecord } from "../json-guards.js";
import type { AstNode } from "./ast.js";
import { isNode, listOf } from "./ast.js";

export interface ModuleRequest {
  readonly value: string;
  readonly start: number;
}

export interface StaticImport {
  readonly request: ModuleRequest;
  readonly locals: ReadonlyArray<string>;
}

export interface StaticExport {
  readonly request: ModuleRequest | undefined;
  readonly names: ReadonlyArray<string>;
  readonly reExportsAll: boolean;
}

export type Parsed =
  | {
    readonly program: AstNode;
    readonly imports: ReadonlyArray<StaticImport>;
    readonly exports: ReadonlyArray<StaticExport>;
  }
  | { readonly error: string };

const nameOf = (value: unknown): string | undefined => {
  if (!isRecord(value)) {
    return undefined;
  }

  const name = value["type"] === "Literal" ? value["value"] : value["name"];

  return typeof name === "string" ? name : undefined;
};

const requestOf = (source: unknown): ModuleRequest | undefined =>
  isNode(source) && typeof source["value"] === "string" ? { value: source["value"], start: source.start } : undefined;

const boundNames = (pattern: unknown): ReadonlyArray<string> => {
  if (!isNode(pattern)) {
    return [];
  }

  switch (pattern.type) {
    case "Identifier":
      return typeof pattern["name"] === "string" ? [pattern["name"]] : [];
    case "ObjectPattern":
      return listOf(pattern["properties"]).flatMap((property) =>
        boundNames(isNode(property) && property.type === "Property" ? property["value"] : property)
      );
    case "ArrayPattern":
      return listOf(pattern["elements"]).flatMap(boundNames);
    case "AssignmentPattern":
      return boundNames(pattern["left"]);
    case "RestElement":
      return boundNames(pattern["argument"]);
    default:
      return [];
  }
};

const declaredNames = (declaration: unknown): ReadonlyArray<string> => {
  if (!isNode(declaration)) {
    return [];
  }

  if (declaration.type === "VariableDeclaration") {
    return listOf(declaration["declarations"]).flatMap((declarator) =>
      isNode(declarator) ? boundNames(declarator["id"]) : []
    );
  }

  return boundNames(declaration["id"]);
};

const importOf = (node: AstNode): StaticImport | undefined => {
  const request = requestOf(node["source"]);

  return request === undefined ? undefined : {
    request,
    locals: listOf(node["specifiers"]).flatMap((specifier) =>
      isNode(specifier) ? [nameOf(specifier["local"])].filter((name) => name !== undefined) : []
    ),
  };
};

const exportOf = (node: AstNode): StaticExport | undefined => {
  const request = requestOf(node["source"]);

  if (node.type === "ExportAllDeclaration") {
    const exported = nameOf(node["exported"]);

    return { request, names: exported === undefined ? [] : [exported], reExportsAll: exported === undefined };
  }

  if (node.type !== "ExportNamedDeclaration") {
    return undefined;
  }

  const specified = listOf(node["specifiers"]).flatMap((specifier) =>
    isNode(specifier) ? [nameOf(specifier["exported"])].filter((name) => name !== undefined) : []
  );

  return { request, names: [...declaredNames(node["declaration"]), ...specified], reExportsAll: false };
};

/**
 * Parses a mod as an ES module and reads its static imports and exports from the top-level statements.
 *
 * @param code - JavaScript source.
 * @returns The program with the static module information, or the parser's message when the source is not an ES module.
 */
export const parse = (code: string, file = "mod.js"): Parsed => {
  let program: unknown;

  try {
    const source = /\.[cm]?tsx?$/.test(file) ? stripTypeScriptTypes(code) : code;

    program = parseModule(source, { ranges: true, next: true, preserveParens: true });
  } catch (error) {
    return { error: error instanceof Error ? error.message : String(error) };
  }

  if (!isNode(program)) {
    return { error: "the parser returned no program" };
  }

  const body = listOf(program["body"]).filter(isNode);

  return {
    program,
    imports: body.filter((node) => node.type === "ImportDeclaration").flatMap((node) => importOf(node) ?? []),
    exports: body.flatMap((node) => exportOf(node) ?? []),
  };
};
