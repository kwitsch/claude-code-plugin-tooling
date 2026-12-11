/* oxlint-disable vitest/no-standalone-expect -- tests are declared through the kit's own test, which the rule does not recognise as a test block */
import { expect } from "vitest";
import type { Plugin } from "./api-types.js";
import { createKit } from "./kit.js";

interface Rejected {
  args: ReadonlyArray<unknown>;
  message: string;
}

interface Valid {
  args: ReadonlyArray<unknown>;
  answer: unknown;
}

interface Row {
  event: string;
  rejected: ReadonlyArray<Rejected>;
  valid: ReadonlyArray<Valid>;
}

interface Outcome {
  error: string | undefined;
  value: unknown;
}

interface Timed {
  ran: number;
  handle: string;
}

const probe = new URL("./mods/probe.ts", import.meta.url);
const { test } = createKit({ modules: [probe], plugin: "probe" });

const CALLER = "caller";

const host = (event: string, reason: string): string => `${CALLER}: ${event}: ${reason} (host check)`;

const path = (op: string): string => host(`fs.${op}`, "takes a path");

const reject = (message: string, ...inputs: Array<unknown>): ReadonlyArray<Rejected> =>
  inputs.map((input) => ({ args: [input], message }));

const ok = (answer: unknown, ...calls: Array<ReadonlyArray<unknown>>): ReadonlyArray<Valid> =>
  calls.map((args) => ({ args, answer }));

const pathRow = (op: string, answer: unknown, calls: ReadonlyArray<ReadonlyArray<unknown>>): Row => ({
  event: `fs.${op}`,
  rejected: reject(path(op), undefined, {}, 5, null),
  valid: ok(answer, ...calls),
});

const pairRow = (op: string): Row => ({
  event: `fs.${op}`,
  rejected: reject(path(op), undefined, {}, 5, "s", null),
  valid: ok(true, ["a", "b"]),
});

const keyRow = (op: string, answer: unknown): Row => ({
  event: `store.${op}`,
  rejected: reject(`${CALLER}: $.store.${op} takes a non-empty string key`, undefined, {}, 5, null),
  valid: ok(answer, ["k"]),
});

const timerRow = (op: string): Row => ({
  event: `clock.${op}`,
  rejected: [
    ...reject(`${CALLER}: $.clock.${op} takes a non-negative number of milliseconds`, undefined, {}, "s", null),
    ...reject(`${CALLER}: $.clock.${op} takes a function`, 5),
  ],
  valid: [],
});

const rows: ReadonlyArray<Row> = [
  pathRow("read", "text", [["p"]]),
  pathRow("remove", true, [["p"], ["p", { ifVersion: 1 }]]),
  pathRow("exists", true, [["p"]]),
  pathRow("stat", { size: 1 }, [["p"]]),
  {
    event: "fs.list",
    rejected: reject(path("list"), {}, 5, null),
    valid: ok(["a.md"], [undefined], ["s"]),
  },
  {
    event: "fs.write",
    rejected: [
      ...reject(path("write"), undefined, {}, 5, null),
      ...reject(host("fs.write", "takes the text to write"), "s"),
    ],
    valid: ok({ version: 1 }, ["p", "t"]),
  },
  pairRow("rename"),
  pairRow("copy"),
  {
    event: "fs.ancestors",
    rejected: [
      { args: [undefined], message: "undefined is not an object (evaluating 'undefined.names')" },
      { args: [null], message: "null is not an object (evaluating 'null.names')" },
      ...reject(host("fs.ancestors", "takes names, a list of relative .md file names"), {}, 5, "s"),
    ],
    valid: ok({ ancestors: [] }, [{ names: ["a.md"] }]),
  },
  keyRow("get", "v"),
  {
    event: "store.set",
    rejected: reject(`${CALLER}: $.store.set: value is not JSON data (undefined)`, undefined, {}, 5, "s", null),
    valid: ok(undefined, ["k", 1]),
  },
  keyRow("delete", undefined),
  {
    event: "http.fetch",
    rejected: reject(`${CALLER}: $.http.fetch takes a URL`, undefined, {}, 5, null),
    valid: ok({ status: 200 }, ["https://example.com"]),
  },
  {
    event: "clock.sleep",
    rejected: reject(
      `${CALLER}: $.clock.sleep takes a non-negative number of milliseconds`,
      undefined,
      {},
      "s",
      null,
    ),
    valid: ok(undefined, [5]),
  },
  timerRow("after"),
  timerRow("every"),
];

