import { expect, test } from "claude-code/testing";

class Box {}

const fails = (fn: () => void, text: string) => {
  let message = "";

  try {
    fn();
  } catch (error) {
    message = error instanceof Error ? error.message : String(error);
  }

  expect(message).toContain(text);
};

test("every matcher of the official kit passes on a matching value", () => {
  expect(1).toBe(1);
  expect({ a: [1] }).toEqual({ a: [1] });
  expect({ a: 1, b: undefined }).toStrictEqual({ a: 1, b: undefined });
  expect({ a: 1, b: 2 }).toMatchObject({ a: 1 });
  expect([1, 2]).toContain(2);
  expect([{ a: 1 }]).toContainEqual({ a: 1 });
  expect([1, 2]).toHaveLength(2);
  expect({ a: { b: 1 } }).toHaveProperty("a.b", 1);
  expect({ a: { b: 1 } }).toHaveProperty(["a", "b"], 1);
  expect(undefined).toBeUndefined();
  expect(1).toBeDefined();
  expect(null).toBeNull();
  expect(1).toBeTruthy();
  expect(0).toBeFalsy();
  expect(Number.NaN).toBeNaN();
  expect(2).toBeGreaterThan(1);
  expect(2).toBeGreaterThanOrEqual(2);
  expect(1).toBeLessThan(2);
  expect(2).toBeLessThanOrEqual(2);
  expect("abc").toMatch("b");
  expect("abc").toMatch(/^a/);
  expect("abc").toStartWith("ab");
  expect("abc").toEndWith("bc");
  expect(new Box()).toBeInstanceOf(Box);
  expect(() => {
    throw new Error("boom");
  }).toThrow("boom");
});

test("every matcher of the official kit negates with not", () => {
  expect(1).not.toBe(2);
  expect([1]).not.toContain(2);
  expect([1]).not.toHaveLength(2);
  expect("abc").not.toStartWith("b");
  expect("abc").not.toEndWith("b");
  expect(123).not.toStartWith("1");
  expect(undefined).not.toEndWith("x");
  expect(1).not.toBeNull();
  expect(() => {}).not.toThrow();
});

test("toStartWith and toEndWith fail with the kit's wording", () => {
  fails(() => expect("abc").toStartWith("b"), "Expected: starting with \"b\"");
  fails(() => expect("abc").toEndWith("a"), "Expected: ending with \"a\"");
  fails(() => expect("abc").not.toStartWith("a"), "Expected: not starting with \"a\"");
  fails(() => expect(5).toEndWith("a"), "Received: 5");
});

test("resolves and rejects reach the matchers", async () => {
  await expect(Promise.resolve("abc")).resolves.toStartWith("a");
  await expect(Promise.resolve([1])).resolves.toHaveLength(1);
  await expect(Promise.reject(new Error("no"))).rejects.toThrow("no");
});

test("the asymmetric matchers match inside toEqual", () => {
  expect({ a: 1, b: "x", c: [1, 2], d: new Box() }).toEqual({
    a: expect.any(Number),
    b: expect.stringContaining("x"),
    c: expect.arrayContaining([2]),
    d: expect.anything(),
  });
  expect({ a: 1, b: 2 }).toEqual(expect.objectContaining({ a: 1 }));
  expect("abc").toEqual(expect.stringMatching(/b/));
});
