/* oxlint-disable vitest/no-standalone-expect -- tests are declared through the kit's own test, which the rule does not recognise as a test block */
import { expect, test as vitest, vi } from "vitest";
import type { Body, Mounted, Plugin } from "./api-types.js";
import type { HookFn, RuntimeOn } from "./hooks.js";
import { tier } from "./index.js";
import { createKit, mock } from "./kit.js";
import type { Data } from "./payload.js";
import { isData } from "./payload.js";

const probe = new URL("./mods/probe.ts", import.meta.url);
const { test } = createKit({ modules: [probe], plugin: "probe", options: { a: 1, b: 1 } });

const text = async (p: Promise<unknown>) => {
  const answer = await p;

  if (typeof answer !== "object" || answer === null || !("text" in answer) || typeof answer.text !== "string") {
    throw new TypeError("the answer has no text");
  }

  return answer.text;
};

test(
  "the test's own $ is engine-origin, and register gets the kit options under the test's",
  { options: { b: 2 } },
  async ($) => {
    expect(JSON.parse(await text($.command.run({ command: "origin" })))).toEqual({ plugin: "engine", tier: "core" });

    expect(JSON.parse(await text($.command.run({ command: "options" })))).toEqual({ a: 1, b: 2 });
  },
);

test("a stub registered after the first call on $ throws", async ($, on) => {
  await $.command.run({ command: "origin" });

  expect(() => on("tool.call", () => ({ result: "late" }))).toThrow("on(\"tool.call\") after the test first called $");
});

test("a mods API call no stub answers rejects with no implementation", async ($, on) => {
  on("store.get", (_$, e, next) => next(e));

  expect(await text($.command.run({ command: "store" }))).toBe("rejected: no implementation for store.get");
});

test("a { deny } makes the call reject with its reason, a { value } resolve to it", async ($, on) => {
  let deny = true;

  on("store.get", () => (deny ? { deny: "kept away" } : { value: 7 }));

  expect(await text($.command.run({ command: "store" }))).toBe("rejected: probe: $.store.get: kept away");

  deny = false;

  expect(await text($.command.run({ command: "store" }))).toBe("7");
});

test("a throwing stub's .catch handler answers in its place", async ($, on) => {
  on("store.get", () => {
    throw new Error("stub broke");
  }).catch(() => ({ value: 9 }));

  expect(await text($.command.run({ command: "store" }))).toBe("9");
});

test("a mod's own $.prompt.submit takes the event's { text } answer", async ($, on) => {
  on("prompt.submit", (_$, e) => ({ text: `got ${String(e.text)}` }));

  expect(await text($.command.run({ command: "submit" }))).toBe(JSON.stringify({ text: "got wake" }));
});

test("a mod's own $.prompt.submit takes the event's { drop } answer", async ($, on) => {
  on("prompt.submit", () => ({ drop: true }));

  expect(await text($.command.run({ command: "submit" }))).toBe(JSON.stringify({ drop: true }));
});

test("a hook whose call rejects unhandled is skipped, so the event reaches the bottom", async ($) => {
  await expect($.command.run({ command: "unhandled" })).rejects.toThrow("no implementation for command.run");
});

test("a throwing hook is skipped and the chain goes on beneath it", async ($, on) => {
  on("tool.call", () => ({ result: "stub" }));

  expect(await $.tool.call({ tool: "Bash", command: "ls" })).toEqual({ result: "stub" });
});

