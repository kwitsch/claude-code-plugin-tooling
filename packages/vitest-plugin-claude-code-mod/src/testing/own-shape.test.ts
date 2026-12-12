/* oxlint-disable vitest/no-standalone-expect, quality/no-unknown-returns -- tests are declared through the kit's own test, which the rule does not recognise as a test block; the answers are deliberately malformed, which the typed on rejects */
import { expect, test as vitest } from "vitest";
import type { Body, Plugin, TestOptions } from "./api-types.js";
import { createKit } from "./kit.js";

type Api = Parameters<Body>[0];

interface Row {
  family: string;
  event: string;
  input: unknown;
  valid: ReadonlyArray<unknown>;
  violating: ReadonlyArray<unknown>;
  late?: boolean;
}

const probe = new URL("./mods/probe.ts", import.meta.url);
const { test } = createKit({ modules: [probe], plugin: "probe" });

const provider = { plugin: "engine", tier: "core" };

const decisions: ReadonlyArray<unknown> = [{ decision: "allow" }, { decision: "ask" }, { decision: "deny" }];
const offered: ReadonlyArray<unknown> = [{ isOffered: true }, { isOffered: false }];
const shown: ReadonlyArray<unknown> = [{ isShown: true }, { isShown: false }];

const rows: ReadonlyArray<Row> = [
  {
    family: "tool",
    event: "tool.check",
    input: { tool: "Bash", input: {} },
    valid: decisions,
    violating: [{ value: 5 }],
  },
  {
    family: "tool",
    event: "tool.judge",
    input: { tool: "Bash", input: {} },
    valid: decisions,
    violating: [{ value: 5 }],
  },
  {
    family: "tool",
    event: "tool.run",
    input: { tool: "Bash", command: "ls" },
    valid: [{ result: "x" }, { deny: "no" }],
    violating: [{ value: "x" }],
  },
  {
    family: "tool",
    event: "tool.describe",
    input: { tool: "Bash", description: "d", provider },
    valid: [{ description: "d" }],
    violating: [{ value: 5 }],
  },
  {
    family: "tool",
    event: "tool.offer",
    input: { tool: "Bash", provider, for: "list" },
    valid: offered,
    violating: [{ value: 5 }],
  },
  {
    family: "agent",
    event: "agent.offer",
    input: { agent: "Explore", description: "d", source: "built-in", provider },
    valid: offered,
    violating: [{ value: 5 }],
  },
  {
    family: "agent",
    event: "agent.report",
    input: { agentId: "a", subagentType: "Explore", provider, status: "completed", text: "t" },
    valid: [{ text: "x" }, { consumed: "seen" }],
    violating: [{ value: "x" }],
  },
  {
    family: "agent",
    event: "agent.spawn",
    input: { tool_use_id: "t", prompt: "p", description: "d", subagentType: "Explore", provider, parentModel: "m" },
    valid: [{ model: "m" }, { model: "m", value: "v" }, { deny: "no" }],
    violating: [{ value: "x" }, { result: { agentId: "a" } }],
  },
  {
    family: "prompt",
    event: "prompt.suggest",
    input: { text: "x" },
    valid: shown,
    violating: [{ value: 5 }],
  },
  {
    family: "prompt",
    event: "prompt.compose",
    input: { promptModel: "m" },
    valid: [{ sections: [] }, { sections: [{ id: "a:b", text: "t", scope: "session" }] }],
    violating: [{ value: 5 }],
  },
  {
    family: "prompt",
    event: "prompt.submit",
    input: { text: "x" },
    valid: [{ text: "t" }, { drop: true }],
    violating: [{ value: 5 }, {}],
  },
  {
    family: "session",
    event: "session.send",
    input: { to: "s", text: "t" },
    valid: [{ isDelivered: true }, { isDelivered: false, reason: "no" }],
    violating: [{ value: 5 }],
  },
  {
    family: "session",
    late: true,
    event: "session.compact",
    input: { messages: [] },
    valid: [{ messages: [] }, { skip: "off" }],
    violating: [{ value: 5 }],
  },
  {
    family: "session",
    late: true,
    event: "session.load",
    input: { id: "s" },
    valid: [{ skip: "on hold" }],
    violating: [{ value: 5 }],
  },
  {
    family: "config",
    event: "config.set",
    input: { key: "verbose", value: true },
    valid: [{ value: true }, { value: "dark" }, { value: 5 }, { value: ["a", "b"] }, { value: [] }, { deny: "no" }],
    violating: [{ value: {} }, {}],
  },
  {
    family: "vcs",
    event: "vcs.detect",
    input: { path: "/repo" },
    valid: [
      null,
      {
        vcs: "git",
        root: "/repo",
        mainRoot: null,
        revision: "a1",
        branch: "main",
        defaultBranch: "main",
        remote: null,
      },
      { vcs: "hg" },
    ],
    violating: [{ value: 5 }],
  },
  {
    family: "vcs",
    event: "vcs.diff",
    input: { path: "/repo", vcs: "git", base: "head" },
    valid: [
      { base: "head", files: [] },
      {
        base: "main",
        files: [{ path: "a.ts", renamedFrom: null, added: 1, removed: 0, isBinary: false, isUntracked: false }],
      },
      { unknown: "no git" },
      { unknown: null },
    ],
    violating: [{ value: 5 }],
  },
  {
    family: "vcs",
    event: "vcs.isolate",
    input: { name: "w", from: "/repo", for: "session", base: "head" },
    valid: [{ path: "/w", vcs: "git" }, { path: "/w", vcs: "git", branch: "b", revision: "r" }, { deny: "no" }],
    violating: [{ value: 5 }],
  },
  {
    family: "vcs",
    event: "vcs.list",
    input: { path: "/repo" },
    valid: [[], [{ path: "/w", vcs: "git" }], [{ path: "/w", vcs: "git", branch: "b" }]],
    violating: [{ value: 5 }],
  },
  {
    family: "vcs",
    event: "vcs.release",
    input: { path: "/w", name: "w", vcs: "git", isDiscard: false, reason: "done" },
    valid: [{ isReleased: true }, { isReleased: true, note: "shelved" }, { kept: "dirty" }],
    violating: [{ value: 5 }],
  },
  {
    family: "vcs",
    event: "vcs.status",
    input: { path: "/repo" },
    valid: [
      { changes: [], unpublished: 0 },
      { changes: [{ path: "a", state: "modified" }], unpublished: 1 },
      { unknown: "why" },
    ],
    violating: [{ value: 5 }],
  },
];

