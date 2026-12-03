/* oxlint-disable quality/no-unknown-returns, quality/no-unsafe-dictionary-type -- hooks and mods API calls return arbitrary, untyped mod values; hook payloads are arbitrary, untyped mod data (Data) */
import type { Next } from "./next.js";
import type { Data } from "./payload.js";

/** What `$.clock.every` and `$.clock.after` return. */
type Timer = {
  /** Stops the timer: drops its held wait. */
  cancel: () => void;
};

/** A hook function as a mod registers it (or a test stub): its `$`, the event's input and `next`. */
export type HookFn = ($: HookApi, e: Data, next: Next) => unknown;

/** What `on(...)` returns. */
export interface Registration {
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

/** A drawn element: plain `{ type, props, children }` data. */
export interface UiElement {
  /** The element name. */
  type: string;
  /** Its props. */
  props: Record<string, unknown>;
  /** Its children. */
  children: Array<unknown>;
}

export interface Hook {
  plugin: string;
  tier: string;
  idx: number;
  event: string;
  matcher?: Data;
  fn: HookFn;
  catcher?: HookFn;
  /** A kit mock's stub: its waits are the fake clock's, so no real-time budget applies. */
  unmetered?: boolean;
}
