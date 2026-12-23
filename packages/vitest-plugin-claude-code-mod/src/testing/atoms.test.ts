/* oxlint-disable vitest/no-standalone-expect, quality/no-unknown-returns, typescript/no-unsafe-type-assertion -- tests are declared through the kit's own test, which the rule does not recognise as a test block; the error cases hand the helpers deliberately malformed values, and the kit's looser $ and test doubles stand in for the official StateDollar; the loose read and update stand-ins resolve arbitrary plugin state */
import type { Atom, Derived, StateAddress, StateDollar } from "claude-code";
import { atom, derive, memberOf, read, update } from "claude-code";
import { describe, expect, it } from "vitest";
import type { Plugin } from "./api-types.js";
import type { RuntimeHookApi, RuntimeOn } from "./hooks.js";
import { createKit } from "./kit.js";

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
const looseRead: ($: StateDollar, source: unknown) => Promise<unknown> = read as never;
const looseUpdate: ($: StateDollar, target: unknown, change: (value: unknown) => unknown) => Promise<unknown> =
  update as never;

const asState = ($: RuntimeHookApi): StateDollar => $ as never;

const answering = (
  get: (ref: StateAddress) => Promise<unknown>,
  set: () => Promise<unknown> = () => Promise.reject(new Error("unexpected $.state.set")),
): StateDollar =>
  ({
    state: {
      get,
      set,
    },
  }) as never;

const standing = (value: unknown, version: number): StateDollar => answering(() => Promise.resolve({ value, version }));

const refusing: StateDollar = {
  state: {
    get: () => Promise.reject(new Error("unexpected $.state.get")),
    set: () => Promise.reject(new Error("unexpected $.state.set")),
  },
};

const atOne = (): Promise<{ readonly value: number; readonly version: number }> =>
  Promise.resolve({ value: 1, version: 1 });

const COUNT_ADDRESS = "{\"plugin\":\"atoms\",\"key\":\"count\"}";

const RAW_ADDRESS = "{\"plugin\":\"atoms\",\"key\":\"raw\"}";

const IS_OPEN_R1_ADDRESS = "{\"plugin\":\"atoms\",\"key\":\"isOpen\",\"id\":\"r1\"}";

const malformed = (address: string): string =>
  `update: $.state.set of ${address} did not answer { isSet: boolean, version: number }`;

const unanswered = (caller: "read" | "update", address: string): string =>
  `${caller}: $.state.get of ${address} did not answer { value, version: number }`;

const MISS = { isSet: false, version: 2 } as const;

const text = async (p: Promise<unknown>): Promise<string> => {
  const answer = await p;

  if (typeof answer !== "object" || answer === null || !("text" in answer) || typeof answer.text !== "string") {
    throw new TypeError("the answer has no text");
  }

  return answer.text;
};

const { test } = createKit({ modules: [new URL("./mods/atoms.ts", import.meta.url)], plugin: "atoms" });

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

