import { expect, test } from "claude-code/testing";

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

test("a catch handler past 1 s is abandoned and the chain goes on beneath it", async ($, on) => {
  on("prompt.edit", () => ({ text: "stub", cursor: 0 }));

  expect(await $.prompt.edit(edit("catch-hang"))).toEqual({ text: "stub", cursor: 0 });
});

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
