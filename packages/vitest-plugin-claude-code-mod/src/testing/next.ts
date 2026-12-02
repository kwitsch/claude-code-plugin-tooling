import type { Data } from "./payload.js";

/** Who fires an event: a plugin (or `engine`/`test`) and its tier. */
export interface Origin {
  /** The plugin's name. */
  plugin: string;
  /** Its tier. */
  tier: string;
}

/** A plugin tier a mod loads in, in load order. */
export type Tier = "prepend" | "user" | "append" | "builtin";

/** Where `next.to` may continue a dispatch: a later tier, or the engine's own. */
export type TargetTier = Tier | "core";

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
  // oxlint-disable-next-line quality/no-unknown-returns -- hooks and mods API calls return arbitrary, untyped mod values
  (e: Data): unknown;
  /** Continues the dispatch at a later tier, skipping every hook between (a prepend or append hook's only). */
  // oxlint-disable-next-line quality/no-unknown-returns -- hooks and mods API calls return arbitrary, untyped mod values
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