vitest("a failing test lists the skipped hooks under the engine reported", async () => {
  let body: (() => Promise<void>) | undefined;
  const { test: capture } = createKit({ modules: [probe], plugin: "probe", runner: (_name, _opts, fn) => (body = fn) });

  capture("x", async ($, on) => {
    on("tool.call", () => ({ result: "stub" }));

    await $.tool.call({ tool: "Bash" });

    expect(1).toBe(2);
  });

  if (!body) {
    throw new Error("runner not called");
  }

  await expect(body()).rejects.toThrow(/the engine reported:\n {2}in probe's tool\.call hook: probe broke/);
});

vitest("a tool.call stub answering { value } fails the test even when the body catches the rejection", async () => {
  let body: (() => Promise<void>) | undefined;
  const { test: capture } = createKit({ modules: [probe], plugin: "probe", runner: (_name, _opts, fn) => (body = fn) });

  capture("x", async ($, on) => {
    on("tool.call", () => ({ value: "x" }));

    await $.tool.call({ tool: "Grep" }).catch(() => undefined);
  });

  if (!body) {
    throw new Error("runner not called");
  }

  await expect(body()).rejects.toThrow(
    /the engine reported:\n(?: {2}.*\n)* {2}test's tool\.call hook was skipped: test: returned neither \{ result \} nor \{ deny \}/,
  );
});

for (const [label, reply] of [["{ value }", () => ({ value: "y" })], ["nothing", () => undefined]] as const) {
  vitest(`a tool.call stub answering { value } with a catch handler answering ${label} fails the test`, async () => {
    let body: (() => Promise<void>) | undefined;
    const { test: capture } = createKit({
      modules: [probe],
      plugin: "probe",
      runner: (_name, _opts, fn) => (body = fn),
    });

    capture("x", async ($, on) => {
      on("tool.call", () => ({ value: "x" })).catch(reply);

      await $.tool.call({ tool: "Grep" }).catch(() => undefined);
    });

    if (!body) {
      throw new Error("runner not called");
    }

    await expect(body()).rejects.toThrow(
      /the engine reported:\n(?: {2}.*\n)* {2}test's tool\.call hook was skipped: test: returned neither \{ result \} nor \{ deny \}/,
    );
  });
}

vitest(
  "a hook's $.tool.call against a { value } stub fails the test even when the hook catches the rejection",
  async () => {
    let body: (() => Promise<void>) | undefined;
    const { test: capture } = createKit({
      modules: [probe],
      plugin: "probe",
      runner: (_name, _opts, fn) => (body = fn),
    });

    capture("x", {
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
      on("tool.call", () => ({ value: "x" }));

      await $.command.run({ command: "relay" });
    });

    if (!body) {
      throw new Error("runner not called");
    }

    await expect(body()).rejects.toThrow(
      /the engine reported:\n(?: {2}.*\n)* {2}test's tool\.call hook was skipped: test: returned neither \{ result \} nor \{ deny \}/,
    );
  },
);

test("a mods API call fires through the hooks of the plugins above the caller, then the stubs", {
  plugins: [{
    name: "closer",
    register(on) {
      on("command.run", { command: "close" }, async ($) => ({ text: await $.ui.close({ id: "p" }) }));
    },
  }],
}, async ($, on) => {
  on("ui.close", () => ({ value: "closed" }));

  expect(await text($.command.run({ command: "close" }))).toBe("probe saw {\"value\":\"closed\"} from p");
});

interface Seen {
  above?: AbortSignal;
  below?: AbortSignal;
}

const seen: Seen = {};

let release = () => {};

test("a hook that settles before its next abandons the rest of the chain: next.signal aborts beneath it only", {
  plugins: [{
    name: "above",
    tier: "prepend",
    register(on) {
      on(
        "prompt.submit",
        (_$, e, next) => (seen.above = next.signal, void Promise.resolve(next(e)).catch(() => {}), { drop: true }),
      );
    },
  }],
}, async ($, on) => {
  on("prompt.submit", (_$, _e, next) => (seen.below = next.signal,
    new Promise((r) => {
      release = () => r({ drop: true });
    })));

  expect(await $.prompt.submit({ text: "x", wait: false })).toEqual({ drop: true });

  expect(seen.above?.aborted).toBe(false);
  expect(seen.below?.aborted).toBe(true);

  release();
});

let open = () => {};

test("a hook dispatched after its chain was abandoned passes the abort on", {
  plugins: [{
    name: "above",
    tier: "prepend",
    register(on) {
      on("prompt.submit", (_$, e, next) => (void Promise.resolve(next(e)).catch(() => {}), { drop: true }));
    },
  }, {
    name: "mid",
    register(on) {
      on("prompt.submit", async (_$, e, next) => (await new Promise<void>((r) => {
        open = r;
      }),
        next(e)));
    },
  }, {
    name: "low",
    register(on) {
      on("prompt.submit", (_$, e, next) => next(e));
    },
  }],
}, async ($, on) => {
  const late = new Promise<AbortSignal>((resolve) => {
    on("prompt.submit", (_$, _e, next) => (resolve(next.signal), { drop: true }));
  });

  expect(await $.prompt.submit({ text: "x", wait: false })).toEqual({ drop: true });

  open();

  expect((await late).aborted).toBe(true);
});

test("the test's $ has no mods API calls, as in the engine", ($) => {
  expect(() => $.ui.close({ id: "p" })).toThrow(/is not a function/);
});

test("an array leaf in a stub's matcher is any-of", async ($, on) => {
  on("tool.call", { tool: ["Agent", "Task"] }, () => ({ result: "matched" }));

  expect(await $.tool.call({ tool: "Task" })).toEqual({ result: "matched" });

  await expect($.tool.call({ tool: "Bash" })).rejects.toThrow("no implementation for tool.call");
});

test("a RegExp leaf in a stub's matcher tests the field as a string", async ($, on) => {
  on("tool.call", { tool: /^Ba/ }, () => ({ result: "matched" }));

  expect(await $.tool.call({ tool: "Bash" })).toEqual({ result: "matched" });

  await expect($.tool.call({ tool: "Read" })).rejects.toThrow("no implementation for tool.call");
});

vitest("every module of a mod loads in order as the plugin under test", async () => {
  let body: (() => Promise<void>) | undefined;
  const tally = new URL("./mods/tally.ts", import.meta.url);
  const { test: capture } = createKit({ modules: [tally, probe], plugin: "both", runner: (_n, _o, fn) => (body = fn) });

  capture("x", async ($, on) => {
    on("tool.call", () => ({ result: "stub" }));

    expect(await $.tool.call({ tool: "Bash" })).toEqual({ result: "stub" });

    expect(await text($.command.run({ command: "tally" }))).toBe("Claude has made 1 tool calls since this mod loaded");

    expect(1).toBe(2);
  });

  if (!body) {
    throw new Error("runner not called");
  }

  await expect(body()).rejects.toThrow(/both: tool\.call registered twice without a matcher/);
});

test("next.origin carries the tier of the plugin that made a mods API call", async ($, on) => {
  on("store.get", (_$, _e, next) => ({ value: `${next.origin.plugin}/${next.origin.tier}` }));

  expect(await text($.command.run({ command: "store" }))).toBe("probe/user");
});

{
  const { test: appended } = createKit({ modules: [probe], plugin: "probe", tier: "append" });

  appended("the kit's tier orders the mod under test among the plugins", {
    plugins: [{
      name: "first",
      register(on) {
        on("command.run", { command: "origin" }, () => ({ text: "first" }));
      },
    }],
  }, async ($, on) => {
    on("store.get", (_$, _e, next) => ({ value: next.origin.tier }));

    expect(await text($.command.run({ command: "origin" }))).toBe("first");

    expect(await text($.command.run({ command: "store" }))).toBe("append");
  });
}

vitest("tier() rejects an unknown tier", () => {
  // @ts-expect-error an unknown tier is what this test passes
  expect(() => tier("bogus")).toThrow("tier: unknown tier \"bogus\"");
});

test("next.to(e, \"core\") from a prepend hook skips the user hooks and reaches no stub", {
  plugins: [{
    name: "guard",
    tier: "prepend",
    register(on) {
      on("tool.call", (_$, e, next) => next.to(e, "core"));
    },
  }, {
    name: "user-mod",
    register(on) {
      on("tool.call", () => ({ result: "user" }));
    },
  }],
}, async ($, on) => {
  on("tool.call", () => ({ result: "core" }));

  await expect($.tool.call({ tool: "Bash" })).rejects.toThrow("no implementation for tool.call");
});

test("next.to from a user hook fails the hook", {
  plugins: [{
    name: "user-mod",
    register(on) {
      on("tool.call", (_$, e, next) => next.to(e, "core")).catch((_, _e, next) => ({
        result: `${next.called} ${next.error?.message}`,
      }));
    },
  }],
}, async ($) => {
  expect(await $.tool.call({ tool: "Bash" })).toEqual({ result: "false next.to: a user hook cannot skip to core" });
});

test("a prompt.edit hook past its 50 ms budget is abandoned and its .catch sees a timeout", {
  plugins: [{
    name: "slow",
    register(on) {
      on("prompt.edit", () => new Promise(() => {})).catch((_, _e, next) => ({
        text: `${next.error?.kind} ${String(next.error?.message)} ${next.error?.budget} ${next.budget.ms}`,
        cursor: 0,
      }));
    },
  }],
}, async ($) => {
  expect(await $.prompt.edit({ text: "x", inputText: "", cursor: 0, start: 0, end: 0 })).toEqual({
    text: "timeout undefined 15000 15000",
    cursor: 0,
  });
});

vitest("a hook past its budget is skipped and listed under the engine reported", async () => {
  let body: (() => Promise<void>) | undefined;
  const { test: capture } = createKit({ modules: [probe], plugin: "probe", runner: (_n, _o, fn) => (body = fn) });

  capture("x", {
    plugins: [{
      name: "slow",
      register(on) {
        on("prompt.edit", () => new Promise(() => {}));
      },
    }],
  }, async ($, on) => {
    on("prompt.edit", () => ({ text: "stub", cursor: 0 }));

    expect(await $.prompt.edit({ text: "x", inputText: "", cursor: 0, start: 0, end: 0 })).toEqual({
      text: "stub",
      cursor: 0,
    });

    expect(1).toBe(2);
  });

  if (!body) {
    throw new Error("runner not called");
  }

  await expect(body()).rejects.toThrow(/slow's prompt\.edit hook was skipped: slow: exceeded 50ms budget/);
});

vitest("a hook past its budget whose .catch answers lists both engine lines", async () => {
  let body: (() => Promise<void>) | undefined;
  const { test: capture } = createKit({ modules: [probe], plugin: "probe", runner: (_n, _o, fn) => (body = fn) });

  capture("x", {
    plugins: [{
      name: "slow",
      register(on) {
        on("prompt.edit", () => new Promise(() => {})).catch(() => ({ text: "caught", cursor: 0 }));
      },
    }],
  }, async ($) => {
    expect(await $.prompt.edit({ text: "x", inputText: "", cursor: 0, start: 0, end: 0 })).toEqual({
      text: "caught",
      cursor: 0,
    });

    expect(1).toBe(2);
  });

  if (!body) {
    throw new Error("runner not called");
  }

  const failure = await body().then(() => undefined, (error: unknown) => error);

  expect(failure).toBeInstanceOf(Error);

  const reported = failure instanceof Error ? failure.message : "";

  expect(reported).toMatch(
    /hook failed closed: slow: errorKind=HooksError errorChars=20 \(prompt\.edit; its \.catch answered\)/,
  );

  expect(reported).toMatch(/slow's prompt\.edit hook: slow: exceeded 50ms budget/);

  expect(reported).not.toContain("was skipped");
});

vitest("a hook past its budget without a .catch does not fail a test that otherwise passes", async () => {
  let body: (() => Promise<void>) | undefined;
  const { test: capture } = createKit({ modules: [probe], plugin: "probe", runner: (_n, _o, fn) => (body = fn) });

  capture("x", {
    plugins: [{
      name: "slow",
      register(on) {
        on("prompt.edit", () => new Promise(() => {}));
      },
    }],
  }, async ($, on) => {
    on("prompt.edit", () => ({ text: "stub", cursor: 0 }));

    expect(await $.prompt.edit({ text: "x", inputText: "", cursor: 0, start: 0, end: 0 })).toEqual({
      text: "stub",
      cursor: 0,
    });
  });

  if (!body) {
    throw new Error("runner not called");
  }

  await expect(body()).resolves.toBeUndefined();
});

test("next.budget holds the hook's whole budget and what is left of it", {
  plugins: [{
    name: "timed",
    register(on) {
      on("prompt.edit", (_$, _e, next) => ({ text: JSON.stringify(next.budget), cursor: 0 }));
    },
  }],
}, async ($) => {
  const budget = JSON.parse(await text($.prompt.edit({ text: "x", inputText: "", cursor: 0, start: 0, end: 0 })));

  expect(budget.ms).toBe(50);
  expect(budget.remainingMs).toBeGreaterThan(0);
  expect(budget.remainingMs).toBeLessThanOrEqual(50);
});

vitest("a stub past its 50 ms prompt.edit budget is skipped and listed under the engine reported", async () => {
  let body: (() => Promise<void>) | undefined;
  const { test: capture } = createKit({ modules: [probe], plugin: "probe", runner: (_n, _o, fn) => (body = fn) });

  capture("x", async ($, on) => {
    on("prompt.edit", () => new Promise(() => {}));

    await $.prompt.edit({ text: "x", inputText: "", cursor: 0, start: 0, end: 0 }).catch(() => undefined);

    expect(1).toBe(2);
  });

  if (!body) {
    throw new Error("runner not called");
  }

  await expect(body()).rejects.toThrow(/test's prompt\.edit hook was skipped: test: exceeded 50ms budget/);
});

const nap = () =>
  new Promise((r) => {
    setTimeout(r, 30);
  });

test("a hook's budget stands still while its next is in flight", {
  plugins: [{
    name: "waiting",
    register(on) {
      on("prompt.edit", (_$, e, next) => next(e)).catch(() => ({ text: "timed out", cursor: 0 }));
    },
  }],
}, async ($, on) => {
  on("prompt.edit", async (_$, e, next) => {
    await nap();

    return next(e);
  });

  on("prompt.edit", { text: "x" }, async () => {
    await nap();

    return { text: "slow", cursor: 0 };
  });

  expect(await $.prompt.edit({ text: "x", inputText: "", cursor: 0, start: 0, end: 0 })).toEqual({
    text: "slow",
    cursor: 0,
  });
});

test("a streaming hook's next.budget reports the budget without counting down", async ($, on) => {
  on("turn.step", async function*(_$, _e, next) {
    yield next.budget.ms;

    return { turnId: "t", index: 0, answer: "a", toolUses: [], stopReason: null, usage: null };
  });

  const seen: Array<unknown> = [];

  for await (const x of $.turn.step({ turnId: "t", index: 0, model: "m", messageCount: 1 })) {
    seen.push(x);
  }

  expect(seen).toEqual([40_000]);
});

let caught = false;

test("a .catch handler past its 15 s budget is skipped with its hook", {
  plugins: [{
    name: "broken",
    register(on) {
      on("prompt.edit", () => {
        throw new Error("broke");
      }).catch(() => ((caught = true), new Promise(() => {})));
    },
  }],
}, async ($, on) => {
  on("prompt.edit", () => ({ text: "stub", cursor: 0 }));

  await $.command.run({ command: "origin" });

  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });

  try {
    const answer = $.prompt.edit({ text: "x", inputText: "", cursor: 0, start: 0, end: 0 });

    for (let i = 0; !caught && i < 100; i++) {
      await new Promise<void>((resolve) => {
        setImmediate(resolve);
      });
    }

    expect(caught).toBe(true);

    await vi.advanceTimersByTimeAsync(15_000);

    expect(await answer).toEqual({ text: "stub", cursor: 0 });
  } finally {
    vi.useRealTimers();
  }
});

let entered = false;

test("a hook past its 40 s budget is skipped and the chain goes on beneath it", {
  plugins: [{
    name: "slow",
    register(on) {
      on("tool.call", { tool: "Slow" }, () => ((entered = true), new Promise(() => {})));
    },
  }],
}, async ($, on) => {
  on("tool.call", () => ({ result: "stub" }));

  await $.command.run({ command: "origin" });

  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });

  try {
    const answer = $.tool.call({ tool: "Slow" });

    for (let i = 0; !entered && i < 1000; i++) {
      await Promise.resolve();
    }

    expect(entered).toBe(true);

    await vi.advanceTimersByTimeAsync(40_000);

    expect(await answer).toEqual({ result: "stub" });
  } finally {
    vi.useRealTimers();
  }
});

