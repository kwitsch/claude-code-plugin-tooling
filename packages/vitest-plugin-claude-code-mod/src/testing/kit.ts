/* oxlint-disable landmines/max-file-lines, landmines/max-exports-per-module -- the engine is one stateful unit (Engine, Meter and the mocks share module state) whose exports are the kit's public types; splitting it is a separate refactor */
/* oxlint-disable quality/no-unknown-returns, quality/no-unsafe-dictionary-type, quality/no-known-value-widening, typescript/no-unsafe-type-assertion -- the kit routes arbitrary, untyped hook payloads (`Data`, `unknown`) between mods and tests, and builds its `$` and `next` objects from Proxies and Object.assign */
import { types } from "node:util";
import { test as vitestTest, vi } from "vitest";

/** Who fires an event: a plugin (or `engine`/`test`) and its tier. */
interface Origin {
  /** The plugin's name. */
  plugin: string;
  /** Its tier. */
  tier: string;
}

/** An event's input, and the fields a matcher compares. */
type Data = Record<string, unknown>;

/** What `$.clock.every` and `$.clock.after` return. */
type Timer = {
  /** Stops the timer: drops its held wait. */
  cancel: () => void;
};

/** A plugin tier a mod loads in, in load order. */
export type Tier = "prepend" | "user" | "append" | "builtin";

/** Where `next.to` may continue a dispatch: a later tier, or the engine's own. */
type TargetTier = Tier | "core";

/** What `next.budget` reads: the hook's whole budget and what is left of it now, in ms. */
export interface NextBudget {
  /** The whole budget; 0 where nothing meters. */
  readonly ms: number;
  /** What is left now, never below 0; Infinity where nothing meters. */
  readonly remainingMs: number;
}

/** Why a hook failed, as its `.catch` handler reads it on `next.error`. */
export interface HookError {
  /** `throw`: it threw; `timeout`: it outran its budget. */
  readonly kind: "throw" | "timeout";
  /** What was thrown; absent for a timeout. */
  readonly message?: string;
  /** The budget the handler runs under, in ms. */
  readonly budget: number;
}

/** The `next` a hook gets: calls the rest of the chain and carries the dispatch's context. */
export interface Next {
  /** Runs the rest of the chain with `e`; returns its result (a Promise, or an async generator for a streaming event). */
  (e: Data): unknown;
  /** Continues the dispatch at a later tier, skipping every hook between (a prepend or append hook's only). */
  to: (e: Data, tier: TargetTier) => unknown;
  /** Who fired the event. */
  origin: Origin;
  /** The event name. */
  event: string;
  /** Aborted when the event's caller gives up (a cancelled timer, a budget that ran out). */
  signal: AbortSignal;
  /** The hook's budget, read fresh on each access. */
  readonly budget: NextBudget;
  /** Why the hook failed; set only for a `.catch` handler. */
  error?: HookError;
  /** Whether the failed hook had called `next`; set only for a `.catch` handler. */
  called?: boolean;
}

/** A hook function as a mod registers it (or a test stub): its `$`, the event's input and `next`. */
type HookFn = ($: HookApi, e: Data, next: Next) => unknown;

/** What `on(...)` returns. */
interface Registration {
  /** Sets the handler that answers in place of the hook when it throws. */
  catch: (handler: HookFn) => void;
}

/** The `on` a mod's `register` (and a test) gets: `on(event, fn)` or `on(event, matcher, fn)`. */
export interface On {
  /** Hooks `event` (a name, `ns.*` or `*`). */
  (event: string, fn: HookFn): Registration;
  /** Hooks `event` for inputs holding every field of `matcher`. */
  (event: string, matcher: Data, fn: HookFn): Registration;
}

/** A mods API call or a fired event: resolves to its result. */
type Call = (...args: Array<unknown>) => Promise<unknown>;

/** The `$` a hook gets; each namespace with own members also takes every other name as a `Call`. */
export type HookApi = {
  /** Drawing. */
  ui: {
    /** The element factories of a render site. */
    resolve: (e?: unknown) => Record<string, (props?: Data) => UiElement>;
    /** Queues a redraw of the sites of an event. */
    invalidate: (...args: Array<unknown>) => void;
  } & Record<string, Call>;
  /** Timers. */
  clock: {
    /** Runs `fn` every `ms`. */
    every: (ms: number, fn: () => unknown) => Timer;
    /** Runs `fn` once after `ms`. */
    after: (ms: number, fn: () => unknown) => Timer;
  } & Record<string, Call>;
} & Record<string, Record<string, Call>>;

