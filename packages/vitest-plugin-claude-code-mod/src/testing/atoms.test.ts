/* oxlint-disable typescript/no-unsafe-type-assertion -- the error cases hand the helpers deliberately malformed values, which the official types refuse */
import type { Atom, Derived, StateAddress } from "claude-code";
import { atom, derive, memberOf } from "claude-code";
import { describe, expect, it } from "vitest";

const COUNT = { plugin: "atoms", key: "count" } as const;
const BOARD = { plugin: "atoms", key: "board" } as const;
const RAW = { plugin: "atoms", key: "raw" } as const;
const IS_OPEN = { plugin: "atoms", key: "isOpen" } as const;
const EMPTY: Array<number> = [];

const looseAtom: (ref: unknown, initial: unknown, options?: unknown) => Atom<unknown> = atom as never;
const looseDerive: (sources: unknown, compute: unknown) => Derived<unknown> = derive as never;
const looseMemberOf: (family: unknown, e: unknown) => Atom<unknown> | StateAddress = memberOf as never;
const plusOne = (n: number): number => n + 1;
const joinCountRaw = (n: number, raw: string | undefined): string => `${n}${raw ?? ""}`;

describe("atom", () => {
  it("builds a frozen atom with a copy of the ref", () => {
    const count = atom(COUNT, 0);

    expect(count).toEqual({ ref: { plugin: "atoms", key: "count" }, initial: 0 });

    expect(Object.isFrozen(count)).toBe(true);

    expect(Object.isFrozen(count.ref)).toBe(true);

    expect(count.ref).not.toBe(COUNT);
  });

  it("keeps the shape of a shaped atom", () => {
    expect(atom(BOARD, EMPTY, { shape: "v2" })).toEqual({
      ref: { plugin: "atoms", key: "board" },
      initial: [],
      shape: "v2",
    });
  });

  it("keeps a string id and drops the other fields of the ref", () => {
    expect(looseAtom({ plugin: "atoms", key: "isOpen", id: "r1", extra: 1 }, false)).toEqual({
      ref: { plugin: "atoms", key: "isOpen", id: "r1" },
      initial: false,
    });
  });

  it("refuses a ref without string plugin and key, a non-string id and a non-string shape", () => {
    expect(() => looseAtom({ plugin: 1, key: "count" }, 0)).toThrow(TypeError);

    expect(() => looseAtom({ plugin: "atoms" }, 0)).toThrow(TypeError);

    expect(() => looseAtom({ plugin: "atoms", key: "count", id: 1 }, 0)).toThrow(TypeError);

    expect(() => looseAtom(BOARD, EMPTY, { shape: 1 })).toThrow(TypeError);

    expect(() => looseAtom(BOARD, EMPTY, null)).toThrow(TypeError);
  });
});

describe("derive", () => {
  it("builds a frozen description over a frozen copy of the sources", () => {
    const count = atom(COUNT, 0);
    const sources = [count, RAW] as const;
    const joined = derive(sources, joinCountRaw);

    expect(joined.sources).toEqual([count, RAW]);

    expect(joined.sources).not.toBe(sources);

    expect(joined.compute).toBe(joinCountRaw);

    expect(Object.isFrozen(joined)).toBe(true);

    expect(Object.isFrozen(joined.sources)).toBe(true);
  });

  it("takes a derived value as a source", () => {
    const doubled = derive([atom(COUNT, 0)], (n) => n * 2);

    expect(derive([doubled], plusOne).sources).toEqual([doubled]);
  });

  it("refuses sources that are not a list of atoms, derived values and references, and a compute that is not a function", () => {
    expect(() => looseDerive("count", () => 0)).toThrow(TypeError);

    expect(() => looseDerive([{ nope: 1 }], () => 0)).toThrow(TypeError);

    expect(() => looseDerive([RAW], "compute")).toThrow(TypeError);
  });
});

describe("memberOf", () => {
  it("keys the member of an atom's family by requestId", () => {
    const member = memberOf(atom(IS_OPEN, false), { requestId: "r1" });

    expect(member).toEqual({ ref: { plugin: "atoms", key: "isOpen", id: "r1" }, initial: false });

    expect(Object.isFrozen(member)).toBe(true);

    expect(Object.isFrozen(member.ref)).toBe(true);
  });

  it("keeps the shape of a shaped family atom", () => {
    expect(looseMemberOf(atom(BOARD, EMPTY, { shape: "v2" }), { requestId: "r1" })).toEqual({
      ref: { plugin: "atoms", key: "board", id: "r1" },
      initial: [],
      shape: "v2",
    });
  });

  it("keys a plain family reference by requestId and drops its other fields", () => {
    expect(memberOf(IS_OPEN, { requestId: "r2" })).toEqual({ plugin: "atoms", key: "isOpen", id: "r2" });

    expect(looseMemberOf({ ...IS_OPEN, id: "old", extra: 1 }, { requestId: "r3" })).toEqual({
      plugin: "atoms",
      key: "isOpen",
      id: "r3",
    });
  });

  it("refuses a missing or empty requestId", () => {
    const refusal = new TypeError("memberOf: e.requestId must be a non-empty string");

    expect(() => looseMemberOf(IS_OPEN, {})).toThrow(refusal);

    expect(() => looseMemberOf(IS_OPEN, undefined)).toThrow(refusal);

    expect(() => memberOf(IS_OPEN, { requestId: "" })).toThrow(refusal);
  });

  it("refuses a family that is neither an atom nor a state reference", () => {
    expect(() => looseMemberOf({}, { requestId: "r1" })).toThrow(
      new TypeError("memberOf: the family is neither an atom nor a state reference"),
    );
  });
});
