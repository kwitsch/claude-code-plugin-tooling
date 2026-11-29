// The kit's own rules: stubs before $, unanswered calls, skipped hooks and the engine report, origins, inline plugins,
// budgets, re-entry, $.state, next.to, tiers, the store limit, RegExp matchers, mounts and escape rejection.
import { expect, test as vitest, vi } from "vitest";
import { tier } from "./index.js";
import { createKit, type On, type Tier } from "./kit.js";

const probe = new URL("./mods/probe.ts", import.meta.url);
const { test } = createKit({ modules: [probe], plugin: "probe", options: { a: 1, b: 1 } });
/** The `text` of a command.run result. */
const text = async (p: Promise<unknown>) => ((await p) as { text: string }).text;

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

test("a hook whose call rejects unhandled is skipped, so the event reaches the bottom", async ($) => {
  await expect($.command.run({ command: "unhandled" })).rejects.toThrow("no implementation for command.run");
});

test("a throwing hook is skipped and the chain goes on beneath it", async ($, on) => {
  on("tool.call", () => ({ result: "stub" }));
  expect(await $.tool.call({ tool: "Bash", command: "ls" })).toEqual({ result: "stub" });
});

vitest("a failing test lists the skipped hooks under the engine reported", async () => {
  let body: (() => Promise<void>) | undefined;
  // Capture the wrapped body instead of registering a nested vitest test.
  const { test: capture } = createKit({ modules: [probe], plugin: "probe", runner: (_name, _opts, fn) => (body = fn) });
  capture("x", async ($, on) => {
    on("tool.call", () => ({ result: "stub" }));
    await $.tool.call({ tool: "Bash" });
    expect(1).toBe(2);
  });
  if (!body) throw new Error("runner not called");
  await expect(body()).rejects.toThrow(/the engine reported:\n {2}in probe's tool\.call hook: probe broke/);
});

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

/** The next.signal each hook of the abandonment test saw. */
const seen: { above?: AbortSignal; below?: AbortSignal } = {};
test("a hook that settles before its next abandons the rest of the chain: next.signal aborts beneath it only", {
  plugins: [{
    name: "above",
    tier: "prepend",
    register(on) {
      on(
        "prompt.submit",
        (_$, e, next) => (seen.above = next.signal, void Promise.resolve(next(e)).catch(() => {}), {}),
      );
    },
  }],
}, async ($, on) => {
  let release = () => {};
  on("prompt.submit", (_$, _e, next) => (seen.below = next.signal, new Promise((r) => (release = () => r({})))));
  expect(await $.prompt.submit({ text: "x" })).toEqual({});
  expect(seen.above?.aborted).toBe(false);
  expect(seen.below?.aborted).toBe(true);
  release();
});

/** Opens the gate of the late-dispatch abandonment test. */
let open = () => {};
test("a hook dispatched after its chain was abandoned passes the abort on", {
  plugins: [{
    name: "above",
    tier: "prepend",
    register(on) {
      on("prompt.submit", (_$, e, next) => (void Promise.resolve(next(e)).catch(() => {}), {}));
    },
  }, {
    name: "mid",
    register(on) {
      on("prompt.submit", async (_$, e, next) => (await new Promise<void>((r) => (open = r)), next(e)));
    },
  }, {
    name: "low",
    register(on) {
      on("prompt.submit", (_$, e, next) => next(e));
    },
  }],
}, async ($, on) => {
  // The stub resolves this when the late dispatch reaches it, so the test awaits the dispatch itself.
  const late = new Promise<AbortSignal>((resolve) => {
    on("prompt.submit", (_$, _e, next) => (resolve(next.signal), {}));
  });
  expect(await $.prompt.submit({ text: "x" })).toEqual({});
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
    // tally's hook runs first and counts; probe's throwing hook is skipped beneath it.
    expect(await $.tool.call({ tool: "Bash" })).toEqual({ result: "stub" });
    expect(await text($.command.run({ command: "tally" }))).toBe("Claude has made 1 tool calls since this mod loaded");
    expect(1).toBe(2);
  });
  if (!body) throw new Error("runner not called");
  // Both modules are one plugin: their bare tool.call hooks collide.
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
  expect(() => tier("bogus" as Tier)).toThrow("tier: unknown tier \"bogus\"");
});

test("next.to from a prepend hook skips every hook between it and the tier it names", {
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
  expect(await $.tool.call({ tool: "Bash" })).toEqual({ result: "core" });
});

