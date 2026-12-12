/* oxlint-disable vitest/no-standalone-expect -- tests are declared through the kit's own test, which the rule does not recognise as a test block */
import { expect } from "vitest";
import type { Plugin, TestApi } from "./api-types.js";
import type { RuntimeHookApi } from "./hooks.js";
import { createKit } from "./kit.js";
import { OWN_SHAPE } from "./tables.js";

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
  from?: "turn.complete";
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

const FIVE: ReadonlyArray<unknown> = [undefined, {}, 5, "s", null];

const COMPLETE =
  "takes { model, prompt }, the prompt a string or a list of blocks, each { text } and at most `cache: true`";

const ARGV = "takes argv, a non-empty list of strings naming the command first";

const TOKEN = "takes a token this hooks module holds open";

const CLASSIFY = host("model.classify", "takes { text, labels }");

const ID = "id is 1 to 64 of letters, digits, _ or -";

const VIEW =
  "takes { agentId } (whose transcript the main view shows, by its id in $.agent.list()) or {} for the main conversation";

const CANCEL =
  "key is a string of 1 to 64 characters, with no hidden characters or stray spaces, and not a name every object has, such as constructor";

const BLIT =
  "takes { requestId, key, cells } (strings; the site, the Raster's key, its encoded cells) or { requestId, key, source } (the Image's key, its next ImageSource)";

const THEME_KEYS_TEXT = "backdrop, overrideColorScheme, colors, sound, style";

const hostRow = (
  event: string,
  reason: string,
  extra: ReadonlyArray<unknown>,
  valid: ReadonlyArray<Valid>,
): Row => ({
  event,
  rejected: reject(host(event, reason), ...FIVE, ...extra),
  valid,
});

const tokenRow = (op: string, answer: unknown, request: unknown): Row =>
  hostRow(`process.${op}`, TOKEN, [{ token: 5 }], ok(answer, [request]));

const registerRow = (
  event: string,
  text: string,
  extra: ReadonlyArray<unknown>,
  valid: ReadonlyArray<Valid>,
): Row => ({
  event,
  rejected: reject(`${CALLER}: ${text}`, ...FIVE, ...extra),
  valid,
});

const CONFIG_SET =
  "$.config.set takes { key, value } (the key as $.config.list names it; the value a boolean, a string, a number or a list of strings)";

const SUGGEST = "$.prompt.suggest takes { text } (a string)";

const SEND =
  "$.session.send takes { to, text }: to a name, an agent id or an address (a non-empty string), { sessionId } or { agentId }; text a non-empty string";

const TOOL_CHECK = "$.tool.check takes { tool, input }: the tool's name and its arguments, an object";

const VCS_PATH = "takes a path";

const VCS_DIFF = "takes { path, vcs, base: \"head\" or \"default\", paths?, isStatOnly? }";

const VCS_ISOLATE =
  "takes { name, from, for, base } (from absolute, for \"agent\" or \"session\", base \"fresh\" or \"head\")";

const VCS_RELEASE =
  "takes { path, name, vcs, isDiscard, reason } (path absolute, isDiscard a boolean, the rest strings)";

const VCS_STATUS = "takes { path, name?, vcs?, since? } (strings, path absolute)";

const LOAD_TAKES = "takes { id }, { messages } or both (a session id, a list of rows)";

const LOAD_HELD =
  "called from a command.run hook, it would swap the conversation that hook is holding; call it from a later event (turn.complete)";

const COMPACT_TAKES = "$.session.compact takes { instructions } (a string) or nothing";

const COMPACT_HELD =
  "called from a command.run hook, it would compact under the turn this hook is holding; call it from a later event (turn.complete)";

