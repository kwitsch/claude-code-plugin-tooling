/* oxlint-disable typescript/no-unsafe-type-assertion -- the kit's looser type stands in for the official one, which types the engine calls more strictly than this file makes them */
import { expect, mock as officialMock, test as official } from "claude-code/testing";
import type { Mock, TestFn } from "./api-types.js";

const mock: Mock = officialMock as never;
const test: TestFn = official as never;

const text = async (p: Promise<unknown>) => {
  const answer = await p;

  if (typeof answer !== "object" || answer === null || !("text" in answer) || typeof answer.text !== "string") {
    throw new TypeError("the answer has no text");
  }

  return answer.text;
};

test("a command reads an environment variable", async ($, on) => {
  mock.env(on, { GREETING: "hello" });

  expect(await $.command.run({ command: "env", args: "GREETING" })).toEqual({ text: "hello" });
});

test("a variable mock.env does not list reads as undefined", async ($, on) => {
  mock.env(on, {});

  expect(await text($.command.run({ command: "env", args: "CONFORMANCE" }))).toBe("undefined");
});

test("mock.store keeps what a mod saves", async ($, on) => {
  mock.store(on, { k: "seed" });

  expect(await text($.command.run({ command: "store" }))).toBe("seed");

  expect(await text($.command.run({ command: "save", args: "new" }))).toBe("saved");

  expect(await text($.command.run({ command: "store" }))).toBe("new");
});

test("a $.store.set value past 4 Mi JSON characters is refused", async ($, on) => {
  mock.store(on);

  expect(await text($.command.run({ command: "save", args: "x".repeat(4 * 1024 * 1024) }))).toMatch(
    /^rejected: \S+: \$\.store\.set: the value is 4194306 characters, over the 4194304 limit$/,
  );
});

test("the countdown ends with a toast", async ($, on) => {
  const clock = mock.clock(on);
  const toasts: Array<unknown> = [];

  on("ui.toast", (_$, e) => {
    toasts.push(e.text);

    return { value: undefined };
  });

  await $.command.run({ command: "countdown", args: "3" });

  await clock.advance(2000);

  expect(toasts).toEqual([]);

  await clock.advance(1000);

  expect(toasts).toEqual(["Time is up"]);

  await clock.advance(5000);

  expect(toasts).toEqual(["Time is up"]);
});

test("a timer fires exactly on its period boundary and set moves the clock to a time", async ($, on) => {
  const clock = mock.clock(on, { now: 5000 });
  const toasts: Array<number> = [];

  on("ui.toast", () => (toasts.push(clock.now()), { value: undefined }));

  await $.command.run({ command: "countdown", args: "1" });

  await clock.advance(999);

  expect(toasts).toEqual([]);

  await clock.set(6000);

  expect(toasts).toEqual([6000]);
});
