/* oxlint-disable quality/no-unknown-returns, typescript/no-unsafe-type-assertion -- the runtime values of the official claude-code module live together in the one file the alias targets; they carry arbitrary plugin state (unknown), and one untyped body implements each official overloaded function type */
import type {
  Atom,
  AtomFunction,
  Derived,
  DeriveFunction,
  MemberOfFunction,
  ReadFunction,
  StateAddress,
  StateDollar,
  StateRead,
  StateSetOptions,
  StateSetResult,
  UpdateFunction,
} from "claude-code";

type RawState = {
  readonly get: (ref: StateAddress) => Promise<unknown>;
  readonly set: (ref: StateAddress, value: unknown, options?: StateSetOptions) => Promise<unknown>;
};

type Loaded = { readonly value: unknown; readonly token: number };

type Entry = Loaded & {
  readonly tokens: ReadonlyArray<number>;
  readonly values: ReadonlyArray<unknown>;
};

const NOT_A_SOURCE = "read: the source is neither an atom, a derived value nor a state reference";

const NOT_A_TARGET = "update: the target is neither an atom nor a state reference";

const MAX_WRITES = 1000;

const cache = new WeakMap<Derived<unknown>, Entry>();

const stateOf = ($: StateDollar): RawState => $.state as never;

const isAtom = (v: unknown): v is Atom<unknown> =>
  typeof v === "object" && v !== null && Object.hasOwn(v, "initial") && Object.hasOwn(v, "ref") && "ref" in v
  && typeof v.ref === "object" && v.ref !== null;

const isDerived = (v: unknown): v is Derived<unknown> =>
  typeof v === "object" && v !== null && "sources" in v && Array.isArray(v.sources) && "compute" in v
  && typeof v.compute === "function";

const isAddress = (v: unknown): v is StateAddress =>
  typeof v === "object" && v !== null && "plugin" in v && typeof v.plugin === "string" && "key" in v
  && typeof v.key === "string";

const isStateRead = (v: unknown): v is StateRead =>
  typeof v === "object" && v !== null && "version" in v && typeof v.version === "number";

const isSetResult = (v: unknown): v is StateSetResult =>
  typeof v === "object" && v !== null && "isSet" in v && typeof v.isSet === "boolean" && "version" in v
  && typeof v.version === "number";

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

const same = (a: ReadonlyArray<unknown>, b: ReadonlyArray<unknown>): boolean =>
  a.length === b.length && a.every((v, i) => Object.is(v, b[i]));

const unwrap = (a: Atom<unknown>, r: StateRead): unknown => {
  if (a.shape === undefined) {
    return r.value === undefined ? a.initial : r.value;
  }

  const stored = r.value;

  return typeof stored === "object" && stored !== null && "shape" in stored && stored.shape === a.shape
      && "value" in stored
    ? stored.value
    : a.initial;
};

const addressText = (ref: StateAddress): string => JSON.stringify({ plugin: ref.plugin, key: ref.key, id: ref.id });

const readState = async ($: StateDollar, ref: StateAddress, caller: "read" | "update"): Promise<StateRead> => {
  const answer = await stateOf($).get(ref);

  if (!isStateRead(answer)) {
    throw new Error(`${caller}: $.state.get of ${addressText(ref)} did not answer { value, version: number }`);
  }

  return answer;
};

const load = async ($: StateDollar, source: unknown, memo: Map<unknown, Loaded>): Promise<Loaded> => {
  const known = memo.get(source);

  if (known !== undefined) {
    return known;
  }

  let loaded: Loaded;

  if (isAtom(source)) {
    const r = await readState($, source.ref, "read");

    loaded = { value: unwrap(source, r), token: r.version };
  } else if (isDerived(source)) {
    const values: Array<unknown> = [];
    const tokens: Array<number> = [];

    for (const s of source.sources) {
      const child = await load($, s, memo);

      values.push(child.value);

      tokens.push(child.token);
    }

    const hit = cache.get(source);

    if (hit !== undefined && same(hit.tokens, tokens) && same(hit.values, values)) {
      loaded = hit;
    } else {
      const compute = source.compute as (...args: Array<unknown>) => unknown;
      const entry: Entry = { tokens, values, value: compute(...values), token: (hit?.token ?? 0) + 1 };

      cache.set(source, entry);

      loaded = entry;
    }
  } else if (isAddress(source)) {
    const r = await readState($, addressOf(source.plugin, source.key, source.id), "read");

    loaded = { value: r.value, token: r.version };
  } else {
    throw new TypeError(NOT_A_SOURCE);
  }

  memo.set(source, loaded);

  return loaded;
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
  if (!Array.isArray(sources) || !sources.every(isSource)) {
    throw new TypeError("derive: sources must be a list of atoms, derived values and state references");
  }

  if (typeof compute !== "function") {
    throw new TypeError("derive: compute must be a function");
  }

  return Object.freeze({ sources: Object.freeze([...(sources as ReadonlyArray<unknown>)]), compute }) as never;
}) as never;

/** `read($, source)`: the value of an atom (its initial while absent), a derived value or a plain reference, one `$.state.get` per value. */
export const read: ReadFunction = async ($: StateDollar, source: unknown): Promise<unknown> =>
  (await load($, source, new Map())).value;

/** `update($, target, change, options?)`: reads, applies `change`, writes with `ifVersion` and tries again on a miss, at most 1000 writes; resolves what it wrote. */
export const update: UpdateFunction = async (
  $: StateDollar,
  target: unknown,
  change: (value: unknown) => unknown,
  options?: Pick<StateSetOptions, "lasts">,
): Promise<unknown> => {
  if (!isAtom(target) && !isAddress(target)) {
    throw new TypeError(NOT_A_TARGET);
  }

  const ref = isAtom(target) ? target.ref : addressOf(target.plugin, target.key, target.id);
  const extra = options?.lasts === undefined ? {} : { lasts: options.lasts };
  const address = addressText(ref);

  for (let writes = 1; writes <= MAX_WRITES; writes++) {
    const r = await readState($, ref, "update");

    const next = change(isAtom(target) ? unwrap(target, r) : r.value);

    const stored = isAtom(target) && target.shape !== undefined ? { shape: target.shape, value: next } : next;

    const answer = await stateOf($).set(ref, stored, { ifVersion: r.version, ...extra });

    if (!isSetResult(answer)) {
      throw new Error(`update: $.state.set of ${address} did not answer { isSet: boolean, version: number }`);
    }

    if (answer.isSet) {
      return next;
    }
  }

  throw new Error(`update: ${address} was not written after ${MAX_WRITES} attempts`);
};
