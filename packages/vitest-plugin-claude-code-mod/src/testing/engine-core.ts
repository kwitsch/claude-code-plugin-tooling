/* oxlint-disable quality/no-unknown-returns, quality/no-known-value-widening, typescript/no-unsafe-type-assertion -- the kit routes arbitrary, untyped hook payloads (`Data`, `unknown`) between mods and tests, and builds its `$` and `next` objects from Proxies and Object.assign */
import { vi } from "vitest";
import type { Caller, Ctx, EngineConfig, Plugin, Site } from "./api-types.js";
import { EngineBottom } from "./engine-bottom.js";
import type { Hook, HookFn, RuntimeHookApi } from "./hooks.js";
import { fits, frozen, parseOn, selects } from "./match.js";
import { hookError, Meter, Timeout, withBudget, within } from "./meter.js";
import type { RuntimeNext, TargetTier, Tier } from "./next.js";
import type { Data } from "./payload.js";
import { isAssertion, isCallable, isData, message } from "./payload.js";
import { BUDGET, CATCH_BUDGET, EDIT_BUDGET, ENGINE, RANKS, SKIPS, STREAMING, TIERS } from "./tables.js";
import { isElement } from "./ui-tree.js";

class Skipped extends Error {}

const answered = (r: unknown): boolean => isData(r) && ("result" in r || r.deny !== undefined);

const NEITHER = "neither { result } nor { deny }";
const UNREADABLE = "a result the site cannot read";
const NOT_OBJECT = "something that is not a result object";
const TIP =
  "a tip that is not { text, id, label? } (a text that is not blank, of at most 500 characters, an id of 1 to 64 letters, digits, \".\", \"_\" or \"-\")";
const DECISIONS: ReadonlySet<unknown> = new Set(["allow", "ask", "deny"]);

const decided = (r: unknown): string | undefined =>
  !isData(r) ? UNREADABLE : DECISIONS.has(r.decision) ? undefined : "no { decision } (one of allow, ask, deny)";

const needsAnswer = (r: unknown): string | undefined => answered(r) ? undefined : NEITHER;

const objectOnly = (r: unknown): string | undefined => isData(r) ? undefined : NOT_OBJECT;

const boolField = (name: string, hint = "a boolean"): (r: unknown) => string | undefined => (r) =>
  !isData(r) ? NOT_OBJECT : typeof r[name] === "boolean" ? undefined : `no { ${name} } (${hint})`;

const nullUnreadable = (other = NOT_OBJECT): (r: unknown) => string => (r) => r === null ? UNREADABLE : other;

const shape =
  (
    ok: (r: Data) => boolean,
    reason: string,
    absent: (r: unknown) => string = () => NOT_OBJECT,
  ): (r: unknown) => string | undefined =>
  (r) => isData(r) ? (ok(r) ? undefined : reason) : absent(r);

const listOf = (value: unknown, keys: ReadonlyArray<string>): value is Array<Data> =>
  Array.isArray(value) && value.every((x) => isData(x) && keys.every((k) => typeof x[k] === "string"));

const NO_SUGGESTIONS = "no { suggestions } (a list)";
const NO_BLOCKS = "no { blocks } (a list of { name, text })";
const NO_SECTIONS = "no { sections } (a list of { id, text, scope })";

const nullableText = (what: string): (r: unknown) => string | undefined =>
  shape(
    (r) => r.text === null || typeof r.text === "string",
    `no { text } (a string, or null to leave the ${what} out)`,
  );

const isConfigValue = (v: unknown): boolean =>
  typeof v === "boolean" || typeof v === "string" || typeof v === "number"
  || (Array.isArray(v) && v.every((x) => typeof x === "string"));

const describes = (r: unknown): string | undefined =>
  isData(r) && typeof r.description === "string" ? undefined : "no { description } (a string)";

const valueOrDeny = shape((r) => "value" in r || r.deny !== undefined, "neither { value } nor { deny }");