let fired = false;

test("a mock.clock timer outlives the hook budget in real time", {
  plugins: [{
    name: "later",
    register(on) {
      on("command.run", { command: "later" }, ($) => {
        $.clock.after(60_000, () => void (fired = true));

        return { text: "set" };
      });
    },
  }],
}, async ($, on) => {
  const clock = mock.clock(on);

  await $.command.run({ command: "origin" });

  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });

  try {
    await $.command.run({ command: "later" });

    await clock.advance(0);

    await vi.advanceTimersByTimeAsync(20_000);

    await clock.advance(60_000);

    expect(fired).toBe(true);
  } finally {
    vi.useRealTimers();
  }
});

const isWritten = (v: unknown): v is { isSet: boolean; version: number } =>
  typeof v === "object" && v !== null && "isSet" in v && typeof v.isSet === "boolean" && "version" in v
  && typeof v.version === "number";

const statePlugin = {
  name: "counter",
  register(on: RuntimeOn) {
    const COUNT = { plugin: "counter", key: "count" };

    on("command.run", { command: "count" }, async ($) => {
      const read = await $.state.get(COUNT);

      const value = typeof read === "object" && read !== null && "value" in read && typeof read.value === "number"
        ? read.value
        : 0;

      const written = await $.state.set(COUNT, value + 1);

      if (!isWritten(written)) {
        throw new TypeError("$.state.set answered neither isSet nor version");
      }

      return { text: `${value + 1} ${written.isSet} ${written.version}` };
    });

    on("command.run", { command: "peek" }, async ($) => ({ text: JSON.stringify(await $.state.get(COUNT)) }));

    on("command.run", { command: "stale" }, async ($) => ({
      text: JSON.stringify(await $.state.set(COUNT, 0, { ifVersion: 0 })),
    }));
  },
};

test("$.state holds a named value with a version, shared by the plugin's hooks within a test", {
  plugins: [statePlugin],
}, async ($) => {
  expect(await text($.command.run({ command: "peek" }))).toBe("{\"version\":0}");

  expect(await text($.command.run({ command: "count" }))).toBe("1 true 1");

  expect(await text($.command.run({ command: "count" }))).toBe("2 true 2");

  expect(JSON.parse(await text($.command.run({ command: "peek" })))).toEqual({ value: 2, version: 2 });

  expect(JSON.parse(await text($.command.run({ command: "stale" })))).toEqual({ isSet: false, version: 2 });
});

