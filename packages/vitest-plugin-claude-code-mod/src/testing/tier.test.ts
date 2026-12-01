import { expect, test, tier } from "claude-code/testing";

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
