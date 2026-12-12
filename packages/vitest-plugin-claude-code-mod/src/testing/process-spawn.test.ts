/* oxlint-disable vitest/no-standalone-expect, typescript/no-unsafe-type-assertion, typescript/no-unsafe-return, quality/no-chained-type-assertions, quality/no-known-value-widening -- tests are declared through the kit's own test, which the rule does not recognise as a test block; the stubs answer deliberately malformed values and the inline plugin reads an untyped stream */
import { expect, test as vitest } from "vitest";
import type { Body, TestOptions } from "./api-types.js";
import { createKit } from "./kit.js";

const probe = new URL("./mods/probe.ts", import.meta.url);
const { test } = createKit({ modules: [probe], plugin: "probe" });

const caller: TestOptions = {
  plugins: [{
    name: "caller",
    register(on) {
      on("command.run", async ($) => {
        const out: { chunks: Array<unknown>; result?: unknown; err?: string } = { chunks: [] };

        try {
          const stream = $.process.spawn({ argv: ["echo", "x"] }) as unknown as AsyncIterable<unknown>;

          for await (const chunk of stream) {
            out.chunks.push(chunk);
          }
        } catch (error) {
          out.err = error instanceof Error ? error.message : String(error);
        }

        return { text: JSON.stringify(out) };
      });
    },
  }],
};

const OK = { code: 0, signal: null };

const run = async ($: Parameters<Body>[0]): Promise<{ chunks: Array<unknown>; err?: string }> =>
  JSON.parse(String((await $.command.run({ command: "x", args: "" }) as { text?: string }).text));

test("a { value } answer reaches the mod as the value", caller, async ($, on) => {
  on("process.spawn", async function*() {
    yield { stream: "stdout", text: "hi" };

    return { value: OK };
  });

  expect(await run($)).toEqual({ chunks: [{ stream: "stdout", text: "hi" }] });
});

test("a { deny } answer makes the mod's call throw with the reason", caller, async ($, on) => {
  on("process.spawn", async function*() {
    yield { stream: "stderr", text: "e" };

    return { deny: "no" };
  });

  expect(await run($)).toEqual({ chunks: [{ stream: "stderr", text: "e" }], err: "caller: $.process.spawn: no" });
});

test("a hook that forwards a changed argument to next is not skipped, the engine checks none", {
  plugins: [
    ...caller.plugins ?? [],
    {
      name: "wrap",
      tier: "prepend",
      register(on) {
        on("process.spawn", async function*(_$, e, next) {
          return yield* (next({ ...e, argv: 5 }) as AsyncGenerator<unknown, unknown>);
        });
      },
    },
  ],
}, async ($, on) => {
  on("process.spawn", async function*() {
    yield { stream: "stdout", text: "hi" };

    return { value: OK };
  });

  expect(await run($)).toEqual({ chunks: [{ stream: "stdout", text: "hi" }] });
});

const capture = (build: Body): () => Promise<void> => {
  let body: (() => Promise<void>) | undefined;
  const { test: runner } = createKit({ modules: [probe], plugin: "probe", runner: (_name, _opts, fn) => (body = fn) });

  runner("x", caller, build);

  if (!body) {
    throw new Error("runner not called");
  }

  return body;
};

const escaped = (s: string): string => s.replaceAll(/[.*+?^${}()|[\]\\]/g, String.raw`\$&`);

const skipped = (reason: string): RegExp =>
  new RegExp(
    `the engine reported:\\n(?: {2}.*\\n)* {2}test's process\\.spawn hook was skipped: test: ${escaped(reason)}`,
  );

const answers: ReadonlyArray<readonly [string, unknown, string]> = [
  ["an empty object", {}, "returned neither { value } nor { deny }"],
  ["a bare result", OK, "returned neither { value } nor { deny }"],
  ["null", null, "returned something that is not a result object"],
  ["a string", "x", "returned something that is not a result object"],
];

for (const [label, answer, reason] of answers) {
  vitest(`process.spawn skips a stub answering ${label}`, async () => {
    const body = capture(async ($, on) => {
      on("process.spawn", async function*() {
        yield { stream: "stdout", text: "hi" };

        return answer;
      });

      expect(await run($)).toEqual({ chunks: [], err: "no implementation for process.spawn" });
    });

    await expect(body()).rejects.toThrow(skipped(reason));
  });
}

vitest("process.spawn skips a stub that returns nothing and never called next", async () => {
  const body = capture(async ($, on) => {
    on("process.spawn", async function*() {
      yield { stream: "stdout", text: "hi" };
    });

    await run($);
  });

  await expect(body()).rejects.toThrow(skipped("returned no result (and read no next() stream to its end)"));
});

const chunks: ReadonlyArray<readonly [string, unknown, string]> = [
  ["a string", "x", "yielded a chunk with no { stream, text } (not an object)"],
  ["no stream", { text: "a" }, "yielded a chunk with a stream that is neither \"stdout\" nor \"stderr\""],
  [
    "another stream",
    { stream: "other", text: "a" },
    "yielded a chunk with a stream that is neither \"stdout\" nor \"stderr\"",
  ],
  ["a number text", { stream: "stdout", text: 5 }, "yielded a chunk with a text that is not a non-empty string"],
  ["an empty text", { stream: "stdout", text: "" }, "yielded a chunk with a text that is not a non-empty string"],
];

for (const [label, chunk, reason] of chunks) {
  vitest(`process.spawn skips a stub yielding ${label} and the chunk never reaches the mod`, async () => {
    const body = capture(async ($, on) => {
      on("process.spawn", async function*() {
        yield chunk;

        return { value: OK };
      });

      expect(await run($)).toEqual({ chunks: [], err: "no implementation for process.spawn" });
    });

    await expect(body()).rejects.toThrow(skipped(reason));
  });
}
