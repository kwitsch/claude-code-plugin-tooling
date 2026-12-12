/* oxlint-disable vitest/no-standalone-expect, quality/no-unknown-returns, typescript/no-unsafe-type-assertion -- tests are declared through the kit's own test, which the rule does not recognise as a test block; the cases hand the kit deliberately malformed answers, which the typed API rejects */
import { expect, test as vitest } from "vitest";
import type { Body, TestOptions } from "./api-types.js";
import { createKit } from "./kit.js";
import type { Data } from "./payload.js";

const probe = new URL("./mods/probe.ts", import.meta.url);
const { test } = createKit({ modules: [probe], plugin: "probe" });

const INPUT: Data = { turnId: "t", index: 0, model: "m", messageCount: 1 };
const GOOD: Data = { turnId: "t", index: 0, answer: "a", toolUses: [], stopReason: "end_turn", usage: null };
const ENVELOPE = "the envelope is the engine's; a rewrite keeps turnId, index, messageCount, agentId";
const OTHER_STEP = "a { turnId, index } other than the step it answers for";
const NO_ANSWER = "no { answer, toolUses }";
const NOT_OBJECT = "something that is not a result object";
const NO_RESULT = "no result (and read no next() stream to its end)";

const escaped = (s: string): string => s.replaceAll(/[.*+?^${}()|[\]\\]/g, String.raw`\$&`);

const skipped = (plugin: string, reason: string): RegExp =>
  new RegExp(
    `the engine reported:\\n(?: {2}.*\\n)* {2}${escaped(plugin)}'s turn\\.step hook was skipped: ${escaped(reason)}`,
  );

const capture = (opts: TestOptions, build: Body): () => Promise<void> => {
  let body: (() => Promise<void>) | undefined;
  const { test: run } = createKit({ modules: [probe], plugin: "probe", runner: (_name, _opts, fn) => (body = fn) });

  run("x", opts, async ($, on) => {
    await build($, on);

    throw new Error("end of test");
  });

  if (!body) {
    throw new Error("runner not called");
  }

  return body;
};

const drain = async ($: Parameters<Body>[0]): Promise<unknown> => {
  const seen: Array<unknown> = [];

  for await (const chunk of $.turn.step(INPUT)) {
    seen.push(chunk);
  }

  return seen;
};

const answers: ReadonlyArray<readonly [string, unknown, string]> = [
  ["an empty object", {}, `returned ${OTHER_STEP}`],
  ["null", null, `returned ${NOT_OBJECT}`],
  ["a string", "x", `returned ${NOT_OBJECT}`],
  ["a turnId of another step", { ...GOOD, turnId: "other" }, `returned ${OTHER_STEP}`],
  ["an index of another step", { ...GOOD, index: 1 }, `returned ${OTHER_STEP}`],
  ["no answer", { turnId: "t", index: 0, toolUses: [] }, `returned ${NO_ANSWER}`],
  ["a toolUses that is not a list", { ...GOOD, toolUses: "x" }, `returned ${NO_ANSWER}`],
];

for (const [label, answer, reason] of answers) {
  vitest(`turn.step skips a stub answering ${label}`, async () => {
    const body = capture({}, async ($, on) => {
      on("turn.step", async function*() {
        yield "chunk";

        return answer;
      });

      await drain($);
    });

    await expect(body()).rejects.toThrow(skipped("test", `test: ${reason}`));
  });
}

vitest("turn.step skips a stub that returns nothing and never called next", async () => {
  const body = capture({}, async ($, on) => {
    on("turn.step", async function*() {
      yield "chunk";
    });

    await drain($);
  });

  await expect(body()).rejects.toThrow(skipped("test", `test: returned ${NO_RESULT}`));
});

test("turn.step keeps a valid answer, whatever its stopReason and usage hold", async ($, on) => {
  on("turn.step", async function*() {
    yield "chunk";

    return { ...GOOD, stopReason: "bogus", usage: "x" };
  });

  expect(await drain($)).toEqual(["chunk"]);
});

test("turn.step lets a hook that returns nothing after reading next stand on the answer beneath", {
  plugins: [{
    name: "pass",
    register(on) {
      on("turn.step", async function*(_$, e, next) {
        yield* (next(e) as AsyncGenerator<unknown, unknown>);
      });
    },
  }],
}, async ($, on) => {
  on("turn.step", async function*() {
    yield "chunk";

    return GOOD;
  });

  expect(await drain($)).toEqual(["chunk"]);
});

const forwarding = (change: (e: Data) => Data): TestOptions => ({
  plugins: [{
    name: "badnext",
    tier: "prepend",
    register(on) {
      on("turn.step", async function*(_$, e, next) {
        return yield* (next(change(e)) as AsyncGenerator<unknown, unknown>);
      });
    },
  }],
});

const without = (key: string): (e: Data) => Data => (e) =>
  Object.fromEntries(Object.entries(e).filter(([k]) => k !== key));

const set = (key: string, value: unknown): (e: Data) => Data => (e) => ({ ...e, [key]: value });

const arguments_: ReadonlyArray<readonly [string, (e: Data) => Data, string]> = [
  ["a changed turnId", set("turnId", "other"), `a changed turnId (${ENVELOPE})`],
  ["a changed index", set("index", 5), `a changed index (${ENVELOPE})`],
  ["a changed messageCount", set("messageCount", 9), `a changed messageCount (${ENVELOPE})`],
  ["no messageCount", without("messageCount"), `a changed messageCount (${ENVELOPE})`],
  ["no model", without("model"), "no { model } (a non-empty model name)"],
  ["a model that is not a string", set("model", 5), "no { model } (a non-empty model name)"],
];

for (const [label, change, reason] of arguments_) {
  vitest(`turn.step skips a hook passing ${label} to next`, async () => {
    const body = capture(forwarding(change), async ($, on) => {
      on("turn.step", async function*() {
        yield "chunk";

        return GOOD;
      });

      await drain($);
    });

    await expect(body()).rejects.toThrow(skipped("badnext", `badnext: next() passed an argument with ${reason}`));
  });
}

test("turn.step lets a hook forward the argument it received", forwarding((e) => e), async ($, on) => {
  on("turn.step", async function*() {
    yield "chunk";

    return GOOD;
  });

  expect(await drain($)).toEqual(["chunk"]);
});