test("$.state starts empty in every test", { plugins: [statePlugin] }, async ($) => {
  expect(await text($.command.run({ command: "count" }))).toBe("1 true 1");
});

const writer = {
  name: "writer",
  register(on: RuntimeOn) {
    on("command.run", { command: "save" }, async ($, e) => {
      try {
        await $.store.set("k", e.args);

        return { text: "saved" };
      } catch (error) {
        return { text: `rejected: ${error instanceof Error ? error.message : String(error)}` };
      }
    });
  },
};

test("a $.store.set value past 4 Mi JSON characters is refused before any hook, a full store is not", {
  plugins: [writer],
}, async ($, on) => {
  let reached = 0;

  on("store.set", () => (reached++, { value: undefined }));

  expect(await text($.command.run({ command: "save", args: "x".repeat(3 * 1024 * 1024) }))).toBe("saved");

  expect(await text($.command.run({ command: "save", args: "y".repeat(3 * 1024 * 1024) }))).toBe("saved");

  expect(await text($.command.run({ command: "save", args: "x".repeat(4 * 1024 * 1024) }))).toBe(
    "rejected: writer: $.store.set: the value is 4194306 characters, over the 4194304 limit",
  );

  expect(reached).toBe(2);
});

test("a mount without a surface rejects", async ($) => {
  await expect($.ui.mount({ plugin: "probe", component: "Pane", requestId: "x" })).rejects.toThrow(
    "$.ui.mount: surface must be one of terminal, desktop, vscode, mobile",
  );
});

test("a ui.render result holding an escape sequence fails the mount", {
  plugins: [{
    name: "painter",
    register(on) {
      on("ui.render", { component: "Pane", requestId: "paint" }, ($, e) => {
        const { Text } = $.ui.resolve(e);

        return Text({ children: ["\u001b[31mred"] });
      });
    },
  }],
}, async ($) => {
  await expect($.ui.mount({ plugin: "painter", surface: "terminal", component: "Pane", requestId: "paint" })).rejects
    .toThrow("painter's ui.render hook drew an escape sequence");
});

vitest("a timed-out ui.render hook is reported as a skipped hook that fails the test", async () => {
  let body: (() => Promise<void>) | undefined;
  const { promise: entered, resolve: enter } = Promise.withResolvers<void>();

  const { test: capture } = createKit({ modules: [probe], plugin: "probe", runner: (_n, _o, fn) => (body = fn) });

  capture("x", {
    plugins: [{
      name: "slow",
      register(on) {
        on("ui.render", { component: "Pane", requestId: "hang" }, () => (enter(), new Promise(() => {})));
      },
    }],
  }, async ($) => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });

    try {
      const mounted = $.ui.mount({ plugin: "slow", surface: "terminal", component: "Pane", requestId: "hang" });

      await entered;

      await vi.advanceTimersByTimeAsync(40_000);

      await mounted;
    } finally {
      vi.useRealTimers();
    }
  });

  if (!body) {
    throw new Error("runner not called");
  }

  await expect(body()).rejects.toThrow(/slow's ui\.render hook was skipped: slow: .*exceeded 40000ms budget/);
});

test("a mounted input and select dispatch the engine's payload and act on the value a hook forwards", {
  plugins: [{
    name: "forms",
    register(on) {
      on("ui.render", { component: "Pane", requestId: "form" }, ($, e) => {
        const { Box, Input, Select } = $.ui.resolve(e);

        return Box({
          children: [
            Input({
              key: "name",
              value: "",
              onInput: (v: unknown) => $.store.set("changed", String(v)),
              onSubmit: (v: unknown) => $.store.set("submitted", String(v)),
            }),
            Select({
              key: "pick",
              value: "a",
              options: [{ value: "a", label: "A" }, { value: "b", label: "B" }],
              onSelect: (v: unknown) => $.store.set("picked", String(v)),
            }),
          ],
        });
      });

      on("ui.input", async ($, e, next) => {
        await $.store.set("seen:input", JSON.stringify(e));

        return next({ ...e, value: String(e.value).toUpperCase() });
      });

      on("ui.select", async ($, e, next) => {
        await $.store.set("seen:select", JSON.stringify(e));

        return next({ ...e, value: "b" });
      });
    },
  }],
}, async ($, on) => {
  const saved = new Map<unknown, unknown>();

  on("store.set", (_$, e) => {
    saved.set(e.key, e.value);

    return { value: undefined };
  });

  const ui = await $.ui.mount({ plugin: "forms", surface: "terminal", component: "Pane", requestId: "form" });

  await ui.input({ key: "name", text: "hello", kind: "change" });

  expect(saved.get("changed")).toBe("HELLO");

  expect(JSON.parse(String(saved.get("seen:input")))).toEqual({
    plugin: "forms",
    element: "name",
    component: "Pane",
    requestId: "form",
    surface: "terminal",
    kind: "change",
    value: "hello",
  });

  await ui.input({ key: "name", text: "bye" });

  expect(saved.get("submitted")).toBe("BYE");

  expect(JSON.parse(String(saved.get("seen:input")))).toMatchObject({ kind: "submit", value: "bye" });

  await ui.select({ key: "pick", value: "a" });

  expect(saved.get("picked")).toBe("b");

  expect(JSON.parse(String(saved.get("seen:select")))).toMatchObject({ element: "pick", value: "a" });
});

test("a mounted input and select fall back to the dispatched value when a hook calls next() with no argument", {
  plugins: [{
    name: "bare",
    register(on) {
      on("ui.render", { component: "Pane", requestId: "bare" }, ($, e) => {
        const { Box, Input, Select } = $.ui.resolve(e);

        return Box({
          children: [
            Input({ key: "name", value: "", onSubmit: (v: unknown) => $.store.set("submitted", String(v)) }),
            Select({
              key: "pick",
              value: "a",
              options: [{ value: "a", label: "A" }],
              onSelect: (v: unknown) => $.store.set("picked", String(v)),
            }),
          ],
        });
      });

      // oxlint-disable-next-line quality/no-reflect-apply -- a plain-JS hook calls next() bare
      on("ui.input", ($, e, next) => Reflect.apply(next, undefined, []));

      // oxlint-disable-next-line quality/no-reflect-apply -- a plain-JS hook calls next() bare
      on("ui.select", ($, e, next) => Reflect.apply(next, undefined, []));
    },
  }],
}, async ($, on) => {
  const saved = new Map<unknown, unknown>();

  on("store.set", (_$, e) => {
    saved.set(e.key, e.value);

    return { value: undefined };
  });

  const ui = await $.ui.mount({ plugin: "bare", surface: "terminal", component: "Pane", requestId: "bare" });

  await ui.input({ key: "name", text: "hi" });

  await ui.select({ key: "pick", value: "a" });

  expect(saved.get("submitted")).toBe("hi");

  expect(saved.get("picked")).toBe("a");
});

