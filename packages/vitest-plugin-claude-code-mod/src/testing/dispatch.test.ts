import { expect, test } from "claude-code/testing";

const text = async (p: Promise<unknown>) => {
  const answer = await p;

  if (typeof answer !== "object" || answer === null || !("text" in answer) || typeof answer.text !== "string") {
    throw new TypeError("the answer has no text");
  }

  return answer.text;
};

const failure = async (p: Promise<unknown>) => {
  try {
    await p;

    return "resolved";
  } catch (error) {
    return error instanceof Error ? error.message : String(error);
  }
};

test("the test's own $ fires events as the engine", async ($) => {
  expect(JSON.parse(await text($.command.run({ command: "origin" })))).toEqual({ plugin: "engine", tier: "core" });
});

test("a stub registered after the first call on $ throws", async ($, on) => {
  await $.command.run({ command: "origin" });

  expect(() => on("tool.call", () => ({ result: "late" }))).toThrow("on(\"tool.call\") after the test first called $");
});

test("a mods API call no stub answers rejects with no implementation", async ($, on) => {
  on("store.get", (_$, e, next) => next(e));

  expect(await text($.command.run({ command: "store" }))).toBe("rejected: no implementation for store.get");
});

test("a deny rejects the call with its reason and a value resolves to it", async ($, on) => {
  let deny = true;

  on("store.get", () => (deny ? { deny: "kept away" } : { value: 7 }));

  expect(await text($.command.run({ command: "store" }))).toMatch(/^rejected: \S+: \$\.store\.get: kept away$/);

  deny = false;

  expect(await text($.command.run({ command: "store" }))).toBe("7");
});

test("a throwing stub's catch handler answers in its place", async ($, on) => {
  on("store.get", () => {
    throw new Error("stub broke");
  }).catch(() => ({ value: 9 }));

  expect(await text($.command.run({ command: "store" }))).toBe("9");
});

test("a throwing hook is skipped and the chain goes on beneath it", async ($, on) => {
  on("tool.call", () => ({ result: "stub" }));

  expect(await $.tool.call({ tool: "Broken" })).toEqual({ result: "stub" });
});

test("an event nothing answers rejects with no implementation", async ($) => {
  expect(await failure($.tool.call({ tool: "Bash" }))).toMatch(/no implementation for tool\.call/);
});

test("the test's $ has no mods API calls", ($) => {
  expect(() => $.ui.close({ id: "p" })).toThrow(/is not a function/);
});

test("an array leaf in a matcher is any-of", async ($, on) => {
  on("tool.call", { tool: ["Agent", "Task"] }, () => ({ result: "matched" }));

  expect(await $.tool.call({ tool: "Task" })).toEqual({ result: "matched" });

  expect(await failure($.tool.call({ tool: "Bash" }))).toMatch(/no implementation for tool\.call/);
});

test("a RegExp leaf in a matcher tests the field as a string", async ($, on) => {
  on("tool.call", { tool: /^Ba/ }, () => ({ result: "matched" }));

  expect(await $.tool.call({ tool: "Bash" })).toEqual({ result: "matched" });

  expect(await failure($.tool.call({ tool: "Read" }))).toMatch(/no implementation for tool\.call/);
});
