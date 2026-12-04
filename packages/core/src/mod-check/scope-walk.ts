import { accesses, qualifiedUse, unwrapped } from "./access.js";
import type { Alias, Write } from "./alias.js";
import { aliasesOf, isAliasUse, writesOf } from "./alias.js";
import type { AstNode } from "./ast.js";
import { childrenOf, isNode } from "./ast.js";
import { childScope, enter, isReference, isSkipped } from "./binder.js";
import type { Scope, Use } from "./scope.js";
import { bind, newScope } from "./scope.js";

export { WATCHED } from "./access.js";

export { isBound } from "./scope.js";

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