test("the top-level $.ui.press dispatches the engine's payload and ignores an element a hook rewrites", {
  plugins: [{
    name: "deck",
    register(on) {
      on("ui.render", { component: "Pane", requestId: "deck" }, ($, e) => {
        const { Box, Button } = $.ui.resolve(e);

        return Box({
          children: [
            Button({ key: "a", label: "A", onPress: () => $.store.set("pressed", "a") }),
            Button({ key: "b", label: "B", onPress: () => $.store.set("pressed", "b") }),
          ],
        });
      });

      on("ui.press", async ($, e, next) => {
        await $.store.set("seen:press", JSON.stringify(e));

        return next({ ...e, element: "b" });
      });
    },
  }],
}, async ($, on) => {
  const saved = new Map<unknown, unknown>();

  on("store.set", (_$, e) => {
    saved.set(e.key, e.value);

    return { value: undefined };
  });

  await $.ui.mount({ plugin: "deck", surface: "terminal", component: "Pane", requestId: "deck" });

  await $.ui.press({ plugin: "deck", key: "a" });

  expect(saved.get("pressed")).toBe("a");

  expect(JSON.parse(String(saved.get("seen:press")))).toEqual({
    plugin: "deck",
    element: "a",
    component: "Pane",
    requestId: "deck",
    surface: "terminal",
  });
});

test("a test-level stub for ui.press, ui.input and ui.select fires on the mounted handle's controls", {
  plugins: [{
    name: "stubbed",
    register(on) {
      on("ui.render", { component: "Pane", requestId: "stubbed" }, ($, e) => {
        const { Box, Button, Input, Select } = $.ui.resolve(e);

        return Box({
          children: [
            Button({ key: "go", label: "Go", onPress: () => $.store.set("pressed", "go") }),
            Input({ key: "name", value: "", onSubmit: (v: unknown) => $.store.set("submitted", String(v)) }),
            Select({
              key: "pick",
              value: "a",
              options: [{ value: "a", label: "A" }],
              onSelect: (v: unknown) => $.store.set("picked", String(v)),
            }),
          ],
        });
      });
    },
  }],
}, async ($, on) => {
  const log: Array<string> = [];
  const saved = new Map<unknown, unknown>();

  on("store.set", (_$, e) => {
    saved.set(e.key, e.value);

    return { value: undefined };
  });

  on("ui.press", (_$, e, next) => {
    log.push("ui.press");

    return next(e);
  });

  on("ui.input", (_$, e, next) => {
    log.push("ui.input");

    return next(e);
  });

  on("ui.select", (_$, e, next) => {
    log.push("ui.select");

    return next(e);
  });

  const ui = await $.ui.mount({ plugin: "stubbed", surface: "terminal", component: "Pane", requestId: "stubbed" });

  await ui.press({ key: "go" });

  await ui.input({ key: "name", text: "hi" });

  await ui.select({ key: "pick", value: "a" });

  await $.ui.press({ plugin: "stubbed", key: "go" });

  expect(log).toEqual(["ui.press", "ui.input", "ui.select", "ui.press"]);

  expect(saved.get("pressed")).toBe("go");

  expect(saved.get("submitted")).toBe("hi");

  expect(saved.get("picked")).toBe("a");
});

const NEXTER: Plugin = {
  name: "nexter",
  register(on) {
    on("ui.render", { component: "Pane", requestId: "next" }, async (_$, e, next) => next(e));

    on("ui.render", { component: "Pane", requestId: "wrapped" }, async ($, e, next) => {
      const { Box } = $.ui.resolve(e);

      return Box({ children: [await next(e)] });
    });
  },
};

const NEXTER_MOUNT = { plugin: "nexter", surface: "terminal", component: "Pane", requestId: "next" };

test("a ui.render hook returning await next(e) mounts and the drawing holds an engine node", {
  plugins: [NEXTER],
}, async ($) => {
  const ui = await $.ui.mount(NEXTER_MOUNT);

  expect(await ui.keepsBeneath()).toBe(true);

  expect(await ui.drawn()).toEqual({ type: "engine", ref: expect.any(Number) });
});

test("keepsBeneath is true for a wrapped next(e) and for a site no hook handles", { plugins: [NEXTER] }, async ($) => {
  for (const requestId of ["wrapped", "nothing"]) {
    const ui = await $.ui.mount({ ...NEXTER_MOUNT, requestId });

    expect([requestId, await ui.keepsBeneath()]).toEqual([requestId, true]);
  }
});

test("keepsBeneath is false for a hook drawing its own tree and for one discarding next(e)", {
  plugins: [{
    name: "drawers",
    register(on) {
      on("ui.render", { component: "Pane", requestId: "own" }, ($, e) => {
        const { Text } = $.ui.resolve(e);

        return Text({ children: ["own"] });
      });

      on("ui.render", { component: "Pane", requestId: "discard" }, async ($, e, next) => {
        await next(e);

        const { Text } = $.ui.resolve(e);

        return Text({ children: ["discard"] });
      });
    },
  }],
}, async ($) => {
  for (const requestId of ["own", "discard"]) {
    const ui = await $.ui.mount({ ...NEXTER_MOUNT, plugin: "drawers", requestId });

    expect([requestId, await ui.keepsBeneath()]).toEqual([requestId, false]);
  }
});

test("keepsBeneath rejects with the full message when the test has its own ui.render hook at the site", {
  plugins: [NEXTER],
}, async ($, on) => {
  on("ui.render", { component: "Pane", requestId: "next" }, (h, e) => {
    const { Text } = h.ui.resolve(e);

    return Text({ children: ["stub text"] });
  });

  const ui = await $.ui.mount(NEXTER_MOUNT);

  await expect(ui.keepsBeneath()).rejects.toThrow(
    new Error("keepsBeneath: this test has its own ui.render hook at this site, so look for what it drew with find"),
  );
});

test("after unmount keepsBeneath and a second unmount reject this drawing was unmounted", {
  plugins: [NEXTER],
}, async ($) => {
  const ui = await $.ui.mount(NEXTER_MOUNT);

  await ui.unmount();

  await expect(ui.keepsBeneath()).rejects.toThrow(new Error("this drawing was unmounted"));

  await expect(ui.unmount()).rejects.toThrow(new Error("this drawing was unmounted"));
});

test("the mounted handle has these members", { plugins: [NEXTER] }, async ($) => {
  const ui = await $.ui.mount(NEXTER_MOUNT);

  expect(Object.keys(ui).sort()).toEqual([
    "advance",
    "drawn",
    "find",
    "findAll",
    "input",
    "keepsBeneath",
    "key",
    "pointer",
    "post",
    "press",
    "redraw",
    "resize",
    "select",
    "setBeneath",
    "setMotionReduced",
    "setWindowFocused",
    "surface",
    "unmount",
  ]);
});

interface Loose {
  redraw(props?: unknown): Promise<void>;
  key(event?: unknown): Promise<void>;
  pointer(event?: unknown): Promise<void>;
  post(data?: unknown): Promise<void>;
  setBeneath(beneath?: unknown): Promise<void>;
  resize(size?: unknown): Promise<void>;
  setWindowFocused(isFocused?: unknown): Promise<void>;
  setMotionReduced(isReduced?: unknown): Promise<void>;
  advance(ms?: unknown): Promise<void>;
}

interface Drawn {
  first?: Array<string>;
  redrawn?: unknown;
  texts?: Array<string>;
  beneath?: boolean | string;
}

const failure = async (p: Promise<unknown>): Promise<string> => {
  try {
    await p;

    return "resolved";
  } catch (error) {
    return error instanceof Error ? error.message : String(error);
  }
};

const BOOM_MOUNT = { plugin: "boomer", surface: "terminal", component: "Pane", requestId: "boom" };