const textOf = shape((r) => typeof r.text === "string", "no { text } (a string)");

const reported = shape((r) => "text" in r || r.consumed !== undefined, "neither { text } nor { consumed }");

const VCS_SLUG = /^[a-z][a-z0-9._-]{0,31}$/;
const TIP_ID = /^[A-Za-z0-9._-]{1,64}$/;
const CHANGE_STATES: ReadonlySet<unknown> = new Set(["modified", "added", "deleted", "untracked", "conflict"]);

const NO_VCS = "no { vcs } (a short lowercase slug)";
const NO_COPIES = "something that is not a list of { path, vcs }";
const NO_CHANGES = "changes that are not a list of { path, state } (modified, added, deleted, untracked, conflict)";
const NO_DIFF = "no { base, files } (a label, and each file once, as VcsDiffFile)";
const NO_COPY = "neither { path, vcs } nor { deny }";
const NO_RELEASE = "neither { isReleased: true } nor { kept }";
const NO_NEXT = "an answer without next (the row is kept; next(e) keeps it)";
const DENIED_ROW = "a deny of a row the engine appends (only a plugin's own append is refused)";
const NO_LOAD = "neither { skip } nor the { id } next() answered";

const isChange = (x: unknown): boolean => isData(x) && typeof x.path === "string" && CHANGE_STATES.has(x.state);

const isDiffFiles = (v: unknown): boolean => listOf(v, ["path"]) && new Set(v.map((f) => f.path)).size === v.length;

const detected = shape((r) => typeof r.vcs === "string" && VCS_SLUG.test(r.vcs), NO_VCS);

const isString = (v: unknown): boolean => typeof v === "string";

const isTip = (r: Data): boolean =>
  typeof r.text === "string" && r.text.trim() !== "" && r.text.length <= 500 && typeof r.id === "string"
  && TIP_ID.test(r.id);

const field = (name: string, ok: (v: unknown) => boolean): (r: unknown) => string | undefined =>
  shape((r) => ok(r[name]), `no { ${name} }`);

interface Relay {
  called: boolean;
  own: boolean;
}

type Rule = (r: unknown, relay: Relay) => string | undefined;

