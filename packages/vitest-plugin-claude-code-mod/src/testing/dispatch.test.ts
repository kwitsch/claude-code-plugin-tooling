/* oxlint-disable typescript/no-unsafe-type-assertion -- the kit's looser type stands in for the official one, which types the engine calls more strictly than this file makes them */
import { expect, test as official } from "claude-code/testing";
import type { TestFn } from "./api-types.js";

const test: TestFn = official as never;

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

for (
  const [command, call] of [
    ["call-turn-complete", "$.turn.complete"],
    ["call-session-start", "$.session.start"],
    ["call-session-end", "$.session.end"],
  ] as const
) {
  test(`a mod cannot call ${call}, only a test fires the event`, async ($) => {
    expect(await text($.command.run({ command }))).toContain("is not a function");
  });
}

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

test("a tool.call stub answering { result } resolves to it", async ($, on) => {
  on("tool.call", () => ({ result: "x" }));

  expect(await $.tool.call({ tool: "Grep" })).toEqual({ result: "x" });
});

test("a tool.call stub answering { result, value } resolves to both", async ($, on) => {
  on("tool.call", () => ({ result: "x", value: "x" }));

  expect(await $.tool.call({ tool: "Grep" })).toEqual({ result: "x", value: "x" });
});

test("a catch handler answering { result } resolves a { value } stub's call", async ($, on) => {
  on("tool.call", () => ({ value: "x" })).catch(() => ({ result: "y" }));

  expect(await $.tool.call({ tool: "Grep" })).toEqual({ result: "y" });
});

test("a catch handler answering { result } resolves a throwing stub's call", async ($, on) => {
  on("tool.call", () => {
    throw new Error("broke");
  }).catch(() => ({ result: "y" }));

  expect(await $.tool.call({ tool: "Grep" })).toEqual({ result: "y" });
});

test("a catch handler answering { value } leaves a throwing stub's call unanswered", async ($, on) => {
  on("tool.call", () => {
    throw new Error("broke");
  }).catch(() => ({ value: "y" }));

  expect(await failure($.tool.call({ tool: "Grep" }))).toBe("no implementation for tool.call");
});

test("a tool.call stub answering { deny } resolves to it", async ($, on) => {
  on("tool.call", () => ({ deny: "no" }));

  expect(await $.tool.call({ tool: "Grep" })).toEqual({ deny: "no" });
});

test("a hook's $.tool.call resolves to the whole reply", {
  plugins: [{
    name: "relay",
    register(on) {
      on("command.run", { command: "relay" }, async ($) => {
        try {
          return { text: `OK:${JSON.stringify(await $.tool.call({ tool: "Grep" }))}` };
        } catch (error) {
          return { text: `ERR:${error instanceof Error ? error.message : String(error)}` };
        }
      });
    },
  }],
}, async ($, on) => {
  on("tool.call", () => ({ result: "x" }));

  expect(await text($.command.run({ command: "relay" }))).toBe("OK:{\"result\":\"x\"}");
});

test("a hook's $.tool.call resolves to a { deny } reply", {
  plugins: [{
    name: "relay",
    register(on) {
      on("command.run", { command: "relay" }, async ($) => {
        try {
          return { text: `OK:${JSON.stringify(await $.tool.call({ tool: "Grep" }))}` };
        } catch (error) {
          return { text: `ERR:${error instanceof Error ? error.message : String(error)}` };
        }
      });
    },
  }],
}, async ($, on) => {
  on("tool.call", () => ({ deny: "no" }));

  expect(await text($.command.run({ command: "relay" }))).toBe("OK:{\"deny\":\"no\"}");
});

test("a refused $.command.run resolves in a hook, as in the real engine", {
  plugins: [{
    name: "asker",
    register(on) {
      on("turn.complete", async ($) => ({
        text: await $.command.run({ command: "compact", args: "" }).then(
          (v) => `resolved:${JSON.stringify(v)}`,
          () => "rejected",
        ),
      }));
    },
  }],
}, async ($, on) => {
  on("command.run", { command: "compact" }, () => ({ deny: "no command named /compact" }));

  expect(await text($.turn.complete({ answer: "a" }))).toBe("resolved:{}");
});