const BOOMER: Plugin = {
  name: "boomer",
  register(on) {
    on("ui.render", { component: "Pane", requestId: "boom" }, ($, e) => {
      if (isData(e.props) && e.props.boom) {
        throw new Error("render boom");
      }

      const { Text } = $.ui.resolve(e);

      return Text({ children: ["drawn"] });
    });
  },
};

const skipped = (plugin: string): RegExp =>
  new RegExp(
    `the engine reported:\\n(?: {2}.*\\n)* {2}${plugin}'s ui\\.render hook was skipped: ${plugin}: Error: render boom`,
  );

const reportOf = async (plugins: ReadonlyArray<Plugin>, body: Body): Promise<string> => {
  let run: (() => Promise<void>) | undefined;
  const { test: capture } = createKit({ modules: [probe], plugin: "probe", runner: (_name, _opts, fn) => (run = fn) });

  capture("x", { plugins }, body);

  if (!run) {
    throw new Error("runner not called");
  }

  return failure(run());
};

const textsOf = async (ui: Mounted): Promise<Array<string>> => (await ui.findAll({ type: "Text" })).map((t) => t.text);

test("redraw rejects a value that is not a record, then an unmounted drawing, in the binary's order", {
  plugins: [BOOMER],
}, async ($) => {
  const ui = await $.ui.mount({ ...BOOM_MOUNT, props: {} });

  const loose: Loose = ui;

  for (const bad of ["x", null, [1]]) {
    await expect(loose.redraw(bad)).rejects.toThrow(new Error("a mounted drawing: props: expected record"));
  }

  expect(await textsOf(ui)).toEqual(["drawn"]);

  await ui.unmount();

  await expect(loose.redraw("x")).rejects.toThrow(new Error("a mounted drawing: props: expected record"));

  await expect(ui.redraw()).rejects.toThrow(new Error("this drawing was unmounted"));
});

vitest("a failing ui.render redraw is skipped: the drawing is the engine node and redraw resolves", async () => {
  const seen: Drawn = {};

  const result = await reportOf([BOOMER], async ($) => {
    const ui = await $.ui.mount({ ...BOOM_MOUNT, props: {} });

    seen.first = await textsOf(ui);

    seen.redrawn = await ui.redraw({ boom: true });

    seen.texts = await textsOf(ui);

    seen.beneath = await ui.keepsBeneath();
  });

  expect(result).toMatch(skipped("boomer"));

  expect(seen).toStrictEqual({ first: ["drawn"], redrawn: undefined, texts: [], beneath: true });
});

vitest("a skipped ui.render hook falls through to a test-side stub beneath it", async () => {
  const seen: Drawn = {};

  const result = await reportOf([BOOMER], async ($, on) => {
    on("ui.render", { component: "Pane", requestId: "boom" }, (h, e) => {
      const { Text } = h.ui.resolve(e);

      return Text({ children: ["stub text"] });
    });

    const ui = await $.ui.mount({ ...BOOM_MOUNT, props: { boom: true } });

    seen.texts = await textsOf(ui);

    seen.beneath = await failure(ui.keepsBeneath());
  });

  expect(result).toMatch(skipped("boomer"));

  expect(seen).toStrictEqual({
    texts: ["stub text"],
    beneath: "keepsBeneath: this test has its own ui.render hook at this site, so look for what it drew with find",
  });
});

vitest("a throwing first hook of one plugin skips its second hook and leaves the engine node", async () => {
  const ran: Array<string> = [];

  const twin: Plugin = {
    name: "twin",
    register(on) {
      on("ui.render", { component: "Pane", requestId: "boom" }, () => {
        ran.push("first");

        throw new Error("render boom");
      });

      on("ui.render", { component: "Pane", requestId: "boom" }, ($, e) => {
        ran.push("second");

        const { Text } = $.ui.resolve(e);

        return Text({ children: ["second"] });
      });
    },
  };

  const seen: Drawn = {};

  const result = await reportOf([twin], async ($) => {
    const ui = await $.ui.mount({ ...BOOM_MOUNT, plugin: "twin" });

    seen.texts = await textsOf(ui);

    seen.beneath = await ui.keepsBeneath();
  });

  expect(result).toMatch(skipped("twin"));

  expect(seen).toStrictEqual({ texts: [], beneath: true });

  expect(ran).toEqual(["first"]);
});

const NEVER_RAN: Array<string> = [];

test("a drawing first hook of one plugin never reaches its throwing second hook", {
  plugins: [{
    name: "twin",
    register(on) {
      on("ui.render", { component: "Pane", requestId: "boom" }, ($, e) => {
        const { Text } = $.ui.resolve(e);

        return Text({ children: ["first"] });
      });

      on("ui.render", { component: "Pane", requestId: "boom" }, () => {
        NEVER_RAN.push("second");

        throw new Error("render boom");
      });
    },
  }],
}, async ($) => {
  const ui = await $.ui.mount({ ...BOOM_MOUNT, plugin: "twin" });

  expect(await textsOf(ui)).toEqual(["first"]);

  expect(await ui.keepsBeneath()).toBe(false);

  expect(NEVER_RAN).toEqual([]);
});

vitest("a ui.render hook that throws on the first draw does not reject the mount", async () => {
  const seen: Drawn = {};

  const result = await reportOf([BOOMER], async ($) => {
    const ui = await $.ui.mount({ ...BOOM_MOUNT, props: { boom: true } });

    seen.texts = await textsOf(ui);

    seen.beneath = await ui.keepsBeneath();
  });

  expect(result).toMatch(skipped("boomer"));

  expect(seen).toStrictEqual({ texts: [], beneath: true });
});

const ACT_CASES: ReadonlyArray<readonly [string, (ui: Loose) => Promise<void>, string]> = [
  ["key()", (ui) => ui.key(), "a mounted drawing: event.key: expected string"],
  ["key('a')", (ui) => ui.key("a"), "a mounted drawing: event.key: expected string"],
  [
    "pointer({})",
    (ui) => ui.pointer({}),
    "a mounted drawing: event.type: expected one of down, move, up, enter, leave; event.x: expected number; event.y: expected number",
  ],
  [
    "pointer button",
    (ui) => ui.pointer({ type: "down", x: 1, y: 2, button: "x" }),
    "a mounted drawing: event.button: expected one of left, middle, right",
  ],
  ["post(undefined)", (ui) => ui.post(undefined), "a mounted drawing: data: expected nonoptional"],
  ["setBeneath('x')", (ui) => ui.setBeneath("x"), "a mounted drawing: beneath: expected array"],
  [
    "setBeneath item",
    (ui) => ui.setBeneath([{ type: "Text" }]),
    "a mounted drawing: beneath.0.x: expected number; beneath.0.y: expected number; beneath.0.columns: expected number; beneath.0.rows: expected number; beneath.0.kind: expected one of interface, conversation",
  ],
  ["resize()", (ui) => ui.resize(), "a mounted drawing: columns: expected number; rows: expected number"],
  ["resize(50)", (ui) => ui.resize(50), "a mounted drawing: columns: expected number; rows: expected number"],
  ["setWindowFocused", (ui) => ui.setWindowFocused("yes"), "a mounted drawing: isFocused: expected boolean"],
  ["setMotionReduced", (ui) => ui.setMotionReduced(1), "a mounted drawing: isReduced: expected boolean"],
  ["advance('x')", (ui) => ui.advance("x"), "a mounted drawing: ms: expected number"],
  ["advance(-1)", (ui) => ui.advance(-1), "a mounted drawing: ms: Too small: expected number to be >=0"],
];

