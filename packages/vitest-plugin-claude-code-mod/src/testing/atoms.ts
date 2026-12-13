/* oxlint-disable typescript/no-unsafe-type-assertion --the runtime values of the official claude-code module live together in the one file the alias targets, and one untyped body implements each official overloaded function type */
import type { Atom, AtomFunction, Derived, DeriveFunction, MemberOfFunction, StateAddress } from "claude-code";

const isAtom = (v: unknown): v is Atom<unknown> =>
  typeof v === "object" && v !== null && Object.hasOwn(v, "initial") && Object.hasOwn(v, "ref") && "ref" in v
  && typeof v.ref === "object" && v.ref !== null;

const isDerived = (v: unknown): v is Derived<unknown> =>
  typeof v === "object" && v !== null && "sources" in v && Array.isArray(v.sources) && "compute" in v
  && typeof v.compute === "function";

const isAddress = (v: unknown): v is StateAddress =>
  typeof v === "object" && v !== null && "plugin" in v && typeof v.plugin === "string" && "key" in v
  && typeof v.key === "string";

const isSource = (v: unknown): boolean => isAtom(v) || isDerived(v) || isAddress(v);

const addressOf = (plugin: string, key: string, id: string | undefined): StateAddress =>
  Object.freeze(id === undefined ? { plugin, key } : { plugin, key, id });

const atomOf = (ref: StateAddress, initial: unknown, shape: string | undefined): Atom<unknown> =>
  Object.freeze(shape === undefined ? { ref, initial } : { ref, initial, shape });

const shapeOf = (options: unknown): string | undefined => {
  if (options === undefined) {
    return undefined;
  }

  if (typeof options === "object" && options !== null && "shape" in options && typeof options.shape === "string") {
    return options.shape;
  }

  throw new TypeError("atom: options.shape must be a string");
};

/** `atom(ref, initial, options?)`: a frozen named value with its initial; given `{ shape }`, kept under that tag. Pure. */
export const atom: AtomFunction = (ref: unknown, initial: unknown, options?: unknown): Atom<unknown> => {
  if (!isAddress(ref)) {
    throw new TypeError("atom: ref must be { plugin, key, id? } with a string plugin and key");
  }

  const id: unknown = ref.id;

  if (id !== undefined && typeof id !== "string") {
    throw new TypeError("atom: ref.id must be a string when given");
  }

  return atomOf(addressOf(ref.plugin, ref.key, id), initial, shapeOf(options));
};

/** `memberOf(family, e)`: the member of a family atom or family reference keyed by `e.requestId`. Pure. */
export const memberOf: MemberOfFunction = ((family: unknown, e: unknown): Atom<unknown> | StateAddress => {
  const requestId: unknown = typeof e === "object" && e !== null && "requestId" in e ? e.requestId : undefined;

  if (typeof requestId !== "string" || requestId === "") {
    throw new TypeError("memberOf: e.requestId must be a non-empty string");
  }

  if (isAtom(family)) {
    return atomOf(addressOf(family.ref.plugin, family.ref.key, requestId), family.initial, family.shape);
  }

  if (isAddress(family)) {
    return addressOf(family.plugin, family.key, requestId);
  }

  throw new TypeError("memberOf: the family is neither an atom nor a state reference");
}) as never;

/** `derive(sources, compute)`: a frozen description of a value computed from atoms, derived values and references. Pure. */
export const derive: DeriveFunction = ((sources: unknown, compute: unknown): Derived<unknown> => {
  if (!Array.isArray(sources)) {
    throw new TypeError("derive: sources must be a list of atoms, derived values and state references");
  }

  const list: ReadonlyArray<unknown> = sources;

  if (!list.every(isSource)) {
    throw new TypeError("derive: sources must be a list of atoms, derived values and state references");
  }

  if (typeof compute !== "function") {
    throw new TypeError("derive: compute must be a function");
  }

  return Object.freeze({ sources: Object.freeze([...list]), compute }) as never;
}) as never;
