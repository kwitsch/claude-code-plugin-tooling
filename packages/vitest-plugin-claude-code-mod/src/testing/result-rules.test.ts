/* oxlint-disable vitest/no-standalone-expect, quality/no-unknown-returns -- tests are declared through the kit's own test, which the rule does not recognise as a test block; the answers are deliberately malformed, which the typed on rejects */
import { expect, test as vitest } from "vitest";
import type { Body, TestOptions } from "./api-types.js";
import { createKit } from "./kit.js";

type Api = Parameters<Body>[0];

interface Row {
  event: string;
  call: ($: Api) => Promise<unknown>;
  valid: ReadonlyArray<unknown>;
  violating: ReadonlyArray<readonly [answer: unknown, reason: string]>;
}

const probe = new URL("./mods/probe.ts", import.meta.url);
const { test } = createKit({ modules: [probe], plugin: "probe" });

const DECISION = "no { decision } (one of allow, ask, deny)";
const UNREADABLE = "a result the site cannot read";
const NEITHER = "neither { result } nor { deny }";
const DESCRIPTION = "no { description } (a string)";
const OFFERED = "no { isOffered } (a boolean)";
const SPAWN = "neither { model } nor { deny }";
const REPORT = "neither { text } nor { consumed }";
const NOT_OBJECT = "something that is not a result object";
const SHOWN = "no { isShown } (a boolean)";
const RENDER = "something that is not a tree element";
const SITE = { component: "Pane", requestId: "x" };
const provider = { plugin: "engine", tier: "core" };

const decisions: ReadonlyArray<unknown> = [{ decision: "allow" }, { decision: "ask" }, { decision: "deny" }];
const undecided: Row["violating"] = [
  [{}, DECISION],
  [{ decision: "maybe" }, DECISION],
  [null, UNREADABLE],
  ["allow", UNREADABLE],
];

const rows: ReadonlyArray<Row> = [
  {
    event: "tool.check",
    call: ($) => $.tool.check({ tool: "Bash", input: {} }),
    valid: decisions,
    violating: undecided,
  },
  {
    event: "tool.judge",
    call: ($) => $.tool.judge({ tool: "Bash", input: {} }),
    valid: decisions,
    violating: undecided,
  },
  {
    event: "tool.run",
    call: ($) => $.tool.run({ tool: "Bash", command: "ls" }),
    valid: [{ result: "x" }, { deny: "no" }],
    violating: [[{ value: "x" }, NEITHER], [null, NEITHER]],
  },
  {
    event: "tool.describe",
    call: ($) => $.tool.describe({ tool: "Bash", description: "d", provider }),
    valid: [{ description: "d" }],
    violating: [[{}, DESCRIPTION], [{ description: 1 }, DESCRIPTION], [null, DESCRIPTION], ["d", DESCRIPTION]],
  },
  {
    event: "tool.offer",
    call: ($) => $.tool.offer({ tool: "Bash", provider, for: "list" }),
    valid: [{ isOffered: true }, { isOffered: false }],
    violating: [[{}, OFFERED], [{ isOffered: "yes" }, OFFERED], [null, NOT_OBJECT], ["yes", NOT_OBJECT]],
  },
  {
    event: "agent.offer",
    call: ($) => $.agent.offer({ agent: "Explore", description: "d", source: "built-in", provider }),
    valid: [{ isOffered: true }, { isOffered: false }],
    violating: [[{}, OFFERED], [{ isOffered: "yes" }, OFFERED], [null, NOT_OBJECT], ["yes", NOT_OBJECT]],
  },
  {
    event: "agent.spawn",
    call: ($) =>
      $.agent.spawn({
        tool_use_id: "t",
        prompt: "p",
        description: "d",
        subagentType: "Explore",
        provider,
        parentModel: "m",
      }),
    valid: [{ model: "m" }, { model: "m", result: { agentId: "a" } }, { deny: "no" }],
    violating: [
      [{}, SPAWN],
      [{ value: "x" }, SPAWN],
      [{ result: { agentId: "a" } }, SPAWN],
      [null, NOT_OBJECT],
      ["x", NOT_OBJECT],
    ],
  },
  {
    event: "agent.report",
    call: ($) => $.agent.report({ agentId: "a", subagentType: "Explore", provider, status: "completed", text: "t" }),
    valid: [{ text: "x" }, { consumed: "seen" }],
    violating: [
      [{}, REPORT],
      [{ value: "x" }, REPORT],
      [{ result: "x" }, REPORT],
      [{ deny: "no" }, REPORT],
      [null, NOT_OBJECT],
      ["x", NOT_OBJECT],
    ],
  },
  {
    event: "ui.tip",
    call: ($) => $.ui.tip({ candidates: [] }),
    valid: [{ id: null }, { id: "t", text: "x" }],
    violating: [
      [{}, UNREADABLE],
      [{ value: "x" }, UNREADABLE],
      [{ result: "x" }, UNREADABLE],
      [{ deny: "no" }, UNREADABLE],
      [null, NOT_OBJECT],
      ["x", NOT_OBJECT],
    ],
  },
  {
    event: "ui.offer",
    call: ($) => $.ui.offer({ kind: "hint", place: "toast", id: "stash-hint" }),
    valid: [{ isShown: true }, { isShown: false }],
    violating: [
      [{}, SHOWN],
      [{ isShown: "yes" }, SHOWN],
      [{ deny: "no" }, SHOWN],
      [null, NOT_OBJECT],
      ["x", NOT_OBJECT],
    ],
  },
  {
    event: "ui.scroll",
    call: ($) => $.ui.scroll({ component: "Pane", requestId: "x", offset: 0, by: 1 }),
    valid: [{}, { deny: "no-surface" }],
    violating: [[null, NOT_OBJECT], ["x", NOT_OBJECT]],
  },
  {
    event: "ui.focus",
    call: ($) => $.ui.focus({ component: "Pane", requestId: "x", origin: { kind: "key" } }),
    valid: [{}, { deny: "no-surface" }],
    violating: [[null, NOT_OBJECT], ["x", NOT_OBJECT]],
  },
];