describe("read and update", () => {
  it("reject a source or target that is neither an atom nor a state reference", async () => {
    await expect(looseRead(refusing, { nope: 1 })).rejects.toThrow(
      new TypeError("read: the source is neither an atom, a derived value nor a state reference"),
    );

    await expect(looseUpdate(refusing, derive([RAW], (raw) => raw), (v) => v)).rejects.toThrow(
      new TypeError("update: the target is neither an atom nor a state reference"),
    );

    await expect(looseUpdate(refusing, { nope: 1 }, (v) => v)).rejects.toThrow(TypeError);
  });

  it("reuse a derived result only for equal source versions and equal source values", async () => {
    let computes = 0;
    const upper = derive([RAW], (raw) => {
      computes++;

      return String(raw).toUpperCase();
    });

    expect(await read(standing("a", 1), upper)).toBe("A");

    expect(await read(standing("a", 1), upper)).toBe("A");

    expect(computes).toBe(1);

    expect(await read(standing("b", 1), upper)).toBe("B");

    expect(computes).toBe(2);

    expect(await read(standing("b", 2), upper)).toBe("B");

    expect(computes).toBe(3);
  });

  it("reject a read whose compute throws and keep no cached result", async () => {
    let calls = 0;
    const broken = derive([RAW], () => {
      calls++;

      throw new Error("compute broke");
    });

    await expect(read(standing("x", 1), broken)).rejects.toThrow("compute broke");

    await expect(read(standing("x", 1), broken)).rejects.toThrow("compute broke");

    expect(calls).toBe(2);
  });

  it("read a derived value over a derived value and a raw reference that holds nothing", async () => {
    const inner = derive([RAW], (raw) => raw ?? "none");

    expect(await read(standing(undefined, 0), derive([inner, RAW], (a, b) => `${a}/${String(b)}`))).toBe(
      "none/undefined",
    );
  });

  it("read each node of a 20-level diamond once", async () => {
    let gets = 0;
    let computes = 0;
    const $ = answering(() => {
      gets++;

      return Promise.resolve({ value: 1, version: 1 });
    });
    const sum = (a: number, b: number): number => {
      computes++;

      return a + b;
    };
    const d0 = atom(COUNT, 0);
    let top = looseDerive([d0, d0], sum);

    for (let level = 2; level <= 20; level++) {
      top = looseDerive([top, top], sum);
    }

    expect(await read($, top)).toBe(2 ** 20);

    expect(gets).toBe(1);

    expect(computes).toBe(20);

    expect(await read($, top)).toBe(2 ** 20);

    expect(gets).toBe(2);

    expect(computes).toBe(20);
  });

  it("compute again when another read rebuilt a shared inner value in place", async () => {
    let stored = { value: "1", version: 1 };
    let computes = 0;
    const box = { n: 0 };
    const $ = answering(() => Promise.resolve(stored));
    const inner = derive([RAW], (raw) => {
      box.n = Number(raw);

      return box;
    });
    const outer = derive([inner], (held) => {
      computes++;

      return held.n * 10;
    });

    expect(await read($, outer)).toBe(10);

    stored = { value: "2", version: 2 };

    expect(await read($, inner)).toBe(box);

    expect(await read($, outer)).toBe(20);

    expect(computes).toBe(2);
  });

  it("keep the revision that came with an inner value while a read waits on another source", async () => {
    let version = 1;
    let computes = 0;
    const raw = Promise.withResolvers<{ value: string; version: number }>();
    const requested = Promise.withResolvers<void>();
    const $ = answering((ref) => {
      if (ref.key === "raw") {
        requested.resolve();

        return raw.promise;
      }

      return Promise.resolve({ value: 0, version });
    });
    const inner = derive([COUNT], () => "same");
    const outer = derive([inner, RAW], (a, b) => {
      computes++;

      return `${a}/${String(b)}`;
    });
    const first = read($, outer);

    await requested.promise;

    version = 2;

    await read($, inner);

    raw.resolve({ value: "x", version: 1 });

    expect(await first).toBe("same/x");

    expect(computes).toBe(1);

    expect(await read($, outer)).toBe("same/x");

    expect(computes).toBe(2);
  });

  it("give every path of one read the same value of a node", async () => {
    let gets = 0;
    const $ = answering(() => {
      gets++;

      return Promise.resolve({ value: gets, version: gets });
    });
    const a = atom(COUNT, 0);
    const copy = derive([a], (x) => x);
    const outer = derive([copy, a], (x, y) => [x, y]);

    expect(await read($, outer)).toEqual([1, 1]);

    expect(gets).toBe(1);

    expect(await read($, outer)).toEqual([2, 2]);

    expect(gets).toBe(2);
  });

  it("keep nothing loaded by a failed read for the next one", async () => {
    let count = { value: 1, version: 1 };
    let refused = false;
    const $ = answering((ref) => {
      if (ref.key !== "raw") {
        return Promise.resolve(count);
      }

      if (!refused) {
        refused = true;

        return Promise.reject(new Error("raw broke"));
      }

      return Promise.resolve({ value: "x", version: 1 });
    });
    const outer = derive([atom(COUNT, 0), RAW], joinCountRaw);

    await expect(read($, outer)).rejects.toThrow("raw broke");

    count = { value: 2, version: 2 };

    expect(await read($, outer)).toBe("2x");
  });

  it("load equal refs held by different objects separately", async () => {
    let gets = 0;
    const $ = answering(() => {
      gets++;

      return Promise.resolve({ value: undefined, version: 0 });
    });
    const all = derive([atom(COUNT, 7), atom(COUNT, 8), COUNT], (a, b, c) => [a, b, c]);

    expect(await read($, all)).toEqual([7, 8, undefined]);

    expect(gets).toBe(3);
  });

  it.each([
    undefined,
    null,
    {},
    { isSet: "yes", version: 1 },
    { isSet: true },
    { isSet: false },
    { isSet: true, version: "1" },
  ])("reject a malformed set answer %j on the first call", async (answer: unknown) => {
    let sets = 0;
    const $ = answering(atOne, () => {
      sets++;

      return sets > 1 ? Promise.reject(new Error("a second $.state.set")) : Promise.resolve(answer);
    });

    await expect(looseUpdate($, atom(COUNT, 0), (v) => Number(v) + 1)).rejects.toThrow(
      new Error(malformed(COUNT_ADDRESS)),
    );

    expect(sets).toBe(1);
  });

  it.each<[string, unknown]>([
    [COUNT_ADDRESS, atom(COUNT, 0)],
    [IS_OPEN_R1_ADDRESS, memberOf(atom(IS_OPEN, false), { requestId: "r1" })],
    [RAW_ADDRESS, RAW],
    [IS_OPEN_R1_ADDRESS, { ...IS_OPEN, id: "r1" }],
  ])("name the address %s of a malformed set answer", async (address, target) => {
    const $ = answering(atOne, () => Promise.resolve(undefined));

    await expect(looseUpdate($, target, (v) => v)).rejects.toThrow(new Error(malformed(address)));
  });

  it("reject a malformed set answer without printing a stored value", async () => {
    const $ = answering(
      () => Promise.resolve({ value: "stored-marker", version: 1 }),
      () => Promise.resolve({ isSet: "yes", version: 1, value: "answer-marker" }),
    );

    await expect(looseUpdate($, RAW, () => "next-marker")).rejects.toThrow(new Error(malformed(RAW_ADDRESS)));
  });

  it.each([1, 999])("resolve the write that lands after %i missed writes", async (misses) => {
    let sets = 0;
    const $ = answering(atOne, () => {
      sets++;

      return Promise.resolve(sets > misses ? { isSet: true, version: 3 } : MISS);
    });

    expect(await looseUpdate($, atom(COUNT, 0), (v) => Number(v) + 1)).toBe(2);

    expect(sets).toBe(misses + 1);
  });

  it("reject an update after 1000 missed writes", async () => {
    let gets = 0;
    let changes = 0;
    let sets = 0;
    const $ = answering(
      () => {
        gets++;

        return atOne();
      },
      () => {
        sets++;

        return sets > 1000 ? Promise.reject(new Error("a 1001st $.state.set")) : Promise.resolve(MISS);
      },
    );
    const change = (v: unknown): number => {
      changes++;

      return Number(v) + 1;
    };

    await expect(looseUpdate($, atom(COUNT, 0), change)).rejects.toThrow(
      new Error(`update: ${COUNT_ADDRESS} was not written after 1000 attempts`),
    );

    expect([gets, changes, sets]).toEqual([1000, 1000, 1000]);
  });

  it("reject a malformed set answer to the 1000th write with the answer error", async () => {
    let sets = 0;
    const $ = answering(atOne, () => {
      sets++;

      if (sets > 1000) {
        return Promise.reject(new Error("a 1001st $.state.set"));
      }

      return Promise.resolve(sets === 1000 ? undefined : MISS);
    });

    await expect(looseUpdate($, atom(COUNT, 0), (v) => Number(v) + 1)).rejects.toThrow(
      new Error(malformed(COUNT_ADDRESS)),
    );

    expect(sets).toBe(1000);
  });

  it.each([
    undefined,
    null,
    1,
    "x",
    {},
    { value: 1 },
    { value: 1, version: "1" },
  ])("reject the malformed get answer %j before change and the write", async (answer: unknown) => {
    let changes = 0;
    let sets = 0;
    const $ = answering(
      () => Promise.resolve(answer),
      () => {
        sets++;

        return Promise.resolve({ isSet: true, version: 1 });
      },
    );
    const change = (v: unknown): unknown => {
      changes++;

      return v;
    };

    await expect(looseRead($, atom(COUNT, 0))).rejects.toThrow(new Error(unanswered("read", COUNT_ADDRESS)));

    await expect(looseUpdate($, atom(COUNT, 0), change)).rejects.toThrow(
      new Error(unanswered("update", COUNT_ADDRESS)),
    );

    expect([changes, sets]).toEqual([0, 0]);
  });

  it.each<[string, unknown]>([
    [COUNT_ADDRESS, atom(COUNT, 0)],
    [IS_OPEN_R1_ADDRESS, memberOf(atom(IS_OPEN, false), { requestId: "r1" })],
    [RAW_ADDRESS, RAW],
    [IS_OPEN_R1_ADDRESS, { ...IS_OPEN, id: "r1" }],
  ])("name the address %s of a malformed get answer", async (address, target) => {
    const $ = answering(() => Promise.resolve(undefined));

    await expect(looseRead($, target)).rejects.toThrow(new Error(unanswered("read", address)));

    await expect(looseUpdate($, target, (v) => v)).rejects.toThrow(new Error(unanswered("update", address)));
  });

  it("reject a malformed get answer without printing a stored value", async () => {
    const $ = answering(() => Promise.resolve({ value: "stored-marker" }));

    await expect(looseRead($, RAW)).rejects.toThrow(new Error(unanswered("read", RAW_ADDRESS)));

    await expect(looseUpdate($, RAW, () => "next-marker")).rejects.toThrow(
      new Error(unanswered("update", RAW_ADDRESS)),
    );
  });

  it("reject a malformed get answer after a missed write without writing again", async () => {
    let gets = 0;
    let changes = 0;
    let sets = 0;
    const $ = answering(
      () => {
        gets++;

        return Promise.resolve(gets === 1 ? { value: 1, version: 1 } : { value: 1 });
      },
      () => {
        sets++;

        return Promise.resolve(MISS);
      },
    );
    const change = (v: unknown): number => {
      changes++;

      return Number(v) + 1;
    };

    await expect(looseUpdate($, atom(COUNT, 0), change)).rejects.toThrow(
      new Error(unanswered("update", COUNT_ADDRESS)),
    );

    expect([changes, sets]).toEqual([1, 1]);
  });

  it("keep nothing loaded by a read of a malformed get answer for the next one", async () => {
    let count = { value: 1, version: 1 };
    let answered = false;
    const $ = answering((ref) => {
      if (ref.key !== "raw") {
        return Promise.resolve(count);
      }

      if (!answered) {
        answered = true;

        return Promise.resolve({ value: "x" });
      }

      return Promise.resolve({ value: "x", version: 1 });
    });
    const outer = derive([atom(COUNT, 0), RAW], joinCountRaw);

    await expect(read($, outer)).rejects.toThrow(new Error(unanswered("read", RAW_ADDRESS)));

    count = { value: 2, version: 2 };

    expect(await read($, outer)).toBe("2x");
  });

  it("accept a get answer with a version and no value", async () => {
    const $ = answering(
      () => Promise.resolve({ version: 0 }),
      () => Promise.resolve({ isSet: true, version: 1 }),
    );

    expect(await read($, atom(COUNT, 7))).toBe(7);

    expect(await read($, RAW)).toBeUndefined();

    expect(await update($, atom(COUNT, 7), plusOne)).toBe(8);
  });
});