const text = async (p: Promise<unknown>): Promise<string> => {
  const answer = await p;

  if (typeof answer !== "object" || answer === null || !("text" in answer) || typeof answer.text !== "string") {
    throw new TypeError("the answer has no text");
  }

  return answer.text;
};

const late = (row: Row): Plugin => ({
  name: "late",
  register(on) {
    on("turn.complete", async ($) => {
      const [ns = "", name = ""] = row.event.split(".");

      try {
        return { text: JSON.stringify({ ok: await $[ns][name](row.input) }) };
      } catch (error) {
        return { text: JSON.stringify({ rejected: error instanceof Error ? error.message : String(error) }) };
      }
    });
  },
});

const options = (row: Row): TestOptions => (row.late ? { plugins: [late(row)] } : {});

const modCall = async ($: Api, row: Row): Promise<unknown> =>
  JSON.parse(
    await text(
      row.late
        ? $.turn.complete({ answer: "a" })
        : $.command.run({ command: "call", args: JSON.stringify({ event: row.event, input: row.input }) }),
    ),
  );

const escaped = (s: string): string => s.replaceAll(/[.*+?^${}()|[\]\\]/g, String.raw`\$&`);

const skipped = (event: string): RegExp =>
  new RegExp(`the engine reported:\\n(?: {2}.*\\n)* {2}test's ${escaped(event)} hook was skipped: test: returned`);

const capture = (opts: TestOptions, build: Body): () => Promise<void> => {
  let body: (() => Promise<void>) | undefined;
  const { test: run } = createKit({ modules: [probe], plugin: "probe", runner: (_name, _opts, fn) => (body = fn) });

  run("x", opts, build);

  if (!body) {
    throw new Error("runner not called");
  }

  return body;
};

for (const row of rows) {
  for (const answer of row.valid) {
    test(
      `${row.family}: a mod's $.${row.event} gets the stub's ${JSON.stringify(answer)} unchanged`,
      options(row),
      async ($, on) => {
        on(row.event, () => answer);

        expect(await modCall($, row)).toEqual({ ok: answer });
      },
    );
  }

  for (const answer of row.violating) {
    vitest(`${row.family}: a mod's $.${row.event} skips a stub answering ${JSON.stringify(answer)}`, async () => {
      let seen: unknown;

      const body = capture(options(row), async ($, on) => {
        on(row.event, () => answer);

        seen = await modCall($, row);
      });

      await expect(body()).rejects.toThrow(skipped(row.event));

      expect(seen).toEqual({ rejected: expect.stringContaining(`no implementation for ${row.event}`) });
    });
  }
}

const spawn = rows.find((row) => row.event === "agent.spawn");

if (!spawn) {
  throw new Error("the agent.spawn row is missing");
}

test(
  "agent: a mod's $.agent.spawn maps a stub answering { model, result: { agentId } } to { model, agentId }",
  async ($, on) => {
    on("agent.spawn", () => ({ model: "m", result: { agentId: "a" } }));

    expect(await modCall($, spawn)).toEqual({ ok: { model: "m", agentId: "a" } });
  },
);

test(
  "agent: a mod's $.agent.spawn hands a stub's { deny, result } answer on unchanged, the deny is not lost",
  async ($, on) => {
    on("agent.spawn", () => ({ deny: "no", result: { agentId: "a" } }));

    expect(await modCall($, spawn)).toEqual({ ok: { deny: "no", result: { agentId: "a" } } });
  },
);

test(
  "input: a hook forwarding a mod's own $.prompt.suggest with next(e) is not skipped for its input",
  async ($, on) => {
    on("prompt.suggest", (_$, e, next) => next(e));

    const suggest = rows.find((row) => row.event === "prompt.suggest");

    if (!suggest) {
      throw new Error("the prompt.suggest row is missing");
    }

    const answer = await modCall($, suggest);

    expect(JSON.stringify(answer)).not.toContain("next() passed an argument");
  },
);
