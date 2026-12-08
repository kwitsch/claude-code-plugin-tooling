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

const edit = (text: string) => ({ text, cursor: 0, start: 0, end: 0, inputText: "" });

test("next.origin carries the tier of the mod that made a mods API call, user by default", async ($, on) => {
  on("store.get", (_$, _e, next) => ({ value: next.origin.tier }));

  expect(await text($.command.run({ command: "store" }))).toBe("user");
});

test("next.budget holds 50 ms in a prompt.edit hook and what is left of it", async ($) => {
  const budget = JSON.parse(await text($.prompt.edit(edit("budget"))));

  expect(budget.ms).toBe(50);
  expect(budget.remainingMs > 0 && budget.remainingMs <= 50).toBe(true);
});

test("a prompt.edit hook past 50 ms is abandoned and its catch handler sees a timeout", async ($) => {
  expect(await text($.prompt.edit(edit("hang-caught")))).toBe("timeout");
});

test("a hook past its budget is skipped and the chain goes on beneath it", async ($, on) => {
  on("prompt.edit", () => ({ text: "stub", cursor: 0 }));

  expect(await $.prompt.edit(edit("hang"))).toEqual({ text: "stub", cursor: 0 });
});

test(
  "a catch handler past its 15 s grace is abandoned and the chain goes on beneath it",
  { timeoutMs: 30_000 },
  async ($, on) => {
    on("prompt.edit", () => ({ text: "stub", cursor: 0 }));

    expect(await $.prompt.edit(edit("catch-hang"))).toEqual({ text: "stub", cursor: 0 });
  },
);

test("a $.state value is shared by the plugin's hooks within a test", async ($) => {
  expect(await text($.command.run({ command: "count" }))).toBe("1");

  expect(await text($.command.run({ command: "count" }))).toBe("2");

  expect(await text($.command.run({ command: "peek" }))).toBe("2");
});

test("$.state starts empty in every test", async ($) => {
  expect(await text($.command.run({ command: "peek" }))).toBe("undefined");

  expect(await text($.command.run({ command: "count" }))).toBe("1");
});

test("module variables live as long as the test's module instance", async ($, on) => {
  on("tool.call", () => ({ result: "ok" }));

  await $.tool.call({ tool: "Bash" });

  expect(await text($.command.run({ command: "tally" }))).toBe("Claude has made 1 tool calls since this mod loaded");
});

test("each test loads a fresh module", async ($) => {
  expect(await text($.command.run({ command: "tally" }))).toBe("Claude has made 0 tool calls since this mod loaded");
});

test("a .catch handler's result replaces the failing hook's result", async ($, on) => {
  on("command.run", { command: "catch-replace" }, () => ({ text: "beneath" }));

  expect(await text($.command.run({ command: "catch-replace" }))).toBe("caught");
});

test("a .catch handler's result replaces the failing hook's result after it called next", async ($, on) => {
  on("command.run", { command: "catch-after-next" }, () => ({ text: "beneath" }));

  expect(await text($.command.run({ command: "catch-after-next" }))).toBe("throw true");
});

test("a hook's call of its own event reaches the test's stub", async ($, on) => {
  on("command.run", { command: "self" }, () => ({ text: "stub" }));

  expect(await text($.command.run({ command: "self" }))).toBe("stub");
});

test("a mods API call that would re-enter a running hook is refused", {
  plugins: [{
    name: "looper",
    register(on) {
      on("command.run", { command: "loop" }, async ($) => ({ text: String(await $.ui.close({ id: "loop" })) }));

      on("ui.close", { id: "loop" }, async ($) => ({ value: await $.command.run({ command: "loop" }) })).catch((
        _,
        _e,
        next,
      ) => ({ value: `${next.error?.kind}: ${next.error?.message}` }));
    },
  }],
}, async ($) => {
  expect(await text($.command.run({ command: "loop" }))).toBe(
    "throw: looper: command.run: called from a command.run hook, it would wait on the turn this hook is holding; answer { text } instead, or run it from a later event (turn.complete) (host check)",
  );
});

test("a command.run hook's call of another command is refused whatever lies beneath it", {
  plugins: [{
    name: "caller",
    register(on) {
      on("command.run", { command: "a" }, async ($) => ({
        text: await $.command.run({ command: "b" }).then(
          () => "ran",
          (error: unknown) => (error instanceof Error ? error.message : String(error)),
        ),
      }));
    },
  }],
}, async ($, on) => {
  on("command.run", { command: "b" }, () => ({ text: "stub" }));

  expect(await text($.command.run({ command: "a" }))).toBe(
    "caller: command.run: called from a command.run hook, it would wait on the turn this hook is holding; answer { text } instead, or run it from a later event (turn.complete) (host check)",
  );
});

test("a test's own prompt.edit stub reports its budget", async ($, on) => {
  on("prompt.edit", (_$, _e, next) => ({ text: JSON.stringify(next.budget), cursor: 0 }));

  const budget = JSON.parse(await text($.prompt.edit(edit("x"))));

  expect(budget.ms).toBe(50);
  expect(budget.remainingMs > 0 && budget.remainingMs <= 50).toBe(true);
});

test("next.budget holds 40 s in a hook and a .catch handler's grace is 15 s", {
  plugins: [{
    name: "budgets",
    register(on) {
      on("command.run", { command: "budget" }, (_$, _e, next) => ({ text: JSON.stringify(next.budget) }));

      on("command.run", { command: "budget-caught" }, () => {
        throw new Error("budget probe");
      }).catch((_, _e, next) => ({
        text: JSON.stringify({ budget: next.budget, budgetOfError: next.error?.budget }),
      }));
    },
  }],
}, async ($) => {
  expect(JSON.parse(await text($.command.run({ command: "budget" }))).ms).toBe(40_000);

  const caught = JSON.parse(await text($.command.run({ command: "budget-caught" })));

  expect(caught.budget.ms).toBe(15_000);
  expect(caught.budgetOfError).toBe(15_000);
});
