import type { describe as officialDescribe, tier as officialTier } from "claude-code/testing";
import type { describe as kitDescribe, tier as kitTier } from "./index.js";

/** Fails the typecheck when a runtime export of the kit drifts from the official `claude-code/testing` declaration; `test` and `mock` are typed from it directly. */
export interface KitMatchesOfficial {
  readonly describe: typeof kitDescribe extends typeof officialDescribe ? true : never;
  readonly tier: typeof kitTier extends typeof officialTier ? true : never;
}

export const contract: KitMatchesOfficial = { describe: true, tier: true };
