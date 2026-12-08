/* oxlint-disable typescript/no-unsafe-type-assertion -- the kit's looser type stands in for the official one, which types the engine calls more strictly than this file makes them */
import { expect, test as official, tier } from "claude-code/testing";
import type { TestFn } from "./api-types.js";

const test: TestFn = official as never;

tier("prepend");

const text = async (p: Promise<unknown>) => {
  const answer = await p;

  if (typeof answer !== "object" || answer === null || !("text" in answer) || typeof answer.text !== "string") {
    throw new TypeError("the answer has no text");
  }

  return answer.text;
};

test("tier() sets the tier the mod under test loads in", async ($, on) => {
  on("store.get", (_$, _e, next) => ({ value: next.origin.tier }));

  expect(await text($.command.run({ command: "store" }))).toBe("prepend");
});

test("next.to from a prepend hook skips the user tier", {
  plugins: [{
    name: "skipper",
    tier: "prepend",
    register(on) {
      on("tool.call", { tool: "Skip" }, (_$, e, next) => next.to(e, "append"));
    },
  }, {
    name: "user-mod",
    register(on) {
      on("tool.call", () => ({ result: "user" }));
    },
  }, {
    name: "append-mod",
    tier: "append",
    register(on) {
      on("tool.call", () => ({ result: "append" }));
    },
  }],
}, async ($) => {
  expect(await $.tool.call({ tool: "Bash" })).toEqual({ result: "user" });

  expect(await $.tool.call({ tool: "Skip" })).toEqual({ result: "append" });
});

test("next.to from a prepend hook to core skips the test's own stubs and the user tier", {
  plugins: [{
    name: "guard",
    tier: "prepend",
    register(on) {
      on("tool.call", { tool: "Core" }, (_$, e, next) => next.to(e, "core"));
    },
  }, {
    name: "user-mod",
    register(on) {
      on("tool.call", () => ({ result: "user" }));
    },
  }],
}, async ($, on) => {
  on("tool.call", () => ({ result: "core" }));

  await expect($.tool.call({ tool: "Core" })).rejects.toThrow("no implementation for tool.call");
});

test("a plain next from a prepend hook still reaches the test's own stubs", {
  plugins: [{
    name: "guard",
    tier: "prepend",
    register(on) {
      on("tool.call", { tool: "Core" }, (_$, e, next) => next(e));
    },
  }],
}, async ($, on) => {
  on("tool.call", () => ({ result: "core" }));

  expect(await $.tool.call({ tool: "Core" })).toEqual({ result: "core" });
});