const escaped = (s: string): string => s.replaceAll(/[.*+?^${}()|[\]\\]/g, String.raw`\$&`);

const skipped = (plugin: string, event: string, reason: string): RegExp =>
  new RegExp(
    `the engine reported:\\n(?: {2}.*\\n)* {2}${escaped(plugin)}'s ${escaped(event)} hook was skipped: ${
      escaped(plugin)
    }: returned ${escaped(reason)}`,
  );

const capture = (opts: TestOptions, build: Body): () => Promise<void> => {
  let body: (() => Promise<void>) | undefined;
  const { test: run } = createKit({ modules: [probe], plugin: "probe", runner: (_name, _opts, fn) => (body = fn) });

  run("x", opts, build);

  if (!body) {
    throw new Error("runner not called");
  }

  return body;
};

const relay = (event: string, answer: unknown): TestOptions => ({
  plugins: [{
    name: "relay",
    register(on) {
      on(event, () => answer);
    },
  }],
});

for (const row of rows) {
  for (const answer of row.valid) {
    test(`${row.event} resolves the valid answer ${JSON.stringify(answer)} unchanged`, async ($, on) => {
      on(row.event, () => answer);

      expect(await row.call($)).toEqual(answer);
    });
  }

  for (const [answer, reason] of row.violating) {
    vitest(`${row.event} skips a stub answering ${JSON.stringify(answer)} with "${reason}"`, async () => {
      const body = capture({}, async ($, on) => {
        on(row.event, () => answer);

        await row.call($).catch(() => undefined);
      });

      await expect(body()).rejects.toThrow(skipped("test", row.event, reason));
    });
  }
}

vitest("a hook of an inline plugin answering a malformed tool.check result is skipped under its plugin", async () => {
  const body = capture(relay("tool.check", {}), async ($) => {
    await $.tool.check({ tool: "Bash", input: {} }).catch(() => undefined);
  });

  await expect(body()).rejects.toThrow(skipped("relay", "tool.check", DECISION));
});

vitest("a skipped violating hook lets the hook beneath answer, and the violation is still reported", async () => {
  let got: unknown;
  const body = capture(
    {
      plugins: [
        { name: "relay", register: (on) => void on("tool.check", () => ({})) },
        { name: "backup", register: (on) => void on("tool.check", () => ({ decision: "allow" })) },
      ],
    },
    async ($) => {
      got = await $.tool.check({ tool: "Bash", input: {} });
    },
  );

  await expect(body()).rejects.toThrow(skipped("relay", "tool.check", DECISION));

  expect(got).toEqual({ decision: "allow" });
});

vitest("a catch handler answering a malformed tool.check result does not hide the failure", async () => {
  const body = capture({}, async ($, on) => {
    on("tool.check", () => {
      throw new Error("boom");
    }).catch(() => ({}));

    await $.tool.check({ tool: "Bash", input: {} });
  });

  await expect(body()).rejects.toThrow(
    /the engine reported:\n(?: {2}.*\n)* {2}in the test's tool\.check hook: boom/,
  );
});

test("a catch handler answering a valid tool.check result is accepted", async ($, on) => {
  on("tool.check", () => {
    throw new Error("boom");
  }).catch(() => ({ decision: "allow" }));

  expect(await $.tool.check({ tool: "Bash", input: {} })).toEqual({ decision: "allow" });
});

const mountOf = (plugin: string) => ({
  plugin,
  component: "Pane",
  requestId: "x",
  surface: "terminal",
  viewport: { columns: 100, rows: 30 },
  props: {},
});

const rendered: ReadonlyArray<unknown> = [{}, { value: "x" }, { result: "x" }, { deny: "no" }, null, "x"];

test("a ui.render stub answering the kit's Text element passes", async ($, on) => {
  on("ui.render", SITE, (h, e) => {
    const { Text } = h.ui.resolve(e);

    return Text({ children: ["x"] });
  });

  const ui = await $.ui.mount(mountOf("probe"));

  expect((await ui.findAll({ type: "Text" })).map((n) => n.text)).toEqual(["x"]);
});

test("a ui.render stub answering the kit's Box of Text passes", async ($, on) => {
  on("ui.render", SITE, (h, e) => {
    const { Box, Text } = h.ui.resolve(e);

    return Box({ children: [Text({ children: ["x"] })] });
  });

  const ui = await $.ui.mount(mountOf("probe"));

  expect((await ui.findAll({ type: "Text" })).map((n) => n.text)).toEqual(["x"]);
});

for (const answer of rendered) {
  vitest(`ui.render skips a stub answering ${JSON.stringify(answer)} with "${RENDER}"`, async () => {
    const body = capture({}, async ($, on) => {
      on("ui.render", SITE, () => answer);

      await $.ui.mount(mountOf("probe"));
    });

    await expect(body()).rejects.toThrow(skipped("test", "ui.render", RENDER));
  });
}

vitest("a hook of an inline plugin answering a malformed ui.render result is skipped under its plugin", async () => {
  let kept: boolean | undefined;
  const body = capture(relay("ui.render", {}), async ($) => {
    const ui = await $.ui.mount(mountOf("relay"));

    kept = await ui.keepsBeneath();
  });

  await expect(body()).rejects.toThrow(skipped("relay", "ui.render", RENDER));

  expect(kept).toBe(true);
});
