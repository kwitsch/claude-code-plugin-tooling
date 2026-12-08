import type { describe as officialDescribe, mock as officialMock, tier as officialTier } from "claude-code/testing";
import type { describe as kitDescribe, tier as kitTier } from "./index.js";
import type { mock as kitMock } from "./kit.js";

/** Fails the typecheck when a runtime export of the kit drifts from the official `claude-code/testing` declaration; `test` and `mock` are cast to it, so only the members of `mock` are compared. */
export interface KitMatchesOfficial {
  readonly describe: typeof kitDescribe extends typeof officialDescribe ? true : never;
  readonly tier: typeof kitTier extends typeof officialTier ? true : never;
  readonly mock: keyof typeof kitMock extends keyof typeof officialMock
    ? keyof typeof officialMock extends keyof typeof kitMock ? true : never
    : never;
}

export const contract: KitMatchesOfficial = { describe: true, tier: true, mock: true };
