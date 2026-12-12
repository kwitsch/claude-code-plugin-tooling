/* oxlint-disable quality/no-unknown-returns, quality/no-known-value-widening, typescript/no-unsafe-type-assertion -- the kit routes arbitrary, untyped hook payloads (`Data`, `unknown`) between mods and tests, and builds its `$` and `next` objects from Proxies and Object.assign */
import type { Caller, Ctx, EngineConfig, Site } from "./api-types.js";
import { EngineBottom } from "./engine-bottom.js";
import { loadModules } from "./engine-load.js";
import type { Hook, HookFn, RuntimeHookApi } from "./hooks.js";
import { fits, frozen, parseOn, selects } from "./match.js";
import { hookError, Meter, Timeout, withBudget, within } from "./meter.js";
import type { RuntimeNext, TargetTier } from "./next.js";
import type { Data } from "./payload.js";
import { isAssertion, isData, message } from "./payload.js";
import type { Relay } from "./rules.js";
import { inputInvalid, invalid } from "./rules.js";
import { BUDGET, CATCH_BUDGET, EDIT_BUDGET, ENGINE, RANKS, SKIPS, STREAMING } from "./tables.js";

class Skipped extends Error {}

const MAX_TIMER = 2 ** 31 - 1;

export abstract class EngineCore extends EngineBottom {
  cfg: EngineConfig;
  hooks: Array<Hook> = [];
  stubs: Array<Hook> = [];
  bareStubs: Set<string> = new Set();
  started = false;
  loading: Promise<void> | undefined = undefined;
  reported: Array<string> = [];
  fatal: Array<unknown> = [];
  activity = 0;
  seq = 0;

  abstract api(
    hook: Hook,
    path: ReadonlyArray<Hook>,
    events: ReadonlyArray<string>,
    meter: () => Meter,
    site?: Site,
  ): { $: RuntimeHookApi; end: () => boolean };

  constructor(cfg: EngineConfig) {
    super();

    this.cfg = cfg;
  }

  private unmeteredFor: string | undefined;

  stubOn: (event: string, a: HookFn | Data, b?: HookFn) => { catch: (handler: HookFn) => void } = (event, a, b) => {
    const unmetered = this.unmeteredFor === event;

    if (unmetered) {
      this.unmeteredFor = undefined;
    }

    return this.addStub(event, a, b, unmetered);
  };

  registerUnmetered<T>(event: string, register: () => T): T {
    this.unmeteredFor = event;

    try {
      return register();
    } finally {
      this.unmeteredFor = undefined;
    }
  }

  addStub(
    event: string,
    a: HookFn | Data,
    b: HookFn | undefined,
    unmetered: boolean,
  ): { catch: (handler: HookFn) => void } {
    if (this.started) {
      throw new Error(`on("${event}") after the test first called $`);
    }

    const { fn, matcher } = parseOn(event, a, b);
    if (matcher === undefined) {
      if (this.bareStubs.has(event)) {
        throw new Error(`test: hooks module did not load: on("${event}") registered twice`);
      }

      this.bareStubs.add(event);
    }

    const hook: Hook = { plugin: "test", tier: "core", idx: Infinity, event, matcher, fn, unmetered };

    this.stubs.push(hook);

    return { catch: (handler: HookFn) => void (hook.catcher = handler) };
  }

  load(): Promise<void> {
    this.started = true;

    this.loading ??= loadModules(this.cfg, this.hooks);

    return this.loading;
  }

  report(hook: Hook, err: unknown): void {
    if (Timeout.is(err)) {
      this.reported.push(`${hook.plugin}'s ${hook.event} hook was skipped: ${hook.plugin}: ${err.message}`);

      return;
    }

    if (isData(err) && err.constructor === Skipped) {
      this.reported.push(`${hook.plugin}'s ${hook.event} hook was skipped: ${message(err)}`);
      this.fatal.push(err);

      return;
    }

    const where = hook.plugin === "test" ? `the test's ${hook.event} hook` : `${hook.plugin}'s ${hook.event} hook`;

    this.reported.push(`in ${where}: ${message(err)}`);

    if (isAssertion(err)) {
      this.fatal.push(err);
    }
  }

  caught(hook: Hook, err: unknown): void {
    if (Timeout.is(err)) {
      this.failedClosed(hook, err.message);

      return;
    }

    if (isData(err) && err.constructor === Skipped) {
      this.failedClosed(hook, message(err).replace(`${hook.plugin}: `, ""));

      this.fatal.push(err);
    }
  }

