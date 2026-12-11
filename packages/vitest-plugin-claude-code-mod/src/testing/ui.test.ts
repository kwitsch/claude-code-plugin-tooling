/* oxlint-disable typescript/no-unsafe-type-assertion -- the kit's looser type stands in for the official one, which types the engine calls more strictly than this file makes them */
import { expect, test as official } from "claude-code/testing";
import type { TestFn } from "./api-types.js";

const test: TestFn = official as never;

const failure = async (p: Promise<unknown>) => {
  try {
    await p;

    return "resolved";
  } catch (error) {
    return error instanceof Error ? error.message : String(error);
  }
};

const text = async (p: Promise<unknown>) => {
  const answer = await p;

  if (typeof answer !== "object" || answer === null || !("text" in answer) || typeof answer.text !== "string") {
    throw new TypeError("the answer has no text");
  }

  return answer.text;
};

const PANE = {
  plugin: "vitest-plugin-claude-code-mod",
  component: "Pane",
  requestId: "conformance-tabs",
  surface: "terminal",
  viewport: { columns: 100, rows: 30 },
  props: {
    title: "Tabs",
    isFocused: true,
    bodyColumns: 60,
    placement: "inline",
    scroll: { offset: 0, bodyRows: 10 },
    view: {},
  },
};

const CONTROLS = { ...PANE, requestId: "conformance-controls" };

test("the second tab counts presses and saves the count", async ($, on) => {
  const saved = new Map<unknown, unknown>();

  on("store.get", (_$, e) => ({ value: saved.get(e.key) }));

  on("store.set", (_$, e) => {
    saved.set(e.key, e.value);

    return { value: undefined };
  });

  const ui = await $.ui.mount(PANE);

  await ui.press({ key: "tab-two" });

  await ui.press({ key: "more" });

  expect(await ui.find({ type: "Text", text: /^Count: \d+$/ })).toBeDefined();

  await ui.unmount();

  expect(saved.get("count")).toBe(1);
});

test(
  "find matches a string as a substring, findAll lists every match, and pressing a missing key fails",
  async ($, on) => {
    on("store.get", () => ({ value: 17 }));

    const ui = await $.ui.mount(PANE);

    await ui.press({ key: "tab-two" });

    expect(await ui.find({ type: "Text", text: "7" })).toMatchObject({ type: "Text", text: "Count: 17" });

    expect((await ui.findAll({ type: "Button" })).length).toBe(3);

    expect(await ui.find({ key: "more" })).toMatchObject({ type: "Button", key: "more", props: { label: "More" } });

    expect(await ui.drawn()).toMatchObject({ type: "Box" });

    expect(ui.surface).toBe("terminal");

    expect(await failure(ui.press({ key: "nope" }))).toMatch(
      /^press: no Button of \S+ keyed "nope" is drawn in this Pane on the terminal surface$/,
    );
  },
);

test("a drawn escape sequence fails the mount", async ($) => {
  expect(await failure($.ui.mount({ ...PANE, requestId: "conformance-escape" }))).toMatch(/escape sequence/);
});

test("a press dispatches the engine's payload and runs the pressed element", async ($, on) => {
  const saved = new Map<unknown, unknown>();

  on("store.get", (_$, e) => ({ value: saved.get(e.key) }));

  on("store.set", (_$, e) => {
    saved.set(e.key, e.value);

    return { value: undefined };
  });

  const ui = await $.ui.mount(CONTROLS);

  await ui.press({ key: "press-b" });

  expect(saved.get("pressed")).toBe("b");

  expect(JSON.parse(String(saved.get("seen:press")))).toMatchObject({
    plugin: PANE.plugin,
    element: "press-b",
    component: "Pane",
    requestId: "conformance-controls",
    surface: "terminal",
  });
});