test("next.to from a user hook fails the hook", {
  plugins: [{
    name: "user-mod",
    register(on) {
      on("tool.call", (_$, e, next) => next.to(e, "core")).catch((_$, _e, next) => ({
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
      on("prompt.edit", () => new Promise(() => {})).catch((_$, _e, next) => ({
        text: `${next.error?.kind} ${String(next.error?.message)} ${next.error?.budget} ${next.budget.ms}`,
      }));
    },
  }],
}, async ($) => {
  expect(await $.prompt.edit({ text: "x" })).toEqual({ text: "timeout undefined 1000 1000" });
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
    on("prompt.edit", () => ({ text: "stub" }));
    expect(await $.prompt.edit({ text: "x" })).toEqual({ text: "stub" });
    expect(1).toBe(2);
  });
  if (!body) throw new Error("runner not called");
  await expect(body()).rejects.toThrow(/in slow's prompt\.edit hook: exceeded its 50 ms budget/);
});

test("next.budget holds the hook's whole budget and what is left of it", {
  plugins: [{
    name: "timed",
    register(on) {
      on("prompt.edit", (_$, _e, next) => ({ text: JSON.stringify(next.budget) }));
    },
  }],
}, async ($) => {
  const budget = JSON.parse(((await $.prompt.edit({ text: "x" })) as { text: string }).text);
  expect(budget.ms).toBe(50);
  expect(budget.remainingMs).toBeGreaterThan(0);
  expect(budget.remainingMs).toBeLessThanOrEqual(50);
});

test("a stub's next.budget meters nothing", async ($, on) => {
  on("prompt.edit", (_$, _e, next) => ({ text: `${next.budget.ms} ${next.budget.remainingMs}` }));
  expect(await $.prompt.edit({ text: "x" })).toEqual({ text: "0 Infinity" });
});

test("a hook's budget stands still while its next is in flight", {
  plugins: [{
    name: "waiting",
    register(on) {
      on("prompt.edit", (_$, e, next) => next(e)).catch(() => ({ text: "timed out" }));
    },
  }],
}, async ($, on) => {
  on("prompt.edit", () => new Promise((r) => setTimeout(() => r({ text: "slow" }), 120)));
  expect(await $.prompt.edit({ text: "x" })).toEqual({ text: "slow" });
});

test("a .catch handler past its 1 s budget is skipped with its hook", {
  plugins: [{
    name: "broken",
    register(on) {
      on("prompt.edit", () => {
        throw new Error("broke");
      }).catch(() => new Promise(() => {}));
    },
  }],
}, async ($, on) => {
  on("prompt.edit", () => ({ text: "stub" }));
  expect(await $.prompt.edit({ text: "x" })).toEqual({ text: "stub" });
});

/** Set when the slow tool.call hook of the 10 s budget test starts (its budget timer exists by then). */
let entered = false;
test("a hook past its 10 s budget is skipped and the chain goes on beneath it", {
  plugins: [{
    name: "slow",
    register(on) {
      on("tool.call", { tool: "Slow" }, () => ((entered = true), new Promise(() => {})));
    },
  }],
}, async ($, on) => {
  on("tool.call", () => ({ result: "stub" }));
  await $.command.run({ command: "origin" }); // loads the modules before the clock is faked
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
  try {
    const answer = $.tool.call({ tool: "Slow" });
    for (let i = 0; !entered && i < 1000; i++) await Promise.resolve();
    expect(entered).toBe(true);
    await vi.advanceTimersByTimeAsync(10_000);
    expect(await answer).toEqual({ result: "stub" });
  } finally {
    vi.useRealTimers();
  }
});

test("a mods API call that would re-enter a running hook is refused", {
  plugins: [{
    name: "looper",
    register(on) {
      on("command.run", { command: "loop" }, async ($) => ({ text: String(await $.ui.close({ id: "loop" })) }));
      on("ui.close", { id: "loop" }, async ($) => ({ value: await $.command.run({ command: "loop" }) })).catch((
        _$,
        _e,
        next,
      ) => ({ value: `${next.error?.kind}: ${next.error?.message}` }));
    },
  }],
}, async ($) => {
  expect(await text($.command.run({ command: "loop" }))).toBe("throw: command.run: re-entry");
});

/** A plugin whose hooks share a `$.state` value: count bumps it, peek reads it. */
const statePlugin = {
  name: "counter",
  register(on: On) {
    const COUNT = { plugin: "counter", key: "count" };
    on("command.run", { command: "count" }, async ($) => {
      const { value } = (await $.state.get(COUNT)) as { value?: number };
      const written = (await $.state.set(COUNT, (value ?? 0) + 1)) as { isSet: boolean; version: number };
      return { text: `${(value ?? 0) + 1} ${written.isSet} ${written.version}` };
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

/** A plugin that saves its command's args under "k". */
const writer = {
  name: "writer",
  register(on: On) {
    on("command.run", { command: "save" }, async ($, e) => {
      try {
        await $.store.set("k", e.args);
        return { text: "saved" };
      } catch (err) {
        return { text: `rejected: ${(err as Error).message}` };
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