  failedClosed(hook: Hook, detail: string): void {
    this.reported.push(
      `hook failed closed: ${hook.plugin}: errorKind=HooksError errorChars=${detail.length} (${hook.event}; its .catch answered)`,
      `${hook.plugin}'s ${hook.event} hook: ${hook.plugin}: ${detail}`,
    );
  }

  chain(event: string, e: Data, caller?: Caller): Array<Hook> {
    const plugins = this.hooks.filter((h) => {
      if (!selects(h.event, event) || !fits(h.matcher, e)) {
        return false;
      }

      if (!caller) {
        return true;
      }

      if (h.idx > caller.idx) {
        return false;
      }

      return h.plugin !== caller.plugin
        || (caller.hook !== undefined && caller.active() && (caller.hook !== h || event === "command.run"));
    });

    return [...plugins, ...this.stubs.filter((h) => selects(h.event, event) && fits(h.matcher, e))];
  }

  dispatch(event: string, input: Data, ctx: Ctx): Promise<unknown> | AsyncGenerator<unknown, unknown> {
    if (ctx.origin.plugin === ENGINE.plugin) {
      const reason = inputInvalid(event, input);

      if (reason !== undefined) {
        return Promise.reject(new Error(`test: next() passed an argument with ${reason}`));
      }
    }

    const hooks = this.chain(event, input, ctx.caller);
    const caller = ctx.caller;

    const reentered = caller?.active()
      && (event === "command.run"
        ? caller.events.includes("command.run")
        : hooks.some((h) => caller.path.includes(h)));

    if (reentered) {
      return Promise.reject(
        new Error(
          event === "command.run"
            ? `${caller?.plugin}: command.run: called from a command.run hook, it would wait on the turn this hook is holding; answer { text } instead, or run it from a later event (turn.complete) (host check)`
            : `${event}: re-entry`,
        ),
      );
    }

    const signal = ctx.signal ?? new AbortController().signal;
    const bottom = ctx.bottom ?? ((e: Data) => this.bottom(event, e, ctx.caller?.site));
    const path = caller?.path ?? [];
    const events = caller?.events ?? [];
    const failed = new Set<string>();
    let by: string | undefined;

    const skip = (i: number, tier: TargetTier) => {
      const from = hooks[i].tier;

      if (!SKIPS[from]?.includes(tier)) {
        throw new Error(`next.to: a ${from} hook cannot skip to ${tier}`);
      }

      const j = hooks.findIndex((h, k) =>
        k > i && RANKS.indexOf(h.tier) >= RANKS.indexOf(tier) && !(tier === "core" && h.plugin === "test")
      );

      return j < 0 ? hooks.length : j;
    };

    const stream = async function*(
      this: EngineCore,
      i: number,
      e: Data,
      _sig?: AbortSignal,
    ): AsyncGenerator<unknown, unknown> {
      this.activity++;

      if (i === hooks.length) {
        return await bottom(e);
      }

      const h = hooks[i];
      const called = { value: false };
      const shown = new Meter(BUDGET);

      const nextOf = (extra: Pick<RuntimeNext, "error" | "called"> = {}, meter = shown) =>
        withBudget(
          Object.assign((e2: Data) => (called.value = true, step(i + 1, e2)), {
            origin: ctx.origin,
            event,
            signal,
            to: (e2: Data, tier: TargetTier) => {
              const j = skip(i, tier);

              called.value = true;

              return step(j, e2);
            },
          }, extra),
          meter,
        ) as RuntimeNext;

      const { $, end } = this.api(h, [...path, h], [...events, event], () => shown, ctx.site ?? ctx.caller?.site);

      try {
        return yield* h.fn($, frozen(e), nextOf()) as AsyncGenerator<unknown, unknown>;
      } catch (error) {
        if (h.catcher) {
          try {
            const r = yield* h.catcher(
              $,
              frozen(e),
              nextOf({ error: hookError(error, CATCH_BUDGET), called: called.value }, new Meter(CATCH_BUDGET)),
            ) as AsyncGenerator<unknown, unknown>;

            if (isAssertion(error)) {
              this.fatal.push(error);
            }

            return r;
          } catch (error_) {
            if (isAssertion(error_)) {
              this.report(h, error_);
            }
          }
        }

        this.report(h, error);

        if (called.value) {
          throw error;
        }

        return yield* stream.call(this, i + 1, e);
      } finally {
        end();
      }
    };

    const step: (i: number, e: Data, sig?: AbortSignal) => Promise<unknown> | AsyncGenerator<unknown, unknown> =
      STREAMING.has(event)
        ? stream.bind(this)
        : async (i: number, e: Data, sig = signal) => {
          this.activity++;

          if (i === hooks.length) {
            by = undefined;

            return bottom(e);
          }

          const h = hooks[i];

          if (event === "ui.render" && failed.has(h.plugin)) {
            return await step(i + 1, e, sig);
          }

          const called = { value: false };

          const checked = (e2: unknown) => {
            if (ctx.origin.plugin !== ENGINE.plugin) {
              return;
            }

            const reason = inputInvalid(event, e2);

            if (reason !== undefined) {
              throw new Skipped(`${h.plugin}: next() passed an argument with ${reason}`);
            }
          };

          const relay = (): Relay => ({ called: called.value, own: ctx.origin.plugin !== ENGINE.plugin });
          let pending: unknown;
          let pendingBy: string | undefined;
          let settled = false;
          const own = new AbortController();

          const phase = (m: Meter) => {
            const mine = new AbortController();
            const signal = AbortSignal.any([sig, mine.signal]);

            return { m, mine, signal, below: AbortSignal.any([signal, own.signal]), out: false };
          };

          const meter = { now: new Meter(h.unmetered ? MAX_TIMER : event === "prompt.edit" ? EDIT_BUDGET : BUDGET) };

          const track = (m: Meter, p: unknown) => {
            const held = m.held(Promise.resolve(p));

            pending = held;

            void held.then(() => (settled = true, pendingBy = by), () => (settled = true));

            return held;
          };

          const refusal = (e2: unknown): Promise<never> | undefined => {
            try {
              checked(e2);
            } catch (error) {
              return Promise.reject(error);
            }

            return undefined;
          };

          const nextOf = (ph: ReturnType<typeof phase>, extra: Pick<RuntimeNext, "error" | "called"> = {}) => {
            const live = () => {
              if (ph.out) {
                throw new Error("next called after the hook timed out");
              }
            };

            return withBudget(
              Object.assign(
                (e2: Data) => {
                  live();

                  const refused = refusal(e2);

                  if (refused) {
                    return refused;
                  }

                  called.value = true;

                  return track(ph.m, step(i + 1, e2, ph.below));
                },
                {
                  origin: ctx.origin,
                  event,
                  signal: ph.signal,
                  to: (e2: Data, tier: TargetTier) => {
                    live();

                    const j = skip(i, tier);

                    const refused = refusal(e2);

                    if (refused) {
                      return refused;
                    }

                    called.value = true;

                    return track(ph.m, step(j, e2, ph.below));
                  },
                },
                extra,
              ),
              ph.m,
            ) as RuntimeNext;
          };

          const attempt = async (ph: ReturnType<typeof phase>, fn: () => unknown) => {
            const r = await within(ph.m, () => (ph.out = true, ph.mine.abort()), fn);

            if (pending && !settled) {
              own.abort();
            }

            return r;
          };

          const { $, end } = this.api(
            h,
            [...path, h],
            [...events, event],
            () => meter.now,
            ctx.site ?? ctx.caller?.site,
          );

          try {
            const ph = phase(meter.now);

            const r = await attempt(ph, () => h.fn($, frozen(e), nextOf(ph)));

            const reason = invalid(event, r, relay());

            if (reason !== undefined) {
              throw new Skipped(`${h.plugin}: returned ${reason}`);
            }

            by = h.plugin;

            return r;
          } catch (error) {
            const catcher = h.catcher;

            if (catcher) {
              meter.now = new Meter(CATCH_BUDGET);

              const ph = phase(meter.now);

              try {
                const r = await attempt(
                  ph,
                  () =>
                    catcher($, frozen(e), nextOf(ph, { error: hookError(error, CATCH_BUDGET), called: called.value })),
                );

                if (invalid(event, r, relay()) === undefined) {
                  this.caught(h, error);

                  if (isAssertion(error)) {
                    this.fatal.push(error);
                  }

                  by = h.plugin;

                  return r;
                }
              } catch (error_) {
                if (isAssertion(error_)) {
                  this.report(h, error_);
                }
              }
            }

            if (event === "ui.render") {
              if (isData(error) && error.constructor === Skipped) {
                this.report(h, error);
              } else if (h.plugin !== "test") {
                this.report(h, new Skipped(`${h.plugin}: ${String(error)}`));

                if (isAssertion(error)) {
                  this.fatal[this.fatal.length - 1] = error;
                }
              } else if (isAssertion(error)) {
                this.report(h, error);
              }

              failed.add(h.plugin);
            } else {
              this.report(h, error);
            }

            if (pending) {
              if (event !== "ui.render") {
                return pending;
              }

              const r = await (pending as Promise<unknown>);

              return pendingBy === h.plugin || pendingBy === undefined ? bottom(e) : r;
            }

            return await step(i + 1, e, sig);
          } finally {
            end();

            this.activity++;
          }
        };

    return step(0, input);
  }
}
