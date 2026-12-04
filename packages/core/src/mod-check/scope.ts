import type { AstNode } from "./ast.js";

export interface Scope {
  readonly parent: Scope | undefined;
  readonly isFunction: boolean;
  readonly names: Map<string, number>;
  readonly repeated: Set<string>;
}

export interface Use {
  readonly node: AstNode;
  readonly name: string;
  readonly via: string;
  readonly scope: Scope;
  readonly hoisted?: true;
  readonly typeofOperand?: true;
  readonly aliased?: true;
}

export const newScope = (parent: Scope | undefined, isFunction: boolean): Scope => ({
  parent,
  isFunction,
  names: new Map(),
  repeated: new Set(),
});

export const bind = (scope: Scope, name: string, from: number): void => {
  if (scope.names.has(name)) {
    scope.repeated.add(name);
  }

  scope.names.set(name, Math.min(scope.names.get(name) ?? from, from));
};

export const bindingScope = (scope: Scope, name: string, at: number): Scope | undefined => {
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