test("an input carries kind and the typed text as value and acts on the value a hook forwards", async ($, on) => {
  const saved = new Map<unknown, unknown>();

  on("store.get", (_$, e) => ({ value: saved.get(e.key) }));

  on("store.set", (_$, e) => {
    saved.set(e.key, e.value);

    return { value: undefined };
  });

  const ui = await $.ui.mount(CONTROLS);

  await ui.input({ key: "name", text: "hello", kind: "change" });

  expect(saved.get("changed")).toBe("HELLO");

  expect(JSON.parse(String(saved.get("seen:input")))).toMatchObject({
    element: "name",
    kind: "change",
    value: "hello",
  });

  await ui.input({ key: "name", text: "bye" });

  expect(saved.get("submitted")).toBe("BYE");

  expect(JSON.parse(String(saved.get("seen:input")))).toMatchObject({ kind: "submit", value: "bye" });
});

test("a select carries the value and acts on the value a hook forwards", async ($, on) => {
  const saved = new Map<unknown, unknown>();

  on("store.get", (_$, e) => ({ value: saved.get(e.key) }));

  on("store.set", (_$, e) => {
    saved.set(e.key, e.value);

    return { value: undefined };
  });

  const ui = await $.ui.mount(CONTROLS);

  await ui.select({ key: "pick", value: "a" });

  expect(saved.get("picked")).toBe("b");

  expect(JSON.parse(String(saved.get("seen:select")))).toMatchObject({ element: "pick", value: "a" });
});

test(
  "a forwarded null, undefined, missing, number or object value falls back to the original value",
  async ($, on) => {
    const saved = new Map<unknown, unknown>();

    on("store.get", (_$, e) => ({ value: saved.get(e.key) }));

    on("store.set", (_$, e) => {
      saved.set(e.key, e.value);

      return { value: undefined };
    });

    for (const mode of ["null", "undefined", "missing", "number", "object"]) {
      saved.clear();

      const ui = await $.ui.mount({ ...CONTROLS, requestId: `conformance-forward-${mode}` });

      await ui.input({ key: "name", text: "hello", kind: "change" });

      await ui.input({ key: "name", text: "bye" });

      await ui.select({ key: "pick", value: "a" });

      expect([mode, saved.get("changed"), saved.get("submitted"), saved.get("picked")]).toEqual([
        mode,
        "hello",
        "bye",
        "a",
      ]);

      await ui.unmount();
    }
  },
);

test("a forwarded empty string value still reaches the closure", async ($, on) => {
  const saved = new Map<unknown, unknown>();

  on("store.get", (_$, e) => ({ value: saved.get(e.key) }));

  on("store.set", (_$, e) => {
    saved.set(e.key, e.value);

    return { value: undefined };
  });

  const ui = await $.ui.mount({ ...CONTROLS, requestId: "conformance-forward-empty" });

  await ui.input({ key: "name", text: "hello", kind: "change" });

  await ui.input({ key: "name", text: "bye" });

  await ui.select({ key: "pick", value: "b" });

  expect([saved.get("changed"), saved.get("submitted"), saved.get("picked")]).toEqual(["", "", ""]);

  await ui.unmount();
});

test("keepsBeneath is true for a hook returning next(e), a hook wrapping it and a site with no hook", async ($) => {
  for (const requestId of ["conformance-next", "conformance-beneath", "conformance-bare"]) {
    const ui = await $.ui.mount({ ...PANE, requestId });

    expect([requestId, await ui.keepsBeneath()]).toEqual([requestId, true]);

    await ui.unmount();
  }
});

test("keepsBeneath is false for a hook drawing its own tree and for a hook discarding next(e)", async ($) => {
  for (const requestId of ["conformance-own", "conformance-discard"]) {
    const ui = await $.ui.mount({ ...PANE, requestId });

    expect([requestId, await ui.keepsBeneath()]).toEqual([requestId, false]);

    await ui.unmount();
  }
});

test("keepsBeneath rejects when the test has its own ui.render hook at the site", async ($, on) => {
  on("ui.render", { component: "Pane", requestId: "conformance-stub" }, (h, e) => {
    const { Text } = h.ui.resolve(e);

    return Text({ children: ["stub text"] });
  });

  const ui = await $.ui.mount({ ...PANE, requestId: "conformance-stub" });

  expect(await failure(ui.keepsBeneath())).toMatch(/has its own ui\.render hook/);
});