/** A test's `$` call: fires its event as Claude Code and resolves to the chain's result. */
type Fire = (input?: Data) => Promise<unknown>;

/** The test's own `$`: fires events as Claude Code; each namespace with own members also takes every other name as a `Fire`. */
export type TestApi = {
  /** Render sites. */
  ui: {
    /** Draws a render site through the ui.render chain. */
    mount: (e: Data) => Promise<Mounted>;
    /** Presses the drawn Button `key` of a mounted site of `plugin`; dispatches `{ plugin, element, component, requestId, surface }` (no `key`). */
    press: (target: { plugin: string; requestId?: string; key: string }) => Promise<unknown>;
  } & Record<string, Fire>;
  /** Turns. */
  turn: {
    /** Fires the streaming turn.step event. */
    step: (input?: Data) => AsyncGenerator<unknown, unknown>;
  } & Record<string, Fire>;
  /** Processes. */
  process: {
    /** Fires the streaming process.spawn event. */
    spawn: (input?: Data) => AsyncGenerator<unknown, unknown>;
  } & Record<string, Fire>;
} & Record<string, Record<string, Fire>>;

/** A find query: every given field must match; a string `text` is a substring match. */
interface Query {
  /** The element name. */
  type?: string;
  /** Its shown text (string children, nested elements included). */
  text?: string | RegExp;
  /** Its `key` prop. */
  key?: string;
}

/** One drawn element as `find` returns it: plain data, handlers left out. */
export interface FoundElement {
  /** The element name. */
  type: string;
  /** Its `key` prop, when it has one. */
  key: string | undefined;
  /** Its props, without handlers. */
  props: Record<string, unknown>;
  /** Its shown text. */
  text: string;
  /** Its children as drawn. */
  children: Array<unknown>;
}

/** The handle `$.ui.mount` returns. */
export interface Mounted {
  /** The surface the site was mounted on. */
  readonly surface: string;
  /** The tree as last drawn. */
  drawn(): Promise<unknown>;
  /** The first drawn element matching `q`. */
  find(q: Query): Promise<FoundElement | undefined>;
  /** Every drawn element matching `q`. */
  findAll(q: Query): Promise<Array<FoundElement>>;
  /** Presses the drawn Button `key`; dispatches the engine's payload and runs that Button (an `element` a hook rewrites is ignored). */
  press(t: { key: string }): Promise<unknown>;
  /** Types `text` into the drawn Input `key` (`kind: "change"` for onInput, else onSubmit); acts on the string `value` the hooks forward, else `text`. */
  input(t: { key: string; text: string; kind?: string }): Promise<unknown>;
  /** Selects `value` in the drawn Select `key`; acts on the string `value` the hooks forward, else `value`. */
  select(t: { key: string; value: unknown }): Promise<unknown>;
  /** Unmounts the site after its last draw. */
  unmount(): Promise<void>;
}

/** A test's own options. */
export interface TestOptions {
  /** The plugin under test's `userConfig` values, merged over the kit's `options`. */
  options?: Data;
  /** Inline plugins loaded with the mod. */
  plugins?: ReadonlyArray<Plugin>;
  /** The test's timeout (5000 when not given). */
  timeoutMs?: number;
}

/** A test body: the test's `$` and `on`. */
export type Body = ($: TestApi, on: On) => unknown;

/** The kit's `test`: `test(name, [options], body)`. */
export interface TestFn {
  (name: string, body: Body): void;
  (name: string, opts: TestOptions, body: Body): void;
}

/** What `mock.clock` returns: a clock that moves only when the test moves it. */
export interface Clock {
  /** The clock's time in ms. */
  now(): number;
  /** Moves the clock forward by `ms`, firing every wait due on the way. */
  advance(ms: number): Promise<void>;
  /** Moves the clock to `ms`. */
  set(ms: number): Promise<void>;
  /** Lets everything under way run, without moving the clock. */
  settle(): Promise<void>;
  /** Resolves once the clock has moved `ms` forward. */
  sleep(ms: number): Promise<void>;
}

/** The kit's mocks; each takes the test's own `on` first. */
export interface Mock {
  /** Answers `$.clock` from a clock the test moves. */
  clock(on: On, options?: { now?: number }): Clock;
  /** Answers `$.store` from a store in memory, at most 4 MiB. */
  store(on: On, entries?: Readonly<Record<string, unknown>>): void;
  /** Answers `$.env.get` from a set of variables; one not listed is unset. */
  env(on: On, variables: Readonly<Record<string, string>>): void;
  /** Records the rows the mods append with `$.session.append`. */
  session(on: On): { appended(): ReadonlyArray<unknown> };
}