test("atoms are plain data: building one makes no $.state call, reading one makes one", async ($, on) => {
  let calls = 0;

  on("state.get", (_$, e, next) => {
    calls++;

    return next(e);
  });

  on("state.set", (_$, e, next) => {
    calls++;

    return next(e);
  });

  expect(Object.isFrozen(atom(COUNT, 0))).toBe(true);

  expect(calls).toBe(0);

  expect(await text($.command.run({ command: "peek" }))).toBe("5");

  expect(calls).toBe(1);
});

test("update writes through $.state, read answers the stored value and the version moves", async ($) => {
  expect(JSON.parse(await text($.command.run({ command: "count" })))).toEqual({
    value: 1,
    read: 1,
    version: 1,
    changes: 1,
  });

  expect(JSON.parse(await text($.command.run({ command: "count" })))).toEqual({
    value: 2,
    read: 2,
    version: 2,
    changes: 2,
  });
});

test("update applies change again after a missed write and writes once", async ($, on) => {
  let misses = 0;
  const landed: Array<unknown> = [];

  on("state.set", { plugin: "atoms", key: "count" }, (_$, e, next) => {
    if (misses === 0) {
      misses++;

      return { value: { isSet: false, version: 0 } };
    }

    landed.push(e.value);

    return next(e);
  });

  expect(JSON.parse(await text($.command.run({ command: "count" })))).toEqual({
    value: 1,
    read: 1,
    version: 1,
    changes: 2,
  });

  expect(landed).toEqual([1]);
});