const RESULT_RULES: Record<string, Rule | undefined> = {
  "tool.call": needsAnswer,
  "tool.run": needsAnswer,
  "tool.check": decided,
  "tool.judge": decided,
  "tool.describe": describes,
  "tool.offer": boolField("isOffered"),
  "agent.offer": boolField("isOffered"),
  "agent.spawn": (r) =>
    !isData(r) ? NOT_OBJECT : "model" in r || r.deny !== undefined ? undefined : "neither { model } nor { deny }",
  "agent.report": reported,
  "ui.render": (r) => isElement(r) ? undefined : "something that is not a tree element",
  "ui.tip": (r) =>
    !isData(r)
      ? NOT_OBJECT
      : r.text !== undefined
      ? (isTip(r) ? undefined : TIP)
      : r.id === null || typeof r.id === "string"
      ? undefined
      : UNREADABLE,
  "ui.offer": boolField("isShown"),
  "ui.scroll": objectOnly,
  "ui.focus": objectOnly,
  "prompt.fill": boolField("isFilled", "true or false"),
  "prompt.suggest": boolField("isShown", "true or false"),
  "prompt.edit": shape(
    (r) => typeof r.text === "string" && Number.isInteger(r.cursor) && Number(r.cursor) >= 0,
    "no { text, cursor } (a string and a whole offset)",
  ),
  "prompt.change": shape((r) => typeof r.text === "string", "no { text }"),
  "prompt.autocomplete": shape(
    (r) => Array.isArray(r.suggestions),
    NO_SUGGESTIONS,
    nullUnreadable(NO_SUGGESTIONS),
  ),
  "prompt.section": nullableText("section"),
  "prompt.context": shape((r) => listOf(r.blocks, ["name", "text"]), NO_BLOCKS, () => NO_BLOCKS),
  "prompt.compose": shape(
    (r) => listOf(r.sections, ["id", "text", "scope"]),
    NO_SECTIONS,
    nullUnreadable(NO_SECTIONS),
  ),
  "prompt.attachment": nullableText("attachment"),
  "prompt.mention": shape((r) => "type" in r || r.deny !== undefined, "neither { type } nor { deny }"),
  "prompt.submit": shape((r) => "text" in r || "drop" in r, "neither { text } nor { drop }", nullUnreadable()),
  "command.describe": describes,
  "command.run": (r) => r === null ? UNREADABLE : undefined,
  "config.set": shape(
    (r) => r.deny !== undefined || isConfigValue(r.value),
    "a value that is not a boolean, a string, a number or a list of strings",
  ),
  "config.describe": (r) =>
    isData(r) && typeof r.label === "string" && r.label !== "" ? undefined : "no { label } (a non-empty string)",
  "telemetry.log": valueOrDeny,
  "telemetry.mark": valueOrDeny,
  "skill.prompt": textOf,
  "attribution.text": textOf,
  "vcs.detect": (r) => r === null ? undefined : detected(r),
  "vcs.diff": shape(
    (r) => typeof r.unknown === "string" || r.unknown === null || (typeof r.base === "string" && isDiffFiles(r.files)),
    NO_DIFF,
  ),
  "vcs.isolate": shape(
    (r) => r.deny !== undefined || (typeof r.path === "string" && typeof r.vcs === "string"),
    NO_COPY,
  ),
  "vcs.list": (r) => listOf(r, ["path", "vcs"]) ? undefined : NO_COPIES,
  "vcs.status": shape(
    (r) => typeof r.unknown === "string" || (Array.isArray(r.changes) && r.changes.every(isChange)),
    NO_CHANGES,
  ),
  "vcs.release": shape((r) => r.isReleased === true || r.kept !== undefined, NO_RELEASE),
  "session.start": field("cwd", isString),
  "session.receive": reported,
  "session.append": (r, relay) =>
    !isData(r)
      ? NOT_OBJECT
      : r.deny !== undefined
      ? (relay.own ? undefined : DENIED_ROW)
      : relay.called
      ? undefined
      : NO_NEXT,
  "session.send": boolField("isDelivered", "true or false"),
  "session.compact": shape((r) => "messages" in r || r.skip !== undefined, "neither { messages } nor { skip }"),
  "session.load": (r, relay) =>
    !isData(r) ? NOT_OBJECT : r.skip !== undefined || (relay.called && typeof r.id === "string") ? undefined : NO_LOAD,
  "session.attach": field("clientId", isString),
  "session.detach": field("clientId", isString),
  "session.measure": field("changed", Array.isArray),
  "session.stop": field("isTurnRunning", (v) => typeof v === "boolean"),
  "session.state": field("status", isString),
  "session.end": field("sessionId", isString),
  "turn.start": field("turnId", isString),
  "turn.complete": field("text", isString),
};

const invalid = (event: string, r: unknown, relay: Relay): string | undefined => RESULT_RULES[event]?.(r, relay);

type InputRule = (input: unknown) => string | undefined;

const inputShape = (reason: string, ok: (i: Data) => boolean): InputRule => shape(ok, reason, () => reason);

const given = (key: string): InputRule => inputShape(`no { ${key} }`, (i) => i[key] !== undefined);

const stringKey = (key: string): InputRule => inputShape(`no { ${key} } (a string)`, (i) => isString(i[key]));

const namedKey = (key: string): InputRule =>
  inputShape(`no { ${key} } (a non-empty string)`, (i) => isString(i[key]) && i[key] !== "");