interface Caller {
  plugin: string;
  idx: number;
  hook: Hook;
  path: ReadonlyArray<Hook>;
  active: () => boolean;
}

interface Ctx {
  origin: Origin;
  caller?: Caller;
  signal?: AbortSignal;
  bottom?: (e: Data) => unknown;
}

/** An inline plugin of a test (`plugins` option). */
interface Plugin {
  /** The plugin's name. */
  name: string;
  /** Its tier (`user` when not given). */
  tier?: Tier;
  /** Registers its hooks. */
  register: (on: On, options: unknown) => unknown;
}

/** A drawn element: plain `{ type, props, children }` data. */
interface UiElement {
  /** The element name. */
  type: string;
  /** Its props. */
  props: Record<string, unknown>;
  /** Its children. */
  children: Array<unknown>;
}

interface Hook {
  plugin: string;
  tier: string;
  idx: number;
  event: string;
  matcher?: Data;
  fn: HookFn;
  catcher?: HookFn;
}

interface Site {
  e: Data;
  tree: unknown;
  drawing: Promise<unknown>;
  mounted: boolean;
  redraw: () => unknown;
}

/** What `createKit` and a test hand an engine. */
export interface EngineConfig {
  /** The mod's modules, registered in order as the plugin under test. */
  modules: ReadonlyArray<URL>;
  /** The plugin's name. */
  plugin: string;
  /** The tier it loads in (`user` when not given). */
  tier?: Tier;
  /** The `options` its `register(on, options)` gets. */
  options?: Data;
  /** Inline plugins loaded with it. */
  plugins?: ReadonlyArray<Plugin>;
  /** What stands for vitest's `test` (the kit's own tests). */
  runner?: (name: string, opts: { timeout: number }, fn: () => Promise<void>) => void;
}

const ENGINE: Origin = Object.freeze({ plugin: "engine", tier: "core" });
const TIERS = ["prepend", "user", "append", "builtin"];
const RANKS = [...TIERS, "core"];

const SKIPS: Record<string, ReadonlyArray<string> | undefined> = {
  prepend: ["user", "append", "builtin", "core"],
  append: ["core"],
};

const SURFACES = ["terminal", "desktop", "vscode", "mobile"];
const STREAMING = new Set(["turn.step", "process.spawn"]);

const POSITIONAL: Record<string, Array<string> | undefined> = {
  "mcp.connect": ["server"],
  "mcp.call": ["server", "tool", "args"],
  "model.classify": ["text", "labels", "options"],
  "audio.speak": ["text", "..."],
  "ui.toast": ["text", "..."],
  "ui.status": ["text"],
  "ui.log": ["text", "..."],
  "ui.notice": ["tool_use_id", "text"],
  "ui.invalidate": ["event"],
  "fs.read": ["path"],
  "fs.write": ["path", "text"],
  "fs.list": ["path"],
  "fs.exists": ["path"],
  "fs.stat": ["path"],
  "store.get": ["key"],
  "store.set": ["key", "value"],
  "store.delete": ["key"],
  "state.get": ["..."],
  "state.set": ["...", "value", "..."],
  "clock.sleep": ["ms"],
  "http.fetch": ["url", "init"],
  "process.run": ["argv", "init"],
  "env.get": ["name"],
  "env.set": ["name", "value"],
};

const OPS = new Set([
  ...Object.keys(POSITIONAL),
  "ui.open",
  "ui.close",
  "ui.resolve",
  "ui.blit",
  "clock.now",
  "clock.after",
  "clock.every",
  "store.keys",
  "session.messages",
  "tool.register",
  "command.register",
  "model.complete",
  "model.fork",
]);

const isData = (v: unknown): v is Data => typeof v === "object" && v !== null;

const isCallable = (v: unknown): v is (...args: Array<unknown>) => unknown => typeof v === "function";

const freeze = (o: unknown): void => {
  if (isData(o) && !Object.isFrozen(o)) {
    Object.freeze(o);

    for (const k of Object.keys(o)) {
      freeze(o[k]);
    }
  }
};

const cloned = <T>(v: T) => {
  try {
    return structuredClone(v);
  } catch {
    return v;
  }
};

const frozen = <T>(v: T) => {
  const c = cloned(v);

  freeze(c);

  return c;
};

const reTest = (re: RegExp, s: string) => {
  re.lastIndex = 0;

  return re.test(s);
};

const reTestable = (re: RegExp, v: unknown) =>
  (typeof v === "string" || typeof v === "number" || typeof v === "boolean" || typeof v === "bigint" || v === null)
  && reTest(re, String(v));