test("every act rejects an invalid argument with the binary's exact text", { plugins: [BOOMER] }, async ($) => {
  const ui = await $.ui.mount({ ...BOOM_MOUNT, props: {} });

  const loose: Loose = ui;

  for (const [label, run, expected] of ACT_CASES) {
    expect([label, await failure(run(loose))]).toEqual([label, expected]);
  }
});

test("key, pointer, post, setBeneath and resize reject with the no-Client text, the others resolve", {
  plugins: [BOOMER],
}, async ($) => {
  const ui = await $.ui.mount({ ...BOOM_MOUNT, props: {} });

  expect(await failure(ui.key({ key: "a" }))).toBe("key: the drawing holds no Client");

  expect(await failure(ui.pointer({ type: "move", x: 0, y: 0 }))).toBe("pointer: the drawing holds no Client");

  expect(await failure(ui.post({ type: "x" }))).toBe("post: the drawing holds no Client");

  expect(await failure(ui.setBeneath([]))).toBe("setBeneath: the drawing holds no Client");

  expect(await failure(ui.resize({ columns: 80, rows: 24 }))).toBe("resize: the drawing holds no Client");

  expect(await ui.setWindowFocused(false)).toBeUndefined();

  expect(await ui.setMotionReduced(false)).toBeUndefined();

  expect(await ui.advance(0)).toBeUndefined();

  expect(await ui.advance(5)).toBeUndefined();
});

test("after unmount an invalid argument still wins, and a valid one rejects as unmounted", {
  plugins: [BOOMER],
}, async ($) => {
  const ui = await $.ui.mount({ ...BOOM_MOUNT, props: {} });

  const loose: Loose = ui;

  await ui.unmount();

  expect(await failure(loose.key())).toBe("a mounted drawing: event.key: expected string");

  expect(await failure(loose.pointer({}))).toBe(
    "a mounted drawing: event.type: expected one of down, move, up, enter, leave; event.x: expected number; event.y: expected number",
  );

  expect(await failure(loose.redraw("x"))).toBe("a mounted drawing: props: expected record");

  const valid = await Promise.all([
    failure(ui.key({ key: "a" })),
    failure(ui.pointer({ type: "up", x: 1, y: 1 })),
    failure(ui.post({})),
    failure(ui.setBeneath([])),
    failure(ui.resize({ columns: 1, rows: 1 })),
    failure(ui.setWindowFocused(true)),
    failure(ui.setMotionReduced(true)),
    failure(ui.advance(1)),
    failure(ui.redraw()),
    failure(ui.keepsBeneath()),
    failure(ui.unmount()),
  ]);

  expect(valid).toEqual(Array.from({ length: 11 }, () => "this drawing was unmounted"));
});

const TWICE: Plugin = {
  name: "twice",
  register(on) {
    on("ui.render", { component: "Pane", requestId: "twice" }, async ($, e, next) => {
      await next(e);

      throw new Error("late boom");
    });

    on("ui.render", { component: "Pane", requestId: "twice" }, ($, e) => {
      const { Text } = $.ui.resolve(e);

      return Text({ children: ["B text"] });
    });
  },
};

const TWICE_MOUNT = { plugin: "twice", surface: "terminal", component: "Pane", requestId: "twice" };

vitest("a hook throwing after next(e) does not keep the drawing of its own plugin's later hook", async () => {
  const seen: Drawn = {};

  const result = await reportOf([TWICE], async ($) => {
    const ui = await $.ui.mount(TWICE_MOUNT);

    seen.texts = await textsOf(ui);

    seen.beneath = await ui.keepsBeneath();
  });

  expect(result).toMatch(
    /the engine reported:\n(?: {2}.*\n)* {2}twice's ui\.render hook was skipped: twice: Error: late boom/,
  );

  expect(seen).toStrictEqual({ texts: [], beneath: true });
});

vitest("a hook throwing after next(e) keeps a test stub's tree from beneath, the stub called once", async () => {
  const seen: Drawn = {};
  let calls = 0;

  const lone: Plugin = {
    name: "twice",
    register(on) {
      on("ui.render", { component: "Pane", requestId: "twice" }, async (_$, e, next) => {
        await next(e);

        throw new Error("late boom");
      });
    },
  };

  await reportOf([lone], async ($, on) => {
    on("ui.render", { component: "Pane", requestId: "twice" }, (h, e) => {
      calls++;

      const { Text } = h.ui.resolve(e);

      return Text({ children: ["stub text"] });
    });

    const ui = await $.ui.mount(TWICE_MOUNT);

    seen.texts = await textsOf(ui);
  });

  expect([seen.texts, calls]).toEqual([["stub text"], 1]);
});

test("a throwing test stub with a plain error passes the test and draws the engine node", {
  plugins: [NEXTER],
}, async ($, on) => {
  on("ui.render", { component: "Pane", requestId: "next" }, () => {
    throw new Error("stub broke");
  });

  const ui = await $.ui.mount(NEXTER_MOUNT);

  expect(await textsOf(ui)).toEqual([]);
});

vitest("a failing expect inside a ui.render hook fails the test with the original assertion error", async () => {
  const result = await reportOf([NEXTER], async ($, on) => {
    on("ui.render", { component: "Pane", requestId: "next" }, () => {
      expect(1).toBe(2);
    });

    await $.ui.mount(NEXTER_MOUNT);
  });

  expect(result).toMatch(/expected 1 to be 2/);
});

test("a concurrent second unmount and a redraw during an unmount reject", { plugins: [NEXTER] }, async ($) => {
  const first = await $.ui.mount(NEXTER_MOUNT);

  const twice = (await Promise.allSettled([first.unmount(), first.unmount()])).map((r) => r.status);

  expect(twice).toEqual(["fulfilled", "rejected"]);

  const second = await $.ui.mount(NEXTER_MOUNT);

  const mixed = await Promise.allSettled([second.unmount(), second.redraw()]);

  expect(mixed.map((r) => r.status)).toEqual(["fulfilled", "rejected"]);
});

test("a redraw queued before unmount still draws", {
  plugins: [{
    name: "counter",
    register(on) {
      on("ui.render", { component: "Pane" }, async ($, e) => {
        const { Text } = $.ui.resolve(e);

        return Text({ children: [JSON.stringify(e.props ?? null)] });
      });
    },
  }],
}, async ($) => {
  const ui = await $.ui.mount({ plugin: "counter", surface: "terminal", component: "Pane", requestId: "c" });

  const pending = ui.redraw({ x: 1 });

  await ui.unmount();
  await pending;

  expect(JSON.stringify(await ui.drawn())).toContain("x");
});

test("a command.run hook registered with a wildcard pattern cannot re-enter command.run", {
  plugins: [{
    name: "wild",
    register(on) {
      on("command.*", { command: "w" }, async ($) => ({
        text: await $.command.run({ command: "w" }).then(
          () => "ran",
          (error: unknown) => (error instanceof Error ? error.message : String(error)),
        ),
      }));
    },
  }],
}, async ($) => {
  expect(await text($.command.run({ command: "w" }))).toContain("called from a command.run hook");
});

test("a wildcard hook dispatched for another event is not held by command.run", {
  plugins: [{
    name: "wild",
    register(on) {
      on("*", async ($) => ({
        text: await $.session.compact({}).then(
          () => "ran",
          (error: unknown) => (error instanceof Error ? error.message : String(error)),
        ),
      }));
    },
  }],
}, async ($) => {
  const answer = await $.turn.complete({ answer: "x" });

  expect(JSON.stringify(answer)).not.toContain("command.run hook");
  expect(JSON.stringify(answer)).toContain("session.compact");
});

