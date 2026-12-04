import { isGlobalThis, TRANSPARENT } from "./access.js";
import type { AstNode } from "./ast.js";
import { isNode, listOf } from "./ast.js";
import { varScope } from "./binder.js";
import type { Scope, Use } from "./scope.js";
import { bindingScope, isBound } from "./scope.js";

export interface Alias {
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

export const aliasesOf = (node: AstNode, scope: Scope): ReadonlyArray<Alias> => {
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

export interface Write {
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

export const writesOf = (node: AstNode, scope: Scope): ReadonlyArray<Write> => {
  const target = node.type === "AssignmentExpression" || node.type === "ForInStatement"
      || node.type === "ForOfStatement"
    ? node["left"]
    : node.type === "UpdateExpression"
    ? node["argument"]
    : undefined;

  return writtenNames(target).map((name) => ({ name, scope, at: node.start }));
};

export const isAliasUse = (use: Use, aliases: ReadonlyArray<Alias>, writes: ReadonlyArray<Write>): boolean => {
  const scope = bindingScope(use.scope, use.via, use.node.start);

  return scope !== undefined
    && !scope.repeated.has(use.via)
    && !writes.some((write) => write.name === use.via && bindingScope(write.scope, write.name, write.at) === scope)
    && aliases.some((alias) =>
      alias.scope === scope && alias.name === use.via && !isBound(alias.site, "globalThis", alias.at)
    );
};