const fits = (matcher: Data | undefined, e: unknown): boolean =>
  matcher === undefined || Object.entries(matcher).every(([k, m]) => {
    const v = isData(e) ? e[k] : undefined;

    if (types.isRegExp(m)) {
      return v !== undefined && reTestable(m, v);
    }

    if (Array.isArray(m)) {
      return m.includes(v);
    }

    return isData(m) ? isData(v) && fits(m, v) : v === m;
  });

const selects = (pattern: string, event: string) =>
  pattern === event || pattern === "*" || (pattern.endsWith(".*") && event.startsWith(pattern.slice(0, -1)));

const parseOn = (event: string, a: HookFn | Data, b?: HookFn) => {
  const fn = b ?? a;

  if (typeof fn !== "function") {
    throw new TypeError(`on("${event}"): no hook function`);
  }

  return { fn, matcher: b === undefined || typeof a === "function" ? undefined : a };
};

const isAssertion = (err: unknown) => isData(err) && (err.name === "AssertionError" || err.matcherResult !== undefined);

const message = (err: unknown) => (err instanceof Error ? err.message : String(err));

const timeouts = new WeakSet<object>();

class Timeout extends Error {
  constructor(text: string) {
    super(text);

    timeouts.add(this);
  }

  static is(error: unknown): error is Timeout {
    return isData(error) && timeouts.has(error);
  }
}

class Meter {
  readonly ms: number;
  left: number;
  since = 0;
  holds = 0;
  live = false;
  timer: ReturnType<typeof setTimeout> | undefined;
  expire: () => void = () => {};

  constructor(ms: number) {
    this.ms = ms;
    this.left = ms === 0 ? Infinity : ms;
  }

  get remainingMs() {
    return Math.max(0, this.live && this.holds === 0 ? this.left - (performance.now() - this.since) : this.left);
  }

  start(expire: () => void) {
    if (this.ms === 0) {
      return;
    }

    this.expire = expire;
    this.live = true;

    this.run();
  }

  run() {
    this.since = performance.now();

    this.timer = setTimeout(() => {
      this.left = 0;

      this.stop();

      this.expire();
    }, this.left);
  }

  stop() {
    this.live = false;

    clearTimeout(this.timer);
  }

  held<T>(p: Promise<T>) {
    if (this.holds++ === 0 && this.live) {
      this.left -= performance.now() - this.since;

      clearTimeout(this.timer);
    }

    return p.finally(() => {
      if (--this.holds === 0 && this.live) {
        this.run();
      }
    });
  }
}

const BUDGET = 10_000;
const EDIT_BUDGET = 50;
const CATCH_BUDGET = 1000;

const within = (meter: Meter, expire: () => void, run: () => unknown) => {
  const expired = new Promise<never>((_, reject) => {
    meter.start(() => {
      expire();

      reject(new Timeout(`exceeded its ${meter.ms} ms budget`));
    });
  });

  const over = () => meter.live && meter.ms !== 0 && meter.remainingMs === 0;

  const timeout = (): never => {
    expire();

    throw new Timeout(`exceeded its ${meter.ms} ms budget`);
  };

  const ran = new Promise<unknown>((resolve) => {
    resolve(run());
  }).then(
    (v) => (over() ? timeout() : v),
    (error: unknown) => (over() ? timeout() : Promise.reject(error)),
  );

  return Promise.race([ran, expired]).finally(() => meter.stop());
};

const answers = (k: string | symbol): k is string => typeof k === "string" && k !== "then";

const withBudget = <F extends object>(f: F, meter: Meter) =>
  Object.defineProperty(f, "budget", {
    get: () => ({ ms: meter.ms, remainingMs: meter.remainingMs }),
    enumerable: true,
    configurable: true,
  });

const hookError = (err: unknown, budget: number) =>
  Object.freeze(
    Timeout.is(err) ? { kind: "timeout", budget } : { kind: "throw", message: message(err), budget },
  );

const hasEscape = (n: unknown): boolean =>
  typeof n === "string"
    ? n.includes("\u001b")
    : Array.isArray(n)
    ? n.some(hasEscape)
    : isData(n)
    ? Object.values(n).some(hasEscape)
    : false;

const STORE_LIMIT = 4 * 1024 * 1024;

const textOf = (n: unknown): string => {
  const children: Array<unknown> = isData(n) && Array.isArray(n.children) ? n.children : [];

  return children.map((c) => (typeof c === "string" || typeof c === "number" ? String(c) : isData(c) ? textOf(c) : ""))
    .join("");
};

const isElement = (n: unknown): n is UiElement => isData(n) && typeof n.type === "string";

