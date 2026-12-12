/* oxlint-disable landmines/max-exports-per-module, quality/no-unknown-returns, quality/no-unsafe-dictionary-type -- the kit's public and internal types live together; they are declarations of the untyped hook payloads a mod and a test exchange */
import type { NextOrigin as Origin } from "claude-code";
import type { Hook, RuntimeOn } from "./hooks.js";
import type { Tier } from "./next.js";
import type { Data } from "./payload.js";

/** A test's `$` call: fires its event as Claude Code and resolves to the chain's result. */
export type Fire = (input?: Data) => Promise<unknown>;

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
export interface Query {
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
  /** Whether the drawing holds the engine node `next(e)` returned at the bottom of the `ui.render` chain; rejects when the test has its own `ui.render` hook at the site. */
  keepsBeneath(): Promise<boolean>;
  /** Draws this site again; given props replace the mounted props and persist; resolves `undefined`. */
  redraw(props?: Record<string, unknown>): Promise<void>;
  /** Sends a key to the drawing's Client; rejects with `key: the drawing holds no Client` on a drawing without one. */
  key(event: { key: string }): Promise<void>;
  /** Sends a pointer event to the drawing's Client; rejects with `pointer: the drawing holds no Client` on a drawing without one. */
  pointer(event: {
    type: "down" | "move" | "up" | "enter" | "leave";
    x: number;
    y: number;
    button?: "left" | "middle" | "right";
  }): Promise<void>;
  /** Posts data to the drawing's Client; rejects with `post: the drawing holds no Client` on a drawing without one. */
  post(data: unknown): Promise<void>;
  /** Tells the drawing's Client what lies beneath it; rejects with `setBeneath: the drawing holds no Client` on a drawing without one. */
  setBeneath(
    beneath: ReadonlyArray<{ x: number; y: number; columns: number; rows: number; kind: "interface" | "conversation" }>,
  ): Promise<void>;
  /** Resizes the drawing's Client; rejects with `resize: the drawing holds no Client` on a drawing without one. */
  resize(size: { columns: number; rows: number }): Promise<void>;
  /** Sets whether the window is focused; resolves `undefined` on a drawing without a Client. */
  setWindowFocused(isFocused: boolean): Promise<void>;
  /** Sets whether motion is reduced; resolves `undefined` on a drawing without a Client. */
  setMotionReduced(isReduced: boolean): Promise<void>;
  /** Moves the drawing's clock forward by `ms`; resolves `undefined` on a drawing without a Client. */
  advance(ms: number): Promise<void>;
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
export type Body = ($: TestApi, on: RuntimeOn) => unknown;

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
  clock(on: RuntimeOn, options?: { now?: number }): Clock;
  /** Answers `$.store` from a store in memory, at most 4 MiB. */
  store(on: RuntimeOn, entries?: Readonly<Record<string, unknown>>): void;
  /** Answers `$.env.get` from a set of variables; one not listed is unset. */
  env(on: RuntimeOn, variables: Readonly<Record<string, string>>): void;
  /** Records the rows the mods append with `$.session.append`. */
  session(on: RuntimeOn): { appended(): ReadonlyArray<unknown> };
}

export interface Caller {
  plugin: string;
  idx: number;
  hook: Hook;
  path: ReadonlyArray<Hook>;
  /** The event each `path` entry was dispatched for. */
  events: ReadonlyArray<string>;
  active: () => boolean;
  site?: Site | undefined;
}

export interface Ctx {
  origin: Origin;
  caller?: Caller;
  signal?: AbortSignal;
  bottom?: (e: Data) => unknown;
  site?: Site | undefined;
}

/** An inline plugin of a test (`plugins` option). */
export interface Plugin {
  /** The plugin's name. */
  name: string;
  /** Its tier (`user` when not given). */
  tier?: Tier;
  /** Registers its hooks. */
  register: (on: RuntimeOn, options: unknown) => unknown;
}

export interface Site {
  e: Data;
  tree: unknown;
  drawing: Promise<unknown>;
  mounted: boolean;
  unmounting: boolean;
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
  /** The `userConfig` entries the plugin declares; the options are checked against them as Claude Code checks them. */
  userConfig?: Data;
  /** Inline plugins loaded with it. */
  plugins?: ReadonlyArray<Plugin>;
  /** What stands for vitest's `test` (the kit's own tests). */
  runner?: (name: string, opts: { timeout: number }, fn: () => Promise<void>) => void;
}