test("a shaped atom reads a value under another shape as absent and writes the Shaped wrapper", async ($) => {
  await $.command.run({ command: "seed-board" });

  expect(JSON.parse(await text($.command.run({ command: "board" })))).toEqual([]);

  expect(JSON.parse(await text($.command.run({ command: "grow-board" })))).toEqual({ shape: "v2", value: [0] });

  expect(JSON.parse(await text($.command.run({ command: "board" })))).toEqual([0]);
});

test("read of a plain reference answers undefined while nothing is written", async ($) => {
  expect(await text($.command.run({ command: "raw" }))).toBe("undefined");
});

test("update hands lasts to $.state.set without an argument refusal", async ($, on) => {
  const seen: Array<unknown> = [];

  on("state.set", { plugin: "atoms", key: "kept" }, (_$, e, next) => {
    seen.push(e.lasts);

    return next(e);
  });

  expect(await text($.command.run({ command: "kept" }))).toBe("1");

  expect(seen).toEqual(["transcript"]);
});

test("a mod's derive computes once while its sources stand still and again after a write", async ($) => {
  expect(JSON.parse(await text($.command.run({ command: "derived" })))).toEqual({ value: 0, computes: 1 });

  expect(JSON.parse(await text($.command.run({ command: "derived" })))).toEqual({ value: 0, computes: 1 });

  await $.command.run({ command: "count" });

  expect(JSON.parse(await text($.command.run({ command: "derived" })))).toEqual({ value: 2, computes: 2 });
});

