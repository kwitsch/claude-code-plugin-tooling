/* oxlint-disable quality/no-known-value-widening, quality/no-unknown-returns -- the generator walks an untyped AST (Data) and returns tables keyed by event and member names */
import { parseSync } from "oxc-parser";
import type { Data } from "./payload.js";
import { isData } from "./payload.js";

/** The shape family of a member's declared type. `other` means the generator cannot tell, or the type has no usable sample. */
export type Kind = "string" | "number" | "boolean" | "list" | "object" | "other";

/** A required member: its kind and a value of that kind (`undefined` for `other`). */
export interface Member {
  readonly kind: Kind;
  readonly sample: unknown;
}

/** One shape an event's declaration allows. `open` means part of it could not be resolved. */
export interface Alternative {
  readonly required: Readonly<Record<string, Member>>;
  readonly open: boolean;
}

/** Per event name, the alternatives of its declared input or result. */
export type EventSchemas = Readonly<Record<string, ReadonlyArray<Alternative>>>;

type Declarations = ReadonlyMap<string, ReadonlyArray<Data>>;

const OPEN: Alternative = { required: {}, open: true };
const OTHER: Member = { kind: "other", sample: undefined };
const MAX_ALTERNATIVES = 64;

const listOf = (value: unknown): ReadonlyArray<unknown> => Array.isArray(value) ? value : [];

const nameOf = (node: unknown): string | undefined =>
  isData(node) && typeof node.name === "string" ? node.name : undefined;

const unwrap = (type: unknown): unknown =>
  isData(type) && (type.type === "TSTypeAnnotation" || type.type === "TSParenthesizedType")
    ? unwrap(type.typeAnnotation)
    : type;

const collect = (items: unknown, into: Map<string, Array<Data>>): void => {
  for (const item of listOf(items)) {
    if (!isData(item)) {
      continue;
    }

    const declaration = item.type === "ExportNamedDeclaration" && isData(item.declaration) ? item.declaration : item;
    const name = nameOf(declaration.id);

    if (
      (declaration.type === "TSTypeAliasDeclaration" || declaration.type === "TSInterfaceDeclaration")
      && name !== undefined
    ) {
      into.set(name, [...(into.get(name) ?? []), declaration]);
    } else if (declaration.type === "TSModuleDeclaration" && isData(declaration.body)) {
      collect(declaration.body.body, into);
    }
  }
};

const keyOf = (member: Data): string | undefined => {
  const key = member.key;

  if (member.computed === true || !isData(key)) {
    return undefined;
  }

  return key.type === "Identifier"
    ? nameOf(key)
    : key.type === "Literal" && typeof key.value === "string"
    ? key.value
    : undefined;
};

const hasArguments = (node: Data): boolean => isData(node.typeArguments) || isData(node.typeParameters);

const referenceName = (node: Data): string | undefined =>
  isData(node.typeName) && node.typeName.type === "Identifier" ? nameOf(node.typeName) : undefined;

const literalMember = (literal: unknown): Member => {
  if (!isData(literal) || literal.type !== "Literal") {
    return OTHER;
  }

  const value = literal.value;

  return typeof value === "string"
    ? { kind: "string", sample: value }
    : typeof value === "number"
    ? { kind: "number", sample: value }
    : typeof value === "boolean"
    ? { kind: "boolean", sample: value }
    : OTHER;
};

const kindOf = (type: unknown, decls: Declarations, seen: ReadonlySet<string>): Member => {
  const node = unwrap(type);

  if (!isData(node)) {
    return OTHER;
  }

  switch (node.type) {
    case "TSStringKeyword":
    case "TSTemplateLiteralType":
      return { kind: "string", sample: "x" };
    case "TSNumberKeyword":
      return { kind: "number", sample: 0 };
    case "TSBooleanKeyword":
      return { kind: "boolean", sample: true };
    case "TSArrayType":
    case "TSTupleType":
      return { kind: "list", sample: [] };
    case "TSTypeLiteral":
      return Object.keys(membersOf(node.members, decls)).length === 0 ? { kind: "object", sample: {} } : OTHER;
    case "TSLiteralType":
      return literalMember(node.literal);
    case "TSUnionType": {
      const parts = listOf(node.types).map((part) => kindOf(part, decls, seen));
      const first = parts[0];

      return first !== undefined && first.kind !== "other" && parts.every((part) => part.kind === first.kind)
        ? first
        : OTHER;
    }
    case "TSTypeReference": {
      const name = referenceName(node);

      if (name === "Array" || name === "ReadonlyArray") {
        return { kind: "list", sample: [] };
      }

      const alias = name === undefined ? undefined : decls.get(name)?.[0];

      return name !== undefined && alias !== undefined && alias.type === "TSTypeAliasDeclaration"
          && !seen.has(name) && !hasArguments(node) && !isData(alias.typeParameters)
        ? kindOf(alias.typeAnnotation, decls, new Set([...seen, name]))
        : OTHER;
    }
    default:
      return OTHER;
  }
};

