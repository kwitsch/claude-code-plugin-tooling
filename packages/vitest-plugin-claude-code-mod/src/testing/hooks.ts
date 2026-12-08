/* oxlint-disable quality/no-unknown-returns, quality/no-unsafe-dictionary-type -- hooks and mods API calls return arbitrary, untyped mod values; hook payloads are arbitrary, untyped mod data (Data) */
import type { RuntimeNext, Tier } from "./next.js";
import type { Data } from "./payload.js";

export type { On } from "claude-code";

type Call = (...args: Array<unknown>) => Promise<unknown>;

/** A hook function as the local simulator registers it. */
export type HookFn = ($: RuntimeHookApi, e: Data, next: RuntimeNext) => unknown;

/** The local registration callback used by the Vitest simulator. */
export interface RuntimeOn {
  (event: string, fn: HookFn): { catch: (handler: HookFn) => void };
  (event: string, matcher: Data, fn: HookFn): { catch: (handler: HookFn) => void };
}

export type RuntimeHookApi = {
  ui: {
    resolve: (e?: unknown) => Record<string, (props?: Data) => UiElement>;
    invalidate: (...args: Array<unknown>) => void;
  } & Record<string, Call>;
  clock: {
    every: (ms: number, fn: () => unknown) => { cancel: () => void };
    after: (ms: number, fn: () => unknown) => { cancel: () => void };
  } & Record<string, Call>;
} & Record<string, Record<string, Call>>;

/** A drawn element: plain `{ type, props, children }` data. */
export interface UiElement {
  type: string;
  props: Record<string, unknown>;
  children: Array<unknown>;
}

export interface Hook {
  plugin: string;
  tier: Tier;
  idx: number;
  event: string;
  matcher?: Data;
  fn: HookFn;
  catcher?: HookFn;
  /** A kit mock's stub: its waits are the fake clock's, so no real-time budget applies. */
  unmetered?: boolean;
}