test("memberOf keys family members by requestId through read and update", async ($) => {
  expect(JSON.parse(await text($.command.run({ command: "member" })))).toEqual({
    open: true,
    other: null,
    stored: true,
  });
});

const echoed = derive([RAW], (raw) => ({ raw }));

const crossPlugin = (written: string): Plugin => ({
  name: "cross",
  register(on: RuntimeOn) {
    on("command.run", { command: "cross" }, async ($) => {
      await update(asState($), RAW, () => written);

      return { text: JSON.stringify(await read(asState($), echoed)) };
    });
  },
});

test("a Derived of the test file reads the first test's own value", { plugins: [crossPlugin("first")] }, async ($) => {
  expect(JSON.parse(await text($.command.run({ command: "cross" })))).toEqual({ raw: "first" });
});

test(
  "a Derived of the test file reads the second test's own value at the same version",
  { plugins: [crossPlugin("second")] },
  async ($) => {
    expect(JSON.parse(await text($.command.run({ command: "cross" })))).toEqual({ raw: "second" });
  },
);

const PANE = {
  plugin: "atoms",
  component: "Pane",
  requestId: "atoms-count",
  surface: "terminal",
  viewport: { columns: 100, rows: 30 },
  props: {
    title: "Atoms",
    isFocused: true,
    bodyColumns: 60,
    placement: "inline",
    scroll: { offset: 0, bodyRows: 10 },
    view: {},
  },
};

test("a mounted ui.render hook that reads an atom is drawn again after update", async ($) => {
  const ui = await $.ui.mount(PANE);

  expect(await ui.find({ type: "Text" })).toMatchObject({ text: "count=0" });

  await $.command.run({ command: "count" });

  await ui.drawn();

  expect(await ui.find({ type: "Text" })).toMatchObject({ text: "count=1" });

  await ui.unmount();
});
