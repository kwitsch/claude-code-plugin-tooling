/* oxlint-disable vitest/no-standalone-expect, quality/no-unknown-returns, typescript/no-unsafe-type-assertion -- tests are declared through the kit's own test, which the rule does not recognise as a test block; the rows hand the kit deliberately malformed inputs, which the typed API rejects */
import { expect, test as vitest } from "vitest";
import type { Body, TestOptions } from "./api-types.js";
import { createKit } from "./kit.js";
import type { Data } from "./payload.js";

type Api = Parameters<Body>[0];

interface Row {
  event: string;
  reason: string;
  valid: Data;
  answer: unknown;
  violating: ReadonlyArray<unknown>;
}

const probe = new URL("./mods/probe.ts", import.meta.url);
const { test } = createKit({ modules: [probe], plugin: "probe" });

const TEXT = "no { text } (a string)";
const BLOCKS = "no { blocks } (a list of { name, text })";

const rows: ReadonlyArray<Row> = [
  {
    event: "ui.render",
    reason: "no { props } (an object)",
    valid: { props: {} },
    answer: { type: "Text" },
    violating: [{}, { props: "x" }, { props: null }],
  },
  {
    event: "agent.offer",
    reason: "no { agent }",
    valid: { agent: "Explore" },
    answer: { isOffered: true },
    violating: [{}, { agent: undefined }],
  },
  {
    event: "agent.report",
    reason: TEXT,
    valid: { text: "t" },
    answer: { text: "x" },
    violating: [{}, { text: 1 }],
  },
  {
    event: "prompt.submit",
    reason: "no { text }",
    valid: { text: "x" },
    answer: { text: "t" },
    violating: [{}, { text: undefined }],
  },
  {
    event: "prompt.fill",
    reason: TEXT,
    valid: { text: "x" },
    answer: { isFilled: true },
    violating: [{}, { text: 1 }],
  },
  {
    event: "prompt.suggest",
    reason: TEXT,
    valid: { text: "x" },
    answer: { isShown: true },
    violating: [{}, { text: 1 }],
  },
  {
    event: "prompt.edit",
    reason: "no { text, inputText } (strings)",
    valid: { text: "x", inputText: "" },
    answer: { text: "t", cursor: 0 },
    violating: [{}, { text: "x" }, { inputText: "" }, { text: 1, inputText: "" }],
  },
  {
    event: "prompt.section",
    reason: "no { name }",
    valid: { name: "memory" },
    answer: { text: "t" },
    violating: [{}],
  },
  {
    event: "prompt.context",
    reason: BLOCKS,
    valid: { blocks: [{ name: "n", text: "t" }] },
    answer: { blocks: [] },
    violating: [{}, { blocks: "x" }, { blocks: [{ name: "n" }] }],
  },
  {
    event: "prompt.compose",
    reason: "no { promptModel } (a model id)",
    valid: { promptModel: "m" },
    answer: { sections: [] },
    violating: [{}, { promptModel: "" }, { promptModel: 1 }],
  },
  {
    event: "prompt.attachment",
    reason: TEXT,
    valid: { type: "file", text: "x" },
    answer: { text: "t" },
    violating: [{}, { type: "file" }, { text: 1 }],
  },
  {
    event: "tool.describe",
    reason: "no { tool }",
    valid: { tool: "Bash" },
    answer: { description: "d" },
    violating: [{}],
  },
  {
    event: "command.describe",
    reason: "no { description } (a string)",
    valid: { description: "d" },
    answer: { description: "d" },
    violating: [{}, { description: 1 }],
  },
  {
    event: "config.set",
    reason: "no { value }",
    valid: { value: false },
    answer: { value: true },
    violating: [{}, { value: undefined }],
  },
  {
    event: "config.describe",
    reason: "no { label } (a non-empty string)",
    valid: { label: "L" },
    answer: { label: "L" },
    violating: [{}, { label: "" }, { label: 1 }],
  },
  {
    event: "skill.prompt",
    reason: "no { skill }",
    valid: { skill: "commit" },
    answer: { text: "t" },
    violating: [{}],
  },
  {
    event: "attribution.text",
    reason: "no { kind }",
    valid: { kind: "commit" },
    answer: { text: "t" },
    violating: [{}],
  },
  {
    event: "session.start",
    reason: "no { cwd }",
    valid: { cwd: "/p" },
    answer: { cwd: "/p" },
    violating: [{}],
  },
  {
    event: "session.receive",
    reason: TEXT,
    valid: { text: "t" },
    answer: { text: "t" },
    violating: [{}, { text: 1 }],
  },
  {
    event: "session.send",
    reason: "no { to } (a non-empty string)",
    valid: { to: "s" },
    answer: { isDelivered: true },
    violating: [{}, { to: "" }, { to: 1 }],
  },
  {
    event: "session.compact",
    reason: "messages that are not a list",
    valid: { messages: [] },
    answer: { messages: [] },
    violating: [{}, { messages: "x" }],
  },
  {
    event: "turn.start",
    reason: "no { turnId }",
    valid: { turnId: "t" },
    answer: { turnId: "t" },
    violating: [{}],
  },
  {
    event: "turn.complete",
    reason: "no { answer }",
    valid: { answer: "a" },
    answer: { text: "t" },
    violating: [{}],
  },
];

const fire = ($: Api, event: string, input: unknown): Promise<unknown> => {
  const [ns = "", verb = ""] = event.split(".");

  return $[ns][verb](input as Data);
};

const rejection = (reason: string): Error => new Error(`test: next() passed an argument with ${reason}`);

const bads = (row: Row): ReadonlyArray<unknown> => [...row.violating, null, "x"];

const escaped = (s: string): string => s.replaceAll(/[.*+?^${}()|[\]\\]/g, String.raw`\$&`);