const idle = (): void => undefined;

const TIMERS: ReadonlySet<string> = new Set(["clock.after", "clock.every"]);

const show = (args: ReadonlyArray<unknown>): string =>
  args.map((a) => (a === undefined ? "undefined" : JSON.stringify(a))).join(", ");

const caller = (event: string, args: ReadonlyArray<unknown>, out: Outcome): Plugin => ({
  name: CALLER,
  register(on) {
    on("command.run", { command: "go" }, async ($) => {
      const [ns = "", name = ""] = event.split(".");

      try {
        out.value = await $[ns][name](...args);
      } catch (error) {
        out.error = error instanceof Error ? error.message : String(error);
      }

      return { text: "done" };
    });
  },
});

const timed = (kind: "after" | "every", out: Timed): Plugin => ({
  name: CALLER,
  register(on) {
    on("command.run", { command: "go" }, async ($) => {
      let stop = idle;

      await new Promise<void>((resolve) => {
        const handle = $.clock[kind](1, () => {
          out.ran++;

          resolve();
        });

        out.handle = typeof handle.cancel;
        stop = handle.cancel;
      });

      stop();

      return { text: "done" };
    });
  },
});

for (const row of rows) {
  for (const bad of row.rejected) {
    const out: Outcome = { error: undefined, value: undefined };

    test(`${row.event}(${show(bad.args)}) throws "${bad.message}" before any stub runs`, {
      plugins: [caller(row.event, bad.args, out)],
    }, async ($, on) => {
      const seen: Array<number> = [];

      on(
        row.event,
        () => (seen.push(1), TIMERS.has(row.event) ? new Promise<never>(idle) : { value: undefined }),
      );

      await $.command.run({ command: "go" });

      expect(out.error).toBe(bad.message);

      expect(seen).toEqual([]);
    });
  }

  for (const good of row.valid) {
    const out: Outcome = { error: undefined, value: undefined };

    test(`${row.event}(${show(good.args)}) still resolves with the stub's answer`, {
      plugins: [caller(row.event, good.args, out)],
    }, async ($, on) => {
      on(row.event, () => ({ value: good.answer }));

      await $.command.run({ command: "go" });

      expect(out.error).toBeUndefined();

      expect(out.value).toEqual(good.answer);
    });
  }
}

const afterOut: Timed = { ran: 0, handle: "" };

test("a valid $.clock.after(1, fn) returns a cancel handle and runs fn once the stub answers", {
  plugins: [timed("after", afterOut)],
}, async ($, on) => {
  on("clock.after", () => ({ value: undefined }));

  await $.command.run({ command: "go" });

  expect(afterOut.handle).toBe("function");

  expect(afterOut.ran).toBe(1);
});

const everyOut: Timed = { ran: 0, handle: "" };

test("a valid $.clock.every(1, fn) runs fn and stops when cancelled", {
  plugins: [timed("every", everyOut)],
}, async ($, on) => {
  on("clock.every", () => ({ value: undefined }));

  await $.command.run({ command: "go" });

  expect(everyOut.handle).toBe("function");

  expect(everyOut.ran).toBeGreaterThanOrEqual(1);
});

const other: Outcome = { error: undefined, value: undefined };

test("an event outside the table is not checked", { plugins: [caller("env.get", [5], other)] }, async ($, on) => {
  on("env.get", () => ({ value: "v" }));

  await $.command.run({ command: "go" });

  expect(other.error).toBeUndefined();

  expect(other.value).toBe("v");
});