const nodes = (n: unknown, out: Array<UiElement> = []): Array<UiElement> => {
  if (Array.isArray(n)) {
    for (const c of n) {
      nodes(c, out);
    }
  } else if (isElement(n)) {
    out.push(n);

    nodes(n.children ?? [], out);
  }

  return out;
};

const matches = (n: UiElement, q: Query) =>
  (q.type === undefined || n.type === q.type) && (q.key === undefined || n.props?.key === q.key)
  && (q.text === undefined || (types.isRegExp(q.text) ? reTest(q.text, textOf(n)) : textOf(n).includes(q.text)));

const found = (n: UiElement) => ({
  type: n.type,
  key: typeof n.props?.key === "string" ? n.props.key : undefined,
  props: Object.fromEntries(Object.entries(n.props ?? {}).filter(([, v]) => !isCallable(v))),
  text: textOf(n),
  children: n.children,
});

const handle = (n: UiElement, name: string, ...args: Array<unknown>) => {
  const f = n.props[name];

  return isCallable(f) ? f(...args) : undefined;
};

const elements = new Proxy(
  {},
  {
    get: (_, type) =>
      answers(type)
        ? (props: Data = {}) => {
          const { children, ...rest } = props;

          return {
            type,
            props: rest,
            children: children === undefined ? [] : [children].flat(Infinity) as Array<unknown>,
          };
        }
        : undefined,
  },
) as Record<string, (props?: Data) => UiElement>;

const inputOf = (event: string, args: Array<unknown>) => {
  const names = POSITIONAL[event];

  if (!names) {
    const first = args[0] ?? {};

    return isData(first) ? first : {};
  }

  const out: Data = {};

  names.forEach((
    n,
    i,
  ) => (n === "..." ? Object.assign(out, args[i]) : args[i] !== undefined && (out[n] = args[i])));

  return out;
};

let loads = 0;

const forwarded = (f: Data | undefined, fallback: unknown): unknown => {
  const value = f?.["value"];

  return typeof value === "string" ? value : fallback;
};

class Engine {
  cfg: EngineConfig;
  hooks: Array<Hook> = [];
  stubs: Array<Hook> = [];
  started = false;
  loading: Promise<void> | undefined = undefined;
  reported: Array<string> = [];
  fatal: Array<unknown> = [];
  mounts = new Set<Site>();
  activity = 0;
  seq = 0;
  state = new Map<string, { value: unknown; version: number }>();

  constructor(cfg: EngineConfig) {
    this.cfg = cfg;
  }

  stubOn = (event: string, a: HookFn | Data, b?: HookFn) => {
    if (this.started) {
      throw new Error(`on("${event}") after the test first called $`);
    }

    const { fn, matcher } = parseOn(event, a, b);
    const hook: Hook = { plugin: "test", tier: "core", idx: Infinity, event, matcher, fn };

    this.stubs.push(hook);

    return { catch: (handler: HookFn) => void (hook.catcher = handler) };
  };

  load() {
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

      const list: Array<{ name: string; tier: string; register: Plugin["register"]; options: unknown }> = [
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

  report(hook: Hook, err: unknown) {
    const where = hook.plugin === "test" ? `the test's ${hook.event} hook` : `${hook.plugin}'s ${hook.event} hook`;

    this.reported.push(`in ${where}: ${message(err)}`);

    if (isAssertion(err)) {
      this.fatal.push(err);
    }
  }

  chain(event: string, e: Data, caller?: Caller) {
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

      return h.plugin !== caller.plugin || (caller.hook !== undefined && caller.hook !== h && caller.active());
    });

    return [...plugins, ...this.stubs.filter((h) => selects(h.event, event) && fits(h.matcher, e))];
  }

  bottom(event: string, e: Data) {
    if (event === "ui.invalidate") {
      for (const m of this.mounts) {
        if (e.event === "ui.render") {
          m.redraw();
        }
      }

      return { value: undefined };
    }

    if (event === "session.append") {
      return { value: { message: e.message, uuid: e.uuid } };
    }

    if (event === "state.get" || event === "state.set") {
      const key = JSON.stringify([e.plugin, e.key, e.id ?? null]);
      const now = this.state.get(key) ?? { value: undefined, version: 0 };

      if (event === "state.get") {
        return { value: { ...now } };
      }

      if (e.ifVersion !== undefined && e.ifVersion !== now.version) {
        return { value: { isSet: false, version: now.version } };
      }

      this.state.set(key, { value: e.value, version: now.version + 1 });

      for (const m of this.mounts) {
        m.redraw();
      }

      return { value: { isSet: true, version: now.version + 1 } };
    }

    throw new Error(`no implementation for ${event}`);
  }

