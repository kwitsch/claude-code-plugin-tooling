import { AsyncLocalStorage } from "node:async_hooks";
import { test as vitestTest } from "vitest";
import type { Body, EngineConfig, Mock, TestFn, TestOptions } from "./api-types.js";
import { Engine } from "./engine/engine.js";
import type { RuntimeOn } from "./hooks.js";
import { userConfigProblem } from "./user-config.js";

const engines = new WeakMap<RuntimeOn, Engine>();

const running = new AsyncLocalStorage<Engine>();

const engineOf = (on: RuntimeOn) => {
  const e = engines.get(on) ?? (typeof on === "function" ? running.getStore() : undefined);

  if (!e) {
    throw new Error("mock: pass the test's own on, or a function that wraps it, from inside a test");
  }

  return e;
};

/** What `createKit` returns. */
export interface Kit {
  /** The kit's `test`. */
  readonly test: TestFn;
}

/** The kit's mocks: each answers part of the mods API through stubs on the test's own `on`. */
export const mock: Mock = {
  clock(on, options = {}) {
    const engine = engineOf(on);
    let now = options.now ?? 0;
    const waits: Array<{ due: number; seq: number; resolve: () => void }> = [];

    const wait = (ms: number, signal?: AbortSignal) =>
      new Promise<void>((resolve) => {
        const w = { due: now + ms, seq: engine.seq++, resolve };

        waits.push(w);

        signal?.addEventListener("abort", () => {
          const i = waits.indexOf(w);

          if (i >= 0) {
            waits.splice(i, 1);
          }
        }, { once: true });
      });

    on("clock.now", () => ({ value: now }));

    for (const ev of ["clock.sleep", "clock.after", "clock.every"]) {
      engine.registerUnmetered(
        ev,
        () => on(ev, async (_$, e, next) => (await wait(Number(e.ms), next.signal), { value: undefined })),
      );
    }

    const advance = async (ms: number) => {
      const end = now + ms;

      await engine.settle();

      for (;;) {
        const due = waits.filter((w) => w.due <= end).sort((a, b) => a.due - b.due || a.seq - b.seq)[0];

        if (!due) {
          break;
        }

        waits.splice(waits.indexOf(due), 1);

        now = due.due;

        due.resolve();

        engine.activity++;

        await engine.settle();
      }

      now = end;

      await engine.settle();
    };

    return {
      now: () => now,
      advance,
      set: (ms: number) => {
        if (typeof ms !== "number" || !(ms >= now)) {
          throw new TypeError(
            `set(ms): a time in milliseconds at or past now (${now}); the clock does not run backwards`,
          );
        }

        return advance(ms - now);
      },
      settle: () => advance(0),
      sleep: (ms: number) => wait(ms),
    };
  },
  store(on, entries = {}) {
    const m = new Map<string, unknown>(Object.entries(entries));

    on("store.get", (_$, e) => ({ value: m.get(String(e.key)) }));

    on("store.set", (_$, e) => (m.set(String(e.key), e.value), { value: undefined }));

    on("store.delete", (_$, e) => (m.delete(String(e.key)), { value: undefined }));

    on("store.keys", () => ({ value: [...m.keys()] }));
  },
  env(on, variables) {
    const copy = { ...variables };

    on("env.get", (_$, e) => ({
      value: Object.hasOwn(copy, String(e.name)) ? copy[String(e.name)] : undefined,
    }));
  },
  session(on) {
    const rows: Array<unknown> = [];

    on("session.append", (_$, e, next) => {
      if (next.origin.plugin !== "engine") {
        rows.push(e);
      }

      return next(e);
    });

    return { appended: () => [...rows] };
  },
};

/**
 * Creates the kit for one mod.
 *
 * @param cfg - The mod's modules and the plugin every test loads; a test's own `options` are merged over `cfg.options`.
 * @returns The kit's `test`.
 */
export const createKit: (cfg: EngineConfig) => Kit = (cfg) => {
  const run = cfg.runner ?? ((n: string, o: { timeout: number }, f: () => Promise<void>) => {
    // oxlint-disable-next-line vitest/expect-expect, vitest/valid-title -- forwards the caller's own title and body to vitest
    vitestTest(n, o, f);
  });

  function test(name: string, body: Body): void;
  function test(name: string, opts: TestOptions, body: Body): void;
  function test(name: string, a: TestOptions | Body, b?: Body) {
    const opts = typeof a === "function" ? {} : a;
    const body = typeof a === "function" ? a : b;

    run(name, { timeout: opts.timeoutMs ?? 5000 }, async () => {
      const options = { ...cfg.options, ...opts.options };
      const problem = cfg.userConfig === undefined ? undefined : userConfigProblem(cfg.userConfig, options);

      if (problem !== undefined) {
        throw new Error(
          `${cfg.plugin}: hooks module did not load: options do not fit plugin.json userConfig: ${problem}`,
        );
      }

      const engine = new Engine({ ...cfg, options, plugins: opts.plugins });

      engines.set(engine.stubOn, engine);

      try {
        if (!body) {
          throw new TypeError("body is not a function");
        }

        await running.run(engine, async () => body(engine.engine(), engine.stubOn));

        if (engine.fatal.length) {
          throw engine.fatal[0];
        }
      } catch (error) {
        if (engine.reported.length && error instanceof Error) {
          error.message = `${error.message}\n\nthe engine reported:\n${
            engine.reported.map((l) => `  ${l}`).join("\n")
          }`;
        }

        throw error;
      }
    });
  }

  return { test };
};
