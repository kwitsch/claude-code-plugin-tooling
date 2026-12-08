/* oxlint-disable quality/no-unknown-returns -- the simulator forwards arbitrary mod payloads/results */
import type { HookFailure, NextBudget, NextOrigin, TargetTier, Tier } from "claude-code";
import type { Data } from "./payload.js";

export type { TargetTier, Tier };

export type Origin = NextOrigin;

export type HookError = HookFailure;

/** Runtime shape used by the local simulator, including its catch-handler state. */
export interface RuntimeNext {
  (e: Data): unknown;
  to: (e: Data, tier: TargetTier) => unknown;
  origin: NextOrigin;
  event: string;
  signal: AbortSignal;
  readonly budget: NextBudget;
  error?: HookFailure;
  called?: boolean;
}