test("after unmount keepsBeneath and a second unmount reject", async ($) => {
  const ui = await $.ui.mount({ ...PANE, requestId: "conformance-next" });

  await ui.unmount();

  expect(await failure(ui.keepsBeneath())).toMatch(/was unmounted/);

  expect(await failure(ui.unmount())).toMatch(/was unmounted/);
});

test("a concurrent second unmount rejects", async ($) => {
  const ui = await $.ui.mount({ ...PANE, requestId: "conformance-next" });

  const [, second] = await Promise.all([ui.unmount(), failure(ui.unmount())]);

  expect(second).toMatch(/was unmounted/);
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

const shown = async (ui: { find(q: { type: string }): Promise<{ text: string } | undefined> }) =>
  (await ui.find({ type: "Text" }))?.text;

test("redraw replaces the mounted props, keeps them for a later redraw and resolves undefined", async ($) => {
  const ui = await $.ui.mount({ ...PANE, requestId: "conformance-redraw", props: { title: "A" } });

  expect(await shown(ui)).toBe("title=\"A\"");

  expect(await ui.redraw()).toBeUndefined();

  expect(await shown(ui)).toBe("title=\"A\"");

  expect(await ui.redraw({ title: "B" })).toBeUndefined();

  expect(await shown(ui)).toBe("title=\"B\"");

  expect(await ui.redraw()).toBeUndefined();

  expect(await shown(ui)).toBe("title=\"B\"");

  expect(await ui.redraw({})).toBeUndefined();

  expect(await shown(ui)).toBe("title=undefined");

  expect(await ui.redraw({ title: null })).toBeUndefined();

  expect(await shown(ui)).toBe("title=null");
});

test("redraw rejects a value that is not a record and leaves the drawing unchanged", async ($) => {
  const ui = await $.ui.mount({ ...PANE, requestId: "conformance-redraw", props: { title: "A" } });

  const loose: Loose = ui;

  expect(await failure(loose.redraw("x"))).toMatch(/props: expected record/);

  expect(await failure(loose.redraw(null))).toMatch(/props: expected record/);

  expect(await shown(ui)).toBe("title=\"A\"");
});

test("after unmount redraw validates first, then rejects as unmounted", async ($) => {
  const ui = await $.ui.mount({ ...PANE, requestId: "conformance-redraw", props: { title: "A" } });

  const loose: Loose = ui;

  await ui.unmount();

  expect(await failure(loose.redraw("x"))).toMatch(/props: expected record/);

  expect(await failure(ui.redraw())).toMatch(/was unmounted/);
});

const WRONG: ReadonlyArray<readonly [(ui: Loose) => Promise<void>, RegExp]> = [
  [(ui) => ui.key(), /event\.key: expected string/],
  [(ui) => ui.pointer({}), /event\.type: expected one of/],
  [(ui) => ui.post(undefined), /data: expected nonoptional/],
  [(ui) => ui.setBeneath("x"), /beneath: expected array/],
  [(ui) => ui.setBeneath([{ type: "Text" }]), /beneath\.0\.kind: expected one of/],
  [(ui) => ui.resize(), /columns: expected number/],
  [(ui) => ui.setWindowFocused("yes"), /isFocused: expected boolean/],
  [(ui) => ui.setMotionReduced(1), /isReduced: expected boolean/],
  [(ui) => ui.advance("x"), /ms: expected number/],
  [(ui) => ui.advance(-1), /Too small/],
];

test("an act rejects an invalid argument with the field path", async ($) => {
  const ui = await $.ui.mount({ ...PANE, requestId: "conformance-bare" });

  const loose: Loose = ui;

  for (const [run, expected] of WRONG) {
    expect(await failure(run(loose))).toMatch(expected);
  }
});

test("key, pointer, post, setBeneath and resize reject on a drawing without a Client", async ($) => {
  const ui = await $.ui.mount({ ...PANE, requestId: "conformance-bare" });

  expect(await failure(ui.key({ key: "a" }))).toMatch(/holds no Client/);

  expect(await failure(ui.pointer({ type: "down", x: 1, y: 2 }))).toMatch(/holds no Client/);

  expect(await failure(ui.post({}))).toMatch(/holds no Client/);

  expect(await failure(ui.post("x"))).toMatch(/holds no Client/);

  expect(await failure(ui.setBeneath([]))).toMatch(/holds no Client/);

  expect(await failure(ui.resize({ columns: 80, rows: 24 }))).toMatch(/holds no Client/);
});

test("advance, setWindowFocused and setMotionReduced resolve on a drawing without a Client", async ($) => {
  const ui = await $.ui.mount({ ...PANE, requestId: "conformance-bare" });

  expect(await ui.advance(0)).toBeUndefined();

  expect(await ui.advance(10)).toBeUndefined();

  expect(await ui.setWindowFocused(true)).toBeUndefined();

  expect(await ui.setMotionReduced(true)).toBeUndefined();
});

test("after unmount an act with valid arguments rejects, and an invalid one still reports its field", async ($) => {
  const ui = await $.ui.mount({ ...PANE, requestId: "conformance-bare" });

  const loose: Loose = ui;

  await ui.unmount();

  const results = await Promise.all([
    failure(ui.key({ key: "a" })),
    failure(ui.pointer({ type: "down", x: 1, y: 2 })),
    failure(ui.post({})),
    failure(ui.setBeneath([])),
    failure(ui.resize({ columns: 80, rows: 24 })),
    failure(ui.setWindowFocused(true)),
    failure(ui.setMotionReduced(true)),
    failure(ui.advance(0)),
  ]);

  for (const result of results) {
    expect(result).toMatch(/was unmounted/);
  }

  expect(await failure(loose.key())).toMatch(/event\.key: expected string/);
});

test("a $.state write redraws mounted sites by reader scope", async ($) => {
  const reads = await $.ui.mount({ ...PANE, requestId: "conformance-state-reads" });

  const plain = await $.ui.mount({ ...PANE, requestId: "conformance-state-plain" });

  await reads.drawn();

  await plain.drawn();

  const before: unknown = JSON.parse(await text($.command.run({ command: "renders" })));

  await $.command.run({ command: "state-bump" });

  await reads.drawn();

  await plain.drawn();

  const after: unknown = JSON.parse(await text($.command.run({ command: "renders" })));

  expect(before).toEqual({ reads: 1, plain: 1 });

  expect(after).toEqual({ reads: 2, plain: 1 });

  await reads.unmount();

  await plain.unmount();
});

test("$.ui.notify reaches its stub as { text, ...options }", async ($, on) => {
  const seen: Array<unknown> = [];

  on("ui.notify", (_$, e) => {
    seen.push(e);

    return { value: { isSent: true, channel: "kitty" } };
  });

  await $.command.run({ command: "notify" });

  expect(seen).toEqual([{ text: "hello", title: "T" }]);
});

test(
  "an agent.spawn stub answering { model, result: { agentId } } resolves $.agent.spawn with that agentId",
  async ($, on) => {
    on("agent.spawn", () => ({ model: "m", result: { agentId: "res" } }));

    expect(JSON.parse(await text($.command.run({ command: "spawn" })))).toMatchObject({ agentId: "res" });
  },
);

test("a command.run stub answering a plain CommandRunResult resolves $.command.run with it", async ($, on) => {
  on("command.run", { command: "plain" }, () => ({ text: "done" }));
  on("command.run", { command: "empty" }, () => ({}));

  expect(await $.command.run({ command: "plain" })).toEqual({ text: "done" });
  expect(await $.command.run({ command: "empty" })).toEqual({});
});

test("a mod hook awaiting $.command.run resolves a plain CommandRunResult stub", async ($, on) => {
  on("command.run", { command: "plain" }, () => ({ text: "done" }));
  on("command.run", { command: "empty" }, () => ({}));

  await $.session.start({ source: "startup", cwd: "/p", surface: "terminal", isInteractive: true });

  expect(JSON.parse(await text($.command.run({ command: "nested" })))).toEqual({ plain: { text: "done" }, empty: {} });
});