for (const row of rows) {
  test(`${row.event} resolves a call with the valid input ${JSON.stringify(row.valid)}`, async ($, on) => {
    on(row.event, () => row.answer);

    expect(await fire($, row.event, row.valid)).toEqual(row.answer);
  });

  for (const bad of bads(row)) {
    test(`${row.event} rejects a call with ${JSON.stringify(bad)} before any hook runs`, async ($, on) => {
      const seen: Array<unknown> = [];

      on(row.event, () => (seen.push(1), row.answer));

      await expect(fire($, row.event, bad)).rejects.toThrow(rejection(row.reason));

      expect(seen).toEqual([]);
    });
  }
}

test("a call without any input is rejected like an empty one", async ($) => {
  await expect($.session.start()).rejects.toThrow(rejection("no { cwd }"));
});

test("an event outside the table is not checked", async ($, on) => {
  on("tool.run", () => ({ result: "x" }));

  expect(await $.tool.run({})).toEqual({ result: "x" });
});

test("a mod's own call with a missing key is refused by the mod side with the engine's message", async ($, on) => {
  on("session.send", () => ({ isDelivered: true }));

  const answer = await $.command.run({
    command: "call",
    args: JSON.stringify({ event: "session.send", input: {} }),
  });

  expect(answer).toEqual({
    text: JSON.stringify({
      rejected:
        "probe: $.session.send takes { to, text }: to a name, an agent id or an address (a non-empty string), { sessionId } or { agentId }; text a non-empty string",
    }),
  });
});

test("a ui.mount without props draws with props {}", async ($, on) => {
  const seen: Array<unknown> = [];

  on("ui.render", { component: "Pane", requestId: "x" }, (h, e) => {
    seen.push(e.props);

    const { Text } = h.ui.resolve(e);

    return Text({ children: ["x"] });
  });

  const ui = await $.ui.mount({
    plugin: "probe",
    component: "Pane",
    requestId: "x",
    surface: "terminal",
    viewport: { columns: 100, rows: 30 },
  });

  expect((await ui.findAll({ type: "Text" })).map((n) => n.text)).toEqual(["x"]);

  expect(seen).toEqual([{}]);
});

const skippedNext = (plugin: string, event: string, reason: string): RegExp =>
  new RegExp(
    `the engine reported:\\n(?: {2}.*\\n)* {2}${escaped(plugin)}'s ${escaped(event)} hook was skipped: ${
      escaped(`${plugin}: next() passed an argument with ${reason}`)
    }`,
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

const forwarding = (event: string, argument: unknown, to?: "core"): TestOptions => ({
  plugins: [{
    name: "badnext",
    tier: "prepend",
    register(on) {
      on(event, (_$, _e, next) => (to ? next.to(argument as Data, to) : next(argument as Data)));
    },
  }],
});

for (const row of rows) {
  for (const bad of bads(row)) {
    vitest(`${row.event} skips a hook passing ${JSON.stringify(bad)} to next and fails the test`, async () => {
      const body = capture(forwarding(row.event, bad), async ($, on) => {
        on(row.event, () => row.answer);

        await fire($, row.event, row.valid).catch(() => undefined);
      });

      await expect(body()).rejects.toThrow(skippedNext("badnext", row.event, row.reason));
    });
  }

  test(`${row.event} lets a hook forward the valid argument ${JSON.stringify(row.valid)} to next`, {
    plugins: [{
      name: "fwd",
      register(on) {
        on(row.event, (_$, _e, next) => next(row.valid));
      },
    }],
  }, async ($, on) => {
    on(row.event, () => row.answer);

    expect(await fire($, row.event, row.valid)).toEqual(row.answer);
  });
}

vitest("a hook passing an invalid argument to next.to is skipped the same way", async () => {
  const body = capture(forwarding("agent.offer", {}, "core"), async ($) => {
    await $.agent.offer({ agent: "Explore" }).catch(() => undefined);
  });

  await expect(body()).rejects.toThrow(skippedNext("badnext", "agent.offer", "no { agent }"));
});

vitest("a next.to tier error is reported instead of the argument skip", async () => {
  const body = capture(
    {
      plugins: [{
        name: "badnext",
        register(on) {
          on("agent.offer", (_$, _e, next) => next.to({}, "core"));
        },
      }],
    },
    async ($) => {
      await $.agent.offer({ agent: "Explore" }).catch(() => undefined);

      throw new Error("done");
    },
  );

  const error = await body().then(() => undefined, (error_: unknown) => error_);

  expect(error).toBeInstanceOf(Error);

  expect((error as Error).message).toMatch(
    /the engine reported:\n {2}in badnext's agent\.offer hook: next\.to: a user hook cannot skip to core/,
  );

  expect((error as Error).message).not.toContain("next() passed an argument");
});

vitest("a skipped hook lets the stub beneath answer, and the violation is still reported", async () => {
  let got: unknown;

  const body = capture(forwarding("agent.offer", {}), async ($, on) => {
    on("agent.offer", () => ({ isOffered: true }));

    got = await $.agent.offer({ agent: "Explore" });
  });

  await expect(body()).rejects.toThrow(skippedNext("badnext", "agent.offer", "no { agent }"));

  expect(got).toEqual({ isOffered: true });
});

test("a hook's next(bad) rejects, so a .catch handler on the returned promise runs", {
  plugins: [{
    name: "promised",
    register(on) {
      on("agent.report", async (_$, _e, next) => {
        let reached = "no-handler";

        await (next({}) as Promise<unknown>).catch(() => {
          reached = "handler";
        });

        return { text: reached };
      });
    },
  }],
}, async ($, on) => {
  on("agent.report", () => ({ text: "beneath" }));

  expect(await $.agent.report({ text: "a" })).toEqual({ text: "handler" });
});