const INPUT_RULES: Record<string, InputRule | undefined> = {
  "ui.render": inputShape("no { props } (an object)", (i) => isData(i.props)),
  "agent.offer": given("agent"),
  "agent.report": stringKey("text"),
  "prompt.submit": given("text"),
  "prompt.fill": stringKey("text"),
  "prompt.suggest": stringKey("text"),
  "prompt.edit": inputShape("no { text, inputText } (strings)", (i) => isString(i.text) && isString(i.inputText)),
  "prompt.section": given("name"),
  "prompt.context": inputShape(NO_BLOCKS, (i) => listOf(i.blocks, ["name", "text"])),
  "prompt.compose": inputShape(
    "no { promptModel } (a model id)",
    (i) => isString(i.promptModel) && i.promptModel !== "",
  ),
  "prompt.attachment": stringKey("text"),
  "tool.describe": given("tool"),
  "command.describe": stringKey("description"),
  "config.set": given("value"),
  "config.describe": namedKey("label"),
  "skill.prompt": given("skill"),
  "attribution.text": given("kind"),
  "session.start": given("cwd"),
  "session.receive": stringKey("text"),
  "session.send": namedKey("to"),
  "session.compact": inputShape("messages that are not a list", (i) => Array.isArray(i.messages)),
  "turn.start": given("turnId"),
  "turn.complete": given("answer"),
};

const inputInvalid = (event: string, i: unknown): string | undefined => INPUT_RULES[event]?.(i);

const MAX_TIMER = 2 ** 31 - 1;

let loads = 0;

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

    this.loading ??= (async () => {
      const registers: Array<Plugin["register"]> = [];

      vi.resetModules();

      for (const url of this.cfg.modules) {
        const mod: unknown = await import(`${url.href}${url.search ? "&" : "?"}claude-code-mod=${loads++}`);

        const register = isData(mod) ? mod.register : undefined;

        if (!isCallable(register)) {
          throw new Error(`${url.href}: exports no register function`);
        }

        registers.push(register);
      }

      const tier = this.cfg.tier ?? "user";

      const list: Array<{ name: string; tier: Tier; register: Plugin["register"]; options: unknown }> = [
        {
          name: this.cfg.plugin,
          tier,
          register: (on, o) => registers.forEach((r) => r(on, o)),
          options: this.cfg.options,
        },
        ...(this.cfg.plugins ?? []).map((p) => ({ ...p, tier: p.tier ?? "user", options: {} })),
      ];

      list.sort((x, y) => TIERS.indexOf(x.tier) - TIERS.indexOf(y.tier));

      list.forEach((p, idx) => {
        const bare = new Set<string>();

        p.register((event: string, a: HookFn | Data, b?: HookFn) => {
          const { fn, matcher } = parseOn(event, a, b);

          if (matcher === undefined) {
            if (bare.has(event)) {
              throw new Error(`${p.name}: ${event} registered twice without a matcher`);
            }

            bare.add(event);
          }

          const hook: Hook = { plugin: p.name, tier: p.tier, idx, event, matcher, fn };

          this.hooks.push(hook);

          return { catch: (handler) => void (hook.catcher = handler) };
        }, p.options ?? {});
      });
    })();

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
        ? caller.path.some((h) => selects(h.event, "command.run"))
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

      const { $, end } = this.api(h, [...path, h], () => shown, ctx.site ?? ctx.caller?.site);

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

          const nextOf = (ph: ReturnType<typeof phase>, extra: Pick<RuntimeNext, "error" | "called"> = {}) => {
            const live = () => {
              if (ph.out) {
                throw new Error("next called after the hook timed out");
              }
            };

            return withBudget(
              Object.assign(
                (e2: Data) => (live(), checked(e2), called.value = true, track(ph.m, step(i + 1, e2, ph.below))),
                {
                  origin: ctx.origin,
                  event,
                  signal: ph.signal,
                  to: (e2: Data, tier: TargetTier) => {
                    live();

                    const j = skip(i, tier);

                    checked(e2);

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

          const { $, end } = this.api(h, [...path, h], () => meter.now, ctx.site ?? ctx.caller?.site);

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