  dispatch(event: string, input: Data, ctx: Ctx) {
    const hooks = this.chain(event, input, ctx.caller);
    const caller = ctx.caller;

    if (caller?.active() && hooks.some((h) => caller.path.includes(h))) {
      return Promise.reject(new Error(`${event}: re-entry`));
    }

    const signal = ctx.signal ?? new AbortController().signal;
    const bottom = ctx.bottom ?? ((e: Data) => this.bottom(event, e));
    const path = caller?.path ?? [];

    const skip = (i: number, tier: TargetTier) => {
      const from = hooks[i].tier;

      if (!SKIPS[from]?.includes(tier)) {
        throw new Error(`next.to: a ${from} hook cannot skip to ${tier}`);
      }

      const j = hooks.findIndex((h, k) => k > i && RANKS.indexOf(h.tier) >= RANKS.indexOf(tier));

      return j < 0 ? hooks.length : j;
    };

    const stream = async function*(
      this: Engine,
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
      const unmetered = new Meter(0);

      const nextOf = (extra: Pick<Next, "error" | "called"> = {}) =>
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
          unmetered,
        ) as Next;

      const { $, end } = this.api(h, [...path, h], () => unmetered);

      try {
        return yield* h.fn($, frozen(e), nextOf()) as AsyncGenerator<unknown, unknown>;
      } catch (error) {
        if (h.catcher) {
          try {
            const r = yield* h.catcher(
              $,
              frozen(e),
              nextOf({ error: hookError(error, CATCH_BUDGET), called: called.value }),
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
            return bottom(e);
          }

          const h = hooks[i];
          const called = { value: false };
          let pending: unknown;
          let settled = false;
          const own = new AbortController();

          const phase = (m: Meter) => {
            const mine = new AbortController();
            const signal = AbortSignal.any([sig, mine.signal]);

            return { m, mine, signal, below: AbortSignal.any([signal, own.signal]), out: false };
          };

          const stub = h.plugin === "test";
          const meter = { now: new Meter(stub ? 0 : event === "prompt.edit" ? EDIT_BUDGET : BUDGET) };

          const track = (m: Meter, p: unknown) => {
            const held = m.held(Promise.resolve(p));

            pending = held;

            void held.then(() => (settled = true), () => (settled = true));

            return held;
          };

          const nextOf = (ph: ReturnType<typeof phase>, extra: Pick<Next, "error" | "called"> = {}) => {
            const live = () => {
              if (ph.out) {
                throw new Error("next called after the hook timed out");
              }
            };

            return withBudget(
              Object.assign((e2: Data) => (live(), called.value = true, track(ph.m, step(i + 1, e2, ph.below))), {
                origin: ctx.origin,
                event,
                signal: ph.signal,
                to: (e2: Data, tier: TargetTier) => {
                  live();

                  const j = skip(i, tier);

                  called.value = true;

                  return track(ph.m, step(j, e2, ph.below));
                },
              }, extra),
              ph.m,
            ) as Next;
          };

          const attempt = async (ph: ReturnType<typeof phase>, fn: () => unknown) => {
            const r = await within(ph.m, () => (ph.out = true, ph.mine.abort()), fn);

            if (pending && !settled) {
              own.abort();
            }

            return r;
          };

          const { $, end } = this.api(h, [...path, h], () => meter.now);

          try {
            const ph = phase(meter.now);

            return await attempt(ph, () => h.fn($, frozen(e), nextOf(ph)));
          } catch (error) {
            const catcher = h.catcher;

            if (catcher) {
              meter.now = new Meter(stub ? 0 : CATCH_BUDGET);

              const ph = phase(meter.now);

              try {
                const r = await attempt(
                  ph,
                  () =>
                    catcher($, frozen(e), nextOf(ph, { error: hookError(error, CATCH_BUDGET), called: called.value })),
                );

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

            if (pending) {
              return pending;
            }

            return await step(i + 1, e, sig);
          } finally {
            end();

            this.activity++;
          }
        };

    return step(0, input);
  }

  engine() {
    const fire = (event: string, input: Data) => {
      if (STREAMING.has(event)) {
        return async function*(this: Engine) {
          await this.load();

          return yield* this.dispatch(event, input, { origin: ENGINE }) as AsyncGenerator<unknown, unknown>;
        }.call(this);
      }

      return this.load().then(() => this.dispatch(event, input, { origin: ENGINE }));
    };

    return new Proxy(
      {},
      {
        get: (_, ns) =>
          !answers(ns) ? undefined : new Proxy(
            {},
            {
              get: (_2, v) => {
                if (!answers(v)) {
                  return undefined;
                }

                if (ns === "ui" && v === "mount") {
                  return (e: Data) => this.load().then(() => this.mount(e));
                }

                if (ns === "ui" && v === "press") {
                  return (t: { plugin: string; requestId?: string; key: string }) =>
                    this.load().then(() => this.control("ui.press", t, "Button", (b) => handle(b, "onPress")));
                }

                const event = `${String(ns)}.${String(v)}`;

                if (OPS.has(event)) {
                  return undefined;
                }

                return (input: Data = {}) => fire(event, input);
              },
            },
          ),
      },
    ) as TestApi;
  }

  api(hook: Hook, path: ReadonlyArray<Hook>, meter: () => Meter) {
    let running = true;
    const caller: Caller = { plugin: hook.plugin, idx: hook.idx, hook, path, active: () => running };
    const origin = Object.freeze({ plugin: hook.plugin, tier: hook.tier });

    const call = async (event: string, input: Data, signal?: AbortSignal) => {
      await this.load();

      const refuse = (reason: unknown) => new Error(`${hook.plugin}: $.${event}: ${message(reason)}`);

      if (event === "store.set") {
        const size = (JSON.stringify(input.value) ?? "").length;

        if (size > STORE_LIMIT) {
          throw refuse(`the value is ${size} characters, over the ${STORE_LIMIT} limit`);
        }
      }

      const sent = this.dispatch(event, input, { origin, caller, signal });

      if (STREAMING.has(event)) {
        return sent;
      }

      const r: unknown = await sent;

      if (r && typeof r === "object" && "deny" in r && r.deny !== undefined) {
        throw refuse(r.deny);
      }

      if (r && typeof r === "object" && "value" in r) {
        return r.value;
      }

      const err = new Error(`${event}: returned neither { value } nor { deny }`);

      this.fatal.push(err);

      throw err;
    };

    const timer = (event: string, ms: number, fn: () => unknown, repeat: boolean) => {
      const ctl = new AbortController();

      (async () => {
        do {
          await call(event, { ms }, ctl.signal);

          if (ctl.signal.aborted) {
            return;
          }

          try {
            await fn();
          } catch (error) {
            if (ctl.signal.aborted) {
              return;
            }

            this.report(hook, error);
          }
        } while (repeat);
      })().catch((error: unknown) => ctl.signal.aborted || this.report(hook, error));

      return { cancel: () => ctl.abort() };
    };

    const $ = new Proxy(
      {},
      {
        get: (_, ns) =>
          !answers(ns) ? undefined : new Proxy(
            {},
            {
              get: (_2, v) => {
                if (!answers(v)) {
                  return undefined;
                }

                const event = `${String(ns)}.${String(v)}`;

                if (event === "ui.resolve") {
                  return () => elements;
                }

                if (event === "clock.every") {
                  return (ms: number, fn: () => unknown) => timer(event, ms, fn, true);
                }

                if (event === "clock.after") {
                  return (ms: number, fn: () => unknown) => timer(event, ms, fn, false);
                }

                if (event === "ui.invalidate" || event === "ui.log") {
                  return (...args: Array<unknown>) =>
                    void call(event, inputOf(event, args)).catch((error: unknown) => this.report(hook, error));
                }

                if (STREAMING.has(event)) {
                  return (...args: Array<unknown>) =>
                    async function*(this: Engine) {
                      await this.load();

                      return yield* this.dispatch(event, inputOf(event, args), { origin, caller }) as AsyncGenerator<
                        unknown,
                        unknown
                      >;
                    }.call(this);
                }

                return (...args: Array<unknown>) => {
                  const sent = call(event, inputOf(event, args));
                  const p = event === "clock.sleep" ? sent : meter().held(sent);

                  p.catch((error: unknown) =>
                    this.reported.push(`in ${hook.plugin}'s ${hook.event} hook: $.${event} rejected: ${message(error)}`)
                  );

                  return p;
                };
              },
            },
          ),
      },
    ) as HookApi;

    return { $, end: () => (running = false) };
  }

  async mount(e: Data) {
    if (typeof e.surface !== "string" || !SURFACES.includes(e.surface)) {
      throw new Error(`$.ui.mount: surface must be one of ${SURFACES.join(", ")}`);
    }

    const surface = e.surface;
    const site: Site = { e, tree: undefined, drawing: Promise.resolve(), mounted: true, redraw: () => undefined };

    const render = async () => {
      if (!site.mounted) {
        return;
      }

      this.activity++;

      const tree = await this.dispatch("ui.render", e, { origin: ENGINE });

      if (hasEscape(tree)) {
        throw new Error(
          `${typeof e.plugin === "string" ? e.plugin : this.cfg.plugin}'s ui.render hook drew an escape sequence`,
        );
      }

      site.tree = tree;

      this.activity++;
    };

    site.redraw = () => (site.drawing = site.drawing.then(render).catch((error: unknown) => {
      this.reported.push(`ui.render: ${message(error)}`);

      this.fatal.push(error);
    }));

    this.mounts.add(site);

    const first = render();

    site.drawing = first.catch(() => undefined);

    try {
      await first;
    } catch (error) {
      site.mounted = false;

      this.mounts.delete(site);

      throw error;
    }

    const drawn = async () => {
      await site.drawing;

      return nodes(site.tree);
    };

    const drive = (
      event: string,
      type: string,
      key: string,
      act: (n: UiElement, e: Data) => unknown,
      extra?: Data,
    ) => this.control(event, { plugin: e.plugin, requestId: e.requestId, key }, type, act, site, extra);

    return {
      surface,
      drawn: async () => (await site.drawing, site.tree),
      find: async (q) => {
        const n = (await drawn()).find((x) => matches(x, q));

        return n && found(n);
      },
      findAll: async (q) => (await drawn()).filter((n) => matches(n, q)).map(found),
      press: ({ key }) => drive("ui.press", "Button", key, (b) => handle(b, "onPress")),
      input: ({ key, text, kind }) =>
        drive(
          "ui.input",
          "Input",
          key,
          (n, f) => handle(n, kind === "change" ? "onInput" : "onSubmit", forwarded(f, text)),
          { kind: kind ?? "submit", value: text },
        ),
      select: ({ key, value }) =>
        drive("ui.select", "Select", key, (n, f) => handle(n, "onSelect", forwarded(f, value)), { value }),
      unmount: async () => {
        await site.drawing;

        site.mounted = false;

        this.mounts.delete(site);
      },
    } satisfies Mounted;
  }

  async control(
    event: string,
    target: { plugin: unknown; requestId?: unknown; key: string },
    type: string,
    act: (n: UiElement, e: Data) => unknown,
    site?: Site,
    extra: Data = {},
  ) {
    const sites = site
      ? [site]
      : [...this.mounts].filter((s) =>
        s.e.plugin === target.plugin && (target.requestId === undefined || s.e.requestId === target.requestId)
      );

    await Promise.all(sites.map((s) => s.drawing));

    const found = sites.flatMap((s) =>
      nodes(s.tree).filter((n) => n.type === type && n.props?.key === target.key).map((n) => ({ n, s }))
    );

    if (found.length !== 1) {
      const where = site ? ` in this ${String(site.e.component)} on the ${String(site.e.surface)} surface` : "";

      throw new Error(
        `${event.slice(3)}: ${found.length ? "several" : "no"} ${type} of ${
          String(target.plugin)
        } keyed "${target.key}" is drawn${where}`,
      );
    }

    const e = {
      plugin: target.plugin,
      element: target.key,
      component: found[0].s.e.component,
      requestId: target.requestId ?? found[0].s.e.requestId,
      surface: found[0].s.e.surface,
      ...extra,
    };

    const r = await this.dispatch(event, e, { origin: ENGINE, bottom: (fwd) => act(found[0].n, fwd) });

    await Promise.all(sites.map((s) => s.drawing));

    return r;
  }

  async settle() {
    for (let n = 0;; n++) {
      if (n > 10_000) {
        throw new Error("settle: work never stops (a zero-period timer?)");
      }

      const before = this.activity;

      await new Promise((r) => {
        setImmediate(r);
      });

      if (this.activity === before) {
        return;
      }
    }
  }
}

const engines = new WeakMap<On, Engine>();

const engineOf = (on: On) => {
  const e = engines.get(on);

  if (!e) {
    throw new Error("mock: pass the test's own on");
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
      on(ev, async (_$, e, next) => (await wait(Number(e.ms), next.signal), { value: undefined }));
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
      set: (ms: number) => advance(ms - now),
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
    on("env.get", (_$, e) => ({
      value: Object.hasOwn(variables, String(e.name)) ? variables[String(e.name)] : undefined,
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
      const engine = new Engine({ ...cfg, options: { ...cfg.options, ...opts.options }, plugins: opts.plugins });

      engines.set(engine.stubOn, engine);

      try {
        if (!body) {
          throw new TypeError("body is not a function");
        }

        await body(engine.engine(), engine.stubOn);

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