test("the re-entry refusal names the calling plugin, not the plugin of the re-entered hook", {
  plugins: [
    {
      name: "b",
      register(on) {
        on("ui.close", { id: "x" }, async ($) => ({ value: await $.command.run({ command: "a" }) })).catch((
          _,
          _e,
          next,
        ) => ({ value: `${next.error?.kind}: ${next.error?.message}` }));
      },
    },
    {
      name: "a",
      register(on) {
        on("command.run", { command: "a" }, async ($) => ({ text: String(await $.ui.close({ id: "x" })) }));
      },
    },
  ],
}, async ($) => {
  const message = await text($.command.run({ command: "a" }));

  expect(message).toContain("throw: b: command.run: called from a command.run hook");
  expect(message).not.toContain("a: command.run:");
});

const wrap = (on: RuntimeOn): RuntimeOn => (event: string, ...rest: [HookFn] | [Data, HookFn]) =>
  rest.length === 1 ? on(event, rest[0]) : on(event, rest[0], rest[1]);

test(
  "mock.clock's set moves forward, and refuses a time before now or not a number as the engine does",
  async (_$, on) => {
    const clock = mock.clock(on);

    await clock.advance(1000);

    await clock.set(1000);

    await clock.set(1500.5);

    expect(clock.now()).toBe(1500.5);

    const backwards = "set(ms): a time in milliseconds at or past now (1500.5); the clock does not run backwards";

    expect(() => clock.set(500)).toThrow(new TypeError(backwards));

    expect(() => clock.set(Number.NaN)).toThrow(new TypeError(backwards));

    expect(clock.now()).toBe(1500.5);
  },
);

test(
  "a mod's $.clock.now() follows mock.clock and advance, which is how a mod's time windows are tested",
  async ($, on) => {
    const clock = mock.clock(on, { now: 1_000_000 });

    expect(await text($.command.run({ command: "now" }))).toBe("1000000");

    await clock.advance(16_000);

    expect(await text($.command.run({ command: "now" }))).toBe("1016000");
  },
);

test(
  "mock.clock registers clock.now, clock.sleep, clock.after and clock.every through the on it is given",
  async ($, on) => {
    const seen: Array<string> = [];
    const calls: Array<string> = [];

    const recording: RuntimeOn = (event: string, ...rest: [HookFn] | [Data, HookFn]) => {
      seen.push(event);

      const fn = rest.length === 1 ? rest[0] : rest[1];
      const counted: HookFn = ($, e, next) => (calls.push(event), fn($, e, next));

      return rest.length === 1 ? on(event, counted) : on(event, rest[0], counted);
    };

    mock.clock(recording);

    expect(seen.toSorted()).toEqual(["clock.after", "clock.every", "clock.now", "clock.sleep"]);

    expect(await text($.command.run({ command: "now" }))).toBe("0");

    expect(calls).toEqual(["clock.now"]);
  },
);

test("mock.clock accepts a function that wraps the test's on, as the engine does", async (_$, on) => {
  const clock = mock.clock(wrap(on));

  await clock.advance(1);

  expect(clock.now()).toBe(1);
});

vitest("concurrent tests each resolve a wrapped on to their own engine", async () => {
  const bodies: Array<() => Promise<void>> = [];
  const { test: capture } = createKit({
    modules: [probe],
    plugin: "probe",
    runner: (_name, _opts, fn) => void bodies.push(fn),
  });

  const nows: Array<number> = [];

  for (const start of [10, 20]) {
    capture("x", async (_$, on) => {
      await Promise.resolve();

      nows.push(mock.clock(wrap(on), { now: start }).now());
    });
  }

  await Promise.all(bodies.map(async (body) => body()));

  expect(nows.toSorted((a, b) => a - b)).toEqual([10, 20]);
});

vitest("a mock called outside a test still throws", () => {
  expect(() => mock.clock(() => ({ catch: () => undefined }))).toThrow("mock: pass the test's own on");
});

const twice = [
  (on: RuntimeOn) => {
    on("env.get", () => ({ value: "a" }));
    on("env.get", () => ({ value: "b" }));
  },
  (on: RuntimeOn) => {
    mock.clock(on);
    on("clock.after", () => ({ value: undefined }));
  },
];

for (const [i, arrange] of twice.entries()) {
  vitest(`a second matcher-less on() for an event fails the test as the engine does (${i})`, async () => {
    let body: (() => Promise<void>) | undefined;
    const { test: capture } = createKit({
      modules: [probe],
      plugin: "probe",
      runner: (_name, _opts, fn) => (body = fn),
    });

    capture("x", (_$, on) => arrange(on));

    if (!body) {
      throw new Error("runner not called");
    }

    await expect(body()).rejects.toThrow(/test: hooks module did not load: on\("[\w.]+"\) registered twice/);
  });
}

test("mock.env answers from a copy of its variables, as the engine does", async ($, on) => {
  const variables = { VAR: "first" };

  mock.env(on, variables);

  expect(await text($.command.run({ command: "env" }))).toBe("first");

  variables.VAR = "second";

  expect(await text($.command.run({ command: "env" }))).toBe("first");
});

test("two stubs for one event with different matchers are allowed", async ($, on) => {
  on("command.run", { command: "a" }, () => ({ text: "a" }));
  on("command.run", { command: "b" }, () => ({ text: "b" }));

  expect(await text($.command.run({ command: "b" }))).toBe("b");
});

const declared = {
  n: { type: "number", title: "Num", min: 1, max: 10 },
  s: { type: "string", title: "Str" },
  b: { type: "boolean", title: "Bool" },
  d: { type: "directory", title: "Dir" },
  m: { type: "string", title: "Multi", multiple: true },
  r: { type: "string", title: "Req", required: true },
};

for (
  const [label, options, problem] of [
    ["a string for a number", { r: "x", n: "10" }, "Num must be a number"],
    ["a number below min", { r: "x", n: 0 }, "Num must be at least 1"],
    ["a number above max", { r: "x", n: 11 }, "Num must be at most 10"],
    ["a number for a string", { r: "x", s: 3 }, "Str must be a string"],
    ["a string for a boolean", { r: "x", b: "yes" }, "Bool must be a boolean"],
    ["a number for a directory", { r: "x", d: 3 }, "Dir must be a path string"],
    ["a missing required option", {}, "Req is required but not provided"],
  ] as const
) {
  vitest(`an option that does not fit userConfig fails the test as the engine does: ${label}`, async () => {
    let body: (() => Promise<void>) | undefined;
    const { test: capture } = createKit({
      modules: [probe],
      plugin: "probe",
      userConfig: declared,
      runner: (_name, _opts, fn) => (body = fn),
    });

    capture("x", { options }, () => undefined);

    if (!body) {
      throw new Error("runner not called");
    }

    await expect(body()).rejects.toThrow(
      `probe: hooks module did not load: options do not fit plugin.json userConfig: ${problem}`,
    );
  });
}

vitest("options that fit userConfig, an unknown key and a multiple string run the test", async () => {
  let body: (() => Promise<void>) | undefined;
  const { test: capture } = createKit({
    modules: [probe],
    plugin: "probe",
    userConfig: declared,
    runner: (_name, _opts, fn) => (body = fn),
  });

  capture("x", { options: { r: "x", n: 5, m: "a", extra: 1 } }, () => undefined);

  await expect(body?.()).resolves.toBeUndefined();
});
