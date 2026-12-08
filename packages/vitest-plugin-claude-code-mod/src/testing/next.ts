/* oxlint-disable quality/no-unknown-returns -- the simulator forwards arbitrary mod payloads/results */
import type { HookFailure, NextBudget, NextOrigin, TargetTier, Tier as OfficialTier } from "claude-code";
import type { Data } from "./payload.js";

export type { TargetTier };

/** The tiers a mod registers at: the official `Tier` without `core`, which only Claude Code's own hooks use. */
export type Tier = Exclude<OfficialTier, "core">;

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