const DETECTED = {
  vcs: "git",
  root: "/repo",
  mainRoot: null,
  revision: "a1",
  branch: "main",
  defaultBranch: "main",
  remote: null,
};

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
  hostRow(
    "model.complete",
    COMPLETE,
    [{ model: "m", prompt: 5 }],
    ok(
      { isAnswered: true, text: "t" },
      [{ model: "haiku", prompt: "p" }],
      [{ model: "haiku", prompt: [{ text: "p", cache: true }] }],
      [{ model: "haiku", prompt: [{ role: "user", content: [{ type: "text", text: "p" }] }] }],
    ),
  ),
  {
    event: "model.classify",
    rejected: [...reject(CLASSIFY, ...FIVE), { args: ["t", "labels"], message: CLASSIFY }],
    valid: ok("a", ["t", ["a", "b"]]),
  },
  hostRow(
    "model.fork",
    "takes { prompt, effort? } (a non-empty prompt)",
    [{ prompt: 5 }],
    ok({ isAnswered: true, text: "t" }, [{ prompt: "p" }]),
  ),
  hostRow(
    "mcp.call",
    "takes { server, tool, args? }",
    ["srv"],
    ok({ content: [] }, ["srv", "tool"], ["srv", "tool", { k: 1 }]),
  ),
  {
    event: "mcp.connect",
    rejected: reject(
      host("mcp.connect", "takes { server } (a non-empty string)"),
      undefined,
      {},
      5,
      null,
    ),
    valid: ok({ isConnected: true, server: "s" }, ["s"]),
  },
  hostRow("process.run", ARGV, [["a", 1]], ok({ exitCode: 0, stdout: "", stderr: "" }, [["git", "status"]])),
  hostRow("process.open", ARGV, [{ argv: "ls" }], ok({ token: "t" }, [{ argv: ["cat"] }])),
  tokenRow("send", undefined, { token: "t", text: "x" }),
  tokenRow("end", undefined, { token: "t" }),
  tokenRow("read", { stream: "stdout", text: "x" }, { token: "t" }),
  tokenRow("signal", undefined, { token: "t", signal: "SIGTERM" }),
  tokenRow("close", undefined, { token: "t" }),
  hostRow(
    "agent.call",
    "takes { tool, input, agentId? } (the tool's name, its arguments, an object, and the id of the agent whose call it is)",
    [{ tool: "t", input: [] }],
    ok({ result: "r" }, [{ tool: "Read", input: {} }]),
  ),
  registerRow(
    "agent.register",
    "$.agent.register takes { name, description, prompt, ... }; name is letters, digits, _ or - (up to 64)",
    [{ name: "a", description: "d" }],
    ok({ type: "caller:runner" }, [{ name: "runner", description: "d", prompt: "p" }]),
  ),
  registerRow(
    "tool.register",
    "$.tool.register: takes { name, description, inputSchema?, isDeferred? }; name is letters, digits, _ or - (up to 64)",
    [{ name: "a" }],
    ok({ name: "weather" }, [{ name: "weather", description: "d" }]),
  ),
  registerRow(
    "command.register",
    "$.command.register takes { name, description, argumentHint?, immediate?, aliases?, isHidden?, isTerminalOnly?, isWorkspaceFree? }; name is letters, digits, _ or -",
    [{ description: "d" }],
    ok({ name: "hello" }, [{ name: "hello", description: "d" }]),
  ),
  hostRow("ui.open", ID, [{ id: 5 }], ok({ isPlaced: true }, [{ id: "p", title: "T" }])),
  hostRow("ui.close", ID, [{ id: 5 }], ok(undefined, [{ id: "x" }])),
  hostRow("ui.place", ID, [{ id: 5 }], ok({ isPlaced: true }, [{ id: "row" }])),
  hostRow(
    "ui.copy",
    "takes { text, surface? } (a string text)",
    [{ text: 5 }],
    ok({ isCopied: true }, [{ text: "t" }], [{ text: "t", surface: "terminal" }]),
  ),
  {
    event: "ui.view",
    rejected: reject(host("ui.view", VIEW), undefined, 5, "s", null),
    valid: ok({}, [{}], [{ agentId: "a1" }]),
  },
  {
    event: "ui.notify",
    rejected: reject(host("ui.notify", "takes a string text"), undefined, {}, 5, null),
    valid: ok({ isSent: true }, ["hello"], ["hello", { title: "T" }]),
  },
  {
    event: "ui.cancelNotify",
    rejected: reject(host("ui.cancelNotify", CANCEL), undefined, {}, 5, null),
    valid: ok({}, ["k"]),
  },
  hostRow(
    "ui.blit",
    BLIT,
    [{ requestId: "r", key: "k" }, { requestId: 5, key: "k", cells: "c" }],
    ok({}, [{ requestId: "r", key: "k", cells: "c" }], [{ requestId: "r", key: "k", source: { png: "p" } }]),
  ),
  {
    event: "theme.set",
    rejected: [
      ...reject(
        host("theme.set", `the argument is an object with any of ${THEME_KEYS_TEXT}`),
        undefined,
        5,
        "s",
        null,
      ),
      ...reject(
        host("theme.set", `theme.set needs at least one of ${THEME_KEYS_TEXT}; $.theme.clear() clears the theme`),
        {},
        { x: 1 },
      ),
    ],
    valid: ok({ isDrawn: true, requestId: "r" }, [{ style: {} }], [{ backdrop: "none" }]),
  },
  registerRow(
    "prompt.paint",
    "$.prompt.paint takes { decorations } (an array of { start, end } runs)",
    [{ decorations: "x" }],
    ok(
      { isPainted: true, text: "t" },
      [{ decorations: [] }],
      [{ text: "t", decorations: [{ start: 0, end: 1 }] }],
    ),
  ),
  registerRow(
    "turn.abort",
    "$.turn.abort takes { turnId } (the id turn.start carried)",
    [{ turnId: 5 }],
    ok(undefined, [{ turnId: "t1" }]),
  ),
  {
    event: "session.messages",
    rejected: reject(
      `${CALLER}: $.session.messages takes { id }, { agentId, as, last, after, name } or nothing`,
      5,
      "s",
      null,
    ),
    valid: ok([], [], [undefined], [{}], [{ id: "x" }]),
  },
  {
    event: "session.usage",
    rejected: reject(`${CALLER}: $.session.usage takes { breakdown, columns } or nothing`, 5, "s", null),
    valid: ok({}, [], [undefined], [{}], [{ breakdown: "summary" }]),
  },
  {
    event: "session.redact",
    rejected: reject(host("session.redact", "takes { text } (a string)"), undefined, {}, 5, null, { text: 5 }),
    valid: ok("redacted", ["secret"], [{ text: "secret" }]),
  },
  registerRow(
    "config.set",
    CONFIG_SET,
    [
      { key: 5, value: "x" },
      { key: "", value: "x" },
      { key: "k", value: null },
      { key: "k", value: [1] },
    ],
    [
      ...ok({ value: true }, [{ key: "k", value: true }]),
      ...ok({ value: "x" }, [{ key: "k", value: "x" }]),
      ...ok({ value: 3 }, [{ key: "k", value: 3 }]),
      ...ok({ value: ["a"] }, [{ key: "k", value: ["a"] }]),
    ],
  ),
  {
    event: "prompt.suggest",
    rejected: [
      ...reject(`${CALLER}: ${SUGGEST}`, ...FIVE, { text: 5 }),
      ...reject(host("prompt.suggest", "takes a non-empty suggestion"), { text: "" }),
    ],
    valid: ok({ isShown: true }, [{ text: "t" }]),
  },
  registerRow(
    "session.send",
    SEND,
    [{ to: 5, text: "t" }, { to: "s" }, { to: "s", text: "" }],
    [
      ...ok({ isDelivered: true }, [{ to: "s", text: "t" }]),
      ...ok({ isDelivered: true }, [{ to: { agentId: "a" }, text: "t" }]),
      ...ok({ isDelivered: true }, [{ to: { sessionId: "s" }, text: "t" }]),
    ],
  ),
  registerRow(
    "tool.check",
    TOOL_CHECK,
    [{ tool: "Bash" }, { tool: "", input: {} }, { tool: "Bash", input: [] }],
    ok({ decision: "allow" }, [{ tool: "Bash", input: {} }]),
  ),
  hostRow(
    "vcs.detect",
    VCS_PATH,
    [{ path: 5 }],
    ok(DETECTED, [{ path: "/repo" }], [{ path: "." }]),
  ),
  {
    event: "vcs.diff",
    rejected: [
      ...reject(host("vcs.diff", VCS_PATH), ...FIVE),
      ...reject(host("vcs.diff", VCS_DIFF), { path: "/repo", vcs: "git", base: "x" }, { path: "/repo" }),
    ],
    valid: [
      ...ok({ base: "head", files: [] }, [{ path: "/repo", vcs: "git", base: "head" }]),
      ...ok({ base: "head", files: [] }, [
        { path: ".", vcs: "git", base: "default", paths: ["a"], isStatOnly: true },
      ]),
    ],
  },
  hostRow(
    "vcs.isolate",
    VCS_ISOLATE,
    [
      { name: "w", from: "repo", for: "session", base: "head" },
      { name: "w", from: "/repo", for: "x", base: "head" },
      { name: "w", from: "/repo", for: "session", base: "y" },
    ],
    ok(
      { path: "/w", vcs: "git" },
      [{ name: "w", from: "/repo", for: "session", base: "head" }],
      [{ name: "w", from: "/repo", for: "agent", base: "fresh" }],
    ),
  ),
  hostRow("vcs.list", VCS_PATH, [{ path: 5 }], ok([], [{ path: "/repo" }])),
  hostRow(
    "vcs.release",
    VCS_RELEASE,
    [
      { path: "/w", name: "w", vcs: "git", isDiscard: "no", reason: "r" },
      { path: "w", name: "w", vcs: "git", isDiscard: false, reason: "r" },
    ],
    ok({ isReleased: true }, [{ path: "/w", name: "w", vcs: "git", isDiscard: false, reason: "done" }]),
  ),
  hostRow(
    "vcs.status",
    VCS_STATUS,
    [{ path: "repo" }, { path: "/repo", name: 5 }],
    ok(
      { changes: [], unpublished: 0 },
      [{ path: "/repo" }],
      [{ path: "/repo", name: "w", vcs: "git", since: "x" }],
    ),
  ),
  {
    event: "session.load",
    from: "turn.complete",
    rejected: reject(host("session.load", LOAD_TAKES), ...FIVE, { id: "" }, { messages: "x" }),
    valid: [
      ...ok({ skip: "on hold" }, [{ id: "s" }]),
      ...ok({ skip: "on hold" }, [{ messages: [] }]),
      ...ok({ skip: "on hold" }, [{ id: "s", messages: [] }]),
    ],
  },
  {
    event: "session.load",
    rejected: reject(host("session.load", LOAD_HELD), { id: "s" }, {}, 5),
    valid: [],
  },
  {
    event: "session.compact",
    from: "turn.complete",
    rejected: reject(`${CALLER}: ${COMPACT_TAKES}`, 5, "s", null, { instructions: 5 }),
    valid: ok({ skip: "off" }, [], [undefined], [{}], [{ instructions: "x" }]),
  },
  {
    event: "session.compact",
    rejected: [
      ...reject(host("session.compact", COMPACT_HELD), undefined, {}, { instructions: "x" }),
      { args: [], message: host("session.compact", COMPACT_HELD) },
      ...reject(`${CALLER}: ${COMPACT_TAKES}`, 5, "s"),
    ],
    valid: [],
  },
];