const membersOf = (list: unknown, decls: Declarations): Readonly<Record<string, Member>> => {
  const required: Record<string, Member> = {};

  for (const member of listOf(list)) {
    if (!isData(member) || member.type !== "TSPropertySignature" || member.optional === true) {
      continue;
    }

    const key = keyOf(member);
    const type = unwrap(member.typeAnnotation);

    if (key === undefined || (isData(type) && type.type === "TSUndefinedKeyword")) {
      continue;
    }

    required[key] = kindOf(type, decls, new Set());
  }

  return required;
};

const cross = (left: ReadonlyArray<Alternative>, right: ReadonlyArray<Alternative>): ReadonlyArray<Alternative> =>
  left.length * right.length > MAX_ALTERNATIVES
    ? [OPEN]
    : left.flatMap((a) => right.map((b) => ({ required: { ...a.required, ...b.required }, open: a.open || b.open })));

const referenceOf = (node: Data, decls: Declarations, seen: ReadonlySet<string>): ReadonlyArray<Alternative> => {
  const name = referenceName(node);
  const declared = name === undefined ? undefined : decls.get(name);
  const first = declared?.[0];

  if (name === undefined || declared === undefined || first === undefined || seen.has(name) || hasArguments(node)) {
    return [OPEN];
  }

  const inside = new Set([...seen, name]);

  if (declared.some((declaration) => isData(declaration.typeParameters))) {
    return [OPEN];
  }

  if (first.type === "TSTypeAliasDeclaration") {
    return alternativesOf(first.typeAnnotation, decls, inside);
  }

  const own: Alternative = {
    required: Object.fromEntries(
      declared.flatMap((declaration) =>
        Object.entries(membersOf(isData(declaration.body) ? declaration.body.body : [], decls))
      ),
    ),
    open: false,
  };

  return declared
    .flatMap((declaration) => listOf(declaration.extends))
    .reduce<ReadonlyArray<Alternative>>(
      (all, parent) =>
        cross(
          all,
          isData(parent)
            ? alternativesOf(
              { type: "TSTypeReference", typeName: parent.expression, typeArguments: parent.typeArguments },
              decls,
              inside,
            )
            : [OPEN],
        ),
      [own],
    );
};

const alternativesOf = (type: unknown, decls: Declarations, seen: ReadonlySet<string>): ReadonlyArray<Alternative> => {
  const node = unwrap(type);

  if (!isData(node)) {
    return [OPEN];
  }

  switch (node.type) {
    case "TSTypeLiteral":
      return [{ required: membersOf(node.members, decls), open: false }];
    case "TSTypeReference":
      return referenceOf(node, decls, seen);
    case "TSUnionType":
      return listOf(node.types).flatMap((part) => alternativesOf(part, decls, seen));
    case "TSIntersectionType":
      return listOf(node.types).reduce<ReadonlyArray<Alternative>>(
        (all, part) => cross(all, alternativesOf(part, decls, seen)),
        [{ required: {}, open: false }],
      );
    default:
      return [OPEN];
  }
};

/**
 * Parses the text of `claude-code.d.ts` and returns, for every event of `map`, the alternatives its declared type allows.
 * A node the generator cannot resolve becomes an `open` alternative instead of a wrong schema; a missing `map` alias or a parse error throws.
 */
export const eventSchemas = (source: string, map: "EngineEventOf" | "EngineResultOf"): EventSchemas => {
  const parsed = parseSync("claude-code.d.ts", source, { lang: "ts" });
  const failure = parsed.errors[0];

  if (failure !== undefined) {
    throw new Error(`claude-code.d.ts does not parse: ${failure.message}`);
  }

  const program: unknown = parsed.program;
  const decls = new Map<string, Array<Data>>();

  collect(isData(program) ? program.body : [], decls);

  const alias = decls.get(map)?.[0];
  const literal = alias === undefined ? undefined : unwrap(alias.typeAnnotation);

  if (!isData(literal) || literal.type !== "TSTypeLiteral") {
    throw new Error(`${map} is not declared as a type literal in claude-code.d.ts`);
  }

  const schemas: Record<string, ReadonlyArray<Alternative>> = {};

  for (const member of listOf(literal.members)) {
    const key = isData(member) && member.type === "TSPropertySignature" ? keyOf(member) : undefined;

    if (isData(member) && key !== undefined) {
      schemas[key] = alternativesOf(member.typeAnnotation, decls, new Set());
    }
  }

  return schemas;
};
