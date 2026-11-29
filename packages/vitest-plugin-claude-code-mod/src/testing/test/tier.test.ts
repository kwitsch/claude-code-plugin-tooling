import { expect, test, tier } from "claude-code/testing";

tier("prepend");

/** The `text` of a command.run result. */
const text = async (p: Promise<unknown>): Promise<string> => ((await p) as { text: string }).text;

test("tier() sets the tier the mod under test loads in", async ($, on) => {
  on("store.get", (_$, _e, next) => ({ value: next.origin.tier }));
  expect(await text($.command.run({ command: "store" }))).toBe("prepend");
});

test("next.to from a prepend hook skips the user tier", {
  // The engine refuses to load a user-tier module that calls next.to, so the skipping hook lives in a prepend plugin here.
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
