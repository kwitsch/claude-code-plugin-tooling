/* oxlint-disable vitest/no-standalone-expect -- tests are declared through the kit's own test, which the rule does not recognise as a test block */
import { expect, test as vitest } from "vitest";
import type { Body, TestOptions } from "./api-types.js";
import { createKit } from "./kit.js";

const probe = new URL("./mods/probe.ts", import.meta.url);
const { test } = createKit({ modules: [probe], plugin: "probe" });

const PROVIDER = { kind: "builtin" };
const DESCRIBE = { tool: "Bash", description: "d", provider: PROVIDER };

const badResult: TestOptions = {
  plugins: [{
    name: "badresult",
    register(on) {
      on("tool.check", () => ({}));
    },
  }],
};

const badArgument: TestOptions = {
  plugins: [{
    name: "badargument",
    register(on) {
      on("tool.describe", (_$, e, next) => next({ ...e, description: undefined }));
    },
  }],
};

const caughtAnswer: TestOptions = {
  plugins: [{
    name: "caughtanswer",
    register(on) {
      on("tool.check", () => ({})).catch(() => ({ decision: "deny" }));
    },
  }],
};

test("a plugin hook skipped for a bad result does not fail a test that passes otherwise", badResult, async ($, on) => {
  on("tool.check", () => ({ decision: "allow" }));

  expect(await $.tool.check({ tool: "Bash", input: {} })).toEqual({ decision: "allow" });
});

test(
  "a plugin hook skipped for a bad next() argument does not fail a test that passes otherwise",
  badArgument,
  async ($, on) => {
    on("tool.describe", () => ({ description: "x" }));

    expect(await $.tool.describe(DESCRIBE)).toEqual({ description: "x" });
  },
);

test(
  "a plugin hook whose .catch answers after a violation does not fail a test that passes otherwise",
  caughtAnswer,
  async ($, on) => {
    on("tool.check", () => ({ decision: "allow" }));

    expect(await $.tool.check({ tool: "Bash", input: {} })).toEqual({ decision: "deny" });
  },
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

vitest("the skip of a plugin hook is listed in the report of a test that fails for another reason", async () => {
  const body = capture(badResult, async ($, on) => {
    on("tool.check", () => ({ decision: "allow" }));

    await $.tool.check({ tool: "Bash", input: {} });

    expect(1).toBe(2);
  });

  await expect(body()).rejects.toThrow(
    /the engine reported:\n(?: {2}.*\n)* {2}badresult's tool\.check hook was skipped: badresult: returned no \{ decision \}/,
  );
});

vitest("a hook the test registers itself that violates a rule still fails the test", async () => {
  const body = capture({}, async ($, on) => {
    on("tool.check", () => ({}));

    await $.tool.check({ tool: "Bash", input: {} }).catch(() => undefined);
  });

  await expect(body()).rejects.toThrow(/test's tool\.check hook was skipped: test: returned no \{ decision \}/);
});
