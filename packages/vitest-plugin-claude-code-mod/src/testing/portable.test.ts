import type { ExpectStatic } from "vitest";
import { describe, expect, it, vi } from "vitest";
import { OFFICIAL_MATCHERS, portableExpect } from "./portable.js";

const EIGHT = ["toBe", "toEqual", "toMatch", "toMatchObject", "toContain", "toBeDefined", "toBeUndefined", "toThrow"];

const WORDING = "not among the eight matchers the official kit documents";

const OFFICIAL_CALLS: ReadonlyArray<readonly [string, (e: ExpectStatic) => void]> = [
  ["toBe", (e) => {
    e(1).toBe(1);
  }],
  ["toEqual", (e) => {
    e({ a: 1 }).toEqual({ a: 1 });
  }],
  ["toMatch", (e) => {
    e("abc").toMatch("b");
  }],
  ["toMatchObject", (e) => {
    e({ a: 1, b: 2 }).toMatchObject({ a: 1 });
  }],
  ["toContain", (e) => {
    e([1]).toContain(1);
  }],
  ["toBeDefined", (e) => {
    e(1).toBeDefined();
  }],
  ["toBeUndefined", (e) => {
    e(undefined).toBeUndefined();
  }],
  ["toThrow", (e) => {
    e(() => {
      throw new Error("x");
    }).toThrow();
  }],
];

const setup = (mode: true | "error" = true) => {
  const warn = vi.fn<(message: string) => void>();

  return { warn, check: portableExpect(expect, mode, warn) };
};

describe("OFFICIAL_MATCHERS", () => {
  it("is exactly the eight matchers the official kit documents", () => {
    expect([...OFFICIAL_MATCHERS]).toEqual(EIGHT);
  });
});

describe("portableExpect", () => {
  it.each(OFFICIAL_CALLS)("stays silent for %s", (_name, call) => {
    const { warn, check } = setup();

    call(check);

    expect(warn).not.toHaveBeenCalled();
  });

  it.each(["toHaveLength", "toBeGreaterThan"])("warns once with matcher, file and line for %s", (name) => {
    const { warn, check } = setup();

    if (name === "toHaveLength") {
      check([1, 2]).toHaveLength(2);
    } else {
      check(2).toBeGreaterThan(1);
    }

    expect(warn).toHaveBeenCalledTimes(1);

    const message = String(warn.mock.calls[0]?.[0]);

    expect(message).toContain(`${name}()`);
    expect(message).toMatch(/portable\.test\.ts:\d+: /);
    expect(message).toContain("portable");
    expect(message).toContain(WORDING);
    expect(message).toContain(EIGHT.join(", "));
  });

  it("still runs the matcher, so a real failure is not hidden", () => {
    const { warn, check } = setup();

    expect(() => check([1]).toHaveLength(2)).toThrow("to have a length of 2");
    expect(warn).toHaveBeenCalledTimes(1);
  });

  it("accepts the modifiers and the asymmetric matchers without a warning", async () => {
    const { warn, check } = setup();

    check(1).not.toBe(2);

    await check(Promise.resolve(1)).resolves.toBe(1);

    await check(Promise.reject(new Error("x"))).rejects.toThrow("x");

    check(1).toEqual(check.any(Number));

    check({ a: 1 }).toEqual(check.objectContaining({ a: 1 }));

    expect(typeof check.getState().testPath).toBe("string");
    expect(warn).not.toHaveBeenCalled();
  });

  it("does not let a modifier hide an unofficial matcher", () => {
    const { warn, check } = setup();

    check([1]).not.toHaveLength(2);

    expect(warn).toHaveBeenCalledTimes(1);
    expect(String(warn.mock.calls[0]?.[0])).toContain("toHaveLength()");
  });

  it("throws under error mode with matcher and location, and stays silent for the eight", () => {
    const { warn, check } = setup("error");

    for (const [, call] of OFFICIAL_CALLS) {
      call(check);
    }

    expect(() => check([1]).toHaveLength(1)).toThrow(/portable\.test\.ts:\d+: portable: toHaveLength\(\)/);
    expect(warn).not.toHaveBeenCalled();
  });

  it("warns once per call site and matcher", () => {
    const { warn, check } = setup();

    for (let index = 0; index < 3; index += 1) {
      check([1]).toHaveLength(1);
    }

    expect(warn).toHaveBeenCalledTimes(1);

    check([1]).toHaveLength(1);

    expect(warn).toHaveBeenCalledTimes(2);
  });
});