const idle = (): void => undefined;

const TIMERS: ReadonlySet<string> = new Set(["clock.after", "clock.every"]);

const show = (args: ReadonlyArray<unknown>): string =>
  args.map((a) => (a === undefined ? "undefined" : JSON.stringify(a))).join(", ");

const caller = (
  event: string,
  args: ReadonlyArray<unknown>,
  out: Outcome,
  from?: "turn.complete",
): Plugin => {
  const run = async ($: RuntimeHookApi): Promise<{ text: string }> => {
    const [ns = "", name = ""] = event.split(".");

    try {
      out.value = await $[ns][name](...args);
    } catch (error) {
      out.error = error instanceof Error ? error.message : String(error);
    }

    return { text: "done" };
  };

  return {
    name: CALLER,
    register(on) {
      if (from === "turn.complete") {
        on("turn.complete", run);

        return;
      }

      on("command.run", { command: "go" }, run);
    },
  };
};

const trigger = async ($: TestApi, from?: "turn.complete"): Promise<void> => {
  await (from === "turn.complete" ? $.turn.complete({ answer: "a" }) : $.command.run({ command: "go" }));
};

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
  const where = row.from ? ` from ${row.from}` : "";

  for (const bad of row.rejected) {
    const out: Outcome = { error: undefined, value: undefined };

    test(`${row.event}(${show(bad.args)}) throws "${bad.message}" before any stub runs${where}`, {
      plugins: [caller(row.event, bad.args, out, row.from)],
    }, async ($, on) => {
      const seen: Array<number> = [];

      on(
        row.event,
        () => (seen.push(1), TIMERS.has(row.event) ? new Promise<never>(idle) : { value: undefined }),
      );

      await trigger($, row.from);

      expect(out.error).toBe(bad.message);

      expect(seen).toEqual([]);
    });
  }

  for (const good of row.valid) {
    const out: Outcome = { error: undefined, value: undefined };

    test(`${row.event}(${show(good.args)}) still resolves with the stub's answer${where}`, {
      plugins: [caller(row.event, good.args, out, row.from)],
    }, async ($, on) => {
      on(row.event, () => (OWN_SHAPE.has(row.event) ? good.answer : { value: good.answer }));

      await trigger($, row.from);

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

for (const event of ["fs.rename", "fs.copy"]) {
  test(`${event}("a", "b") reaches a stub as { from, to }`, {
    plugins: [caller(event, ["a", "b"], { error: undefined, value: undefined })],
  }, async ($, on) => {
    const seen: Array<unknown> = [];

    on(event, (_$, e) => (seen.push({ ...e }), { value: true }));

    await $.command.run({ command: "go" });

    expect(seen).toEqual([{ from: "a", to: "b" }]);
  });
}

for (const [args, input] of [[["p"], { path: "p" }], [["p", { ifVersion: 3 }], { path: "p", ifVersion: 3 }]] as const) {
  test(`fs.remove(${JSON.stringify(args)}) reaches a stub as ${JSON.stringify(input)}`, {
    plugins: [caller("fs.remove", [...args], { error: undefined, value: undefined })],
  }, async ($, on) => {
    const seen: Array<unknown> = [];

    on("fs.remove", (_$, e) => (seen.push({ ...e }), { value: { isDeleted: true, version: 4 } }));

    await $.command.run({ command: "go" });

    expect(seen).toEqual([input]);
  });
}
