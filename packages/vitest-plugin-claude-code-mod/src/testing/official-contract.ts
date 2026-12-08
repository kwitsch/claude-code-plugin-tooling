/* oxlint-disable quality/no-unknown-returns -- the helper types match any function whatever it returns */
import type {
  describe as officialDescribe,
  expect as officialExpect,
  mock as officialMock,
  MockClock as OfficialClock,
  MockSession as OfficialSession,
  test as officialTest,
  TestOptions as OfficialOptions,
  tier as officialTier,
} from "claude-code/testing";
import type { TestOptions as KitOptions } from "./api-types.js";
import type { describe as kitDescribe, tier as kitTier } from "./index.js";
import { expect as kitExpect } from "./index.js";
import type { mock as kitMock } from "./kit.js";

type Keys<A, B> = [keyof A] extends [keyof B] ? [keyof B] extends [keyof A] ? true : never : never;

type Tail<F> = F extends (first: never, ...rest: infer R) => unknown ? R : never;

type Same<A, B> = [A] extends [B] ? [B] extends [A] ? true : never : never;

type Name<F> = F extends (name: infer N, ...rest: never) => unknown ? N : never;

/** Fails the typecheck when a runtime export of the kit drifts from the official `claude-code/testing` declaration. `test` and `mock` are cast to the official types, so what the kit hands a test body is compared member by member: a `test`'s name and option names, each `mock`'s arguments after `on` and the members of what it returns. */
export interface KitMatchesOfficial {
  readonly describe: typeof kitDescribe extends typeof officialDescribe ? true : never;
  readonly tier: typeof kitTier extends typeof officialTier ? true : never;
  readonly expect: typeof kitExpect extends typeof officialExpect ? true : never;
  readonly testName: Same<Name<typeof officialTest>, string>;
  readonly testOptions: Keys<OfficialOptions, KitOptions>;
  readonly mockMembers: Keys<typeof kitMock, typeof officialMock>;
  readonly mockClockArguments: Same<Tail<typeof kitMock.clock>, Tail<typeof officialMock.clock>>;
  readonly mockClock: Keys<ReturnType<typeof kitMock.clock>, OfficialClock>;
  readonly mockStoreArguments: Same<Tail<typeof kitMock.store>, Tail<typeof officialMock.store>>;
  readonly mockEnvArguments: Same<Tail<typeof kitMock.env>, Tail<typeof officialMock.env>>;
  readonly mockSession: Keys<ReturnType<typeof kitMock.session>, OfficialSession>;
}

export const contract: KitMatchesOfficial = {
  describe: true,
  tier: true,
  expect: true,
  testName: true,
  testOptions: true,
  mockMembers: true,
  mockClockArguments: true,
  mockClock: true,
  mockStoreArguments: true,
  mockEnvArguments: true,
  mockSession: true,
};

declare const readonlyPath: ReadonlyArray<string>;

declare const readonlyItems: ReadonlyArray<number>;

export const readonlyArguments = async (): Promise<void> => {
  kitExpect({ a: 1 }).toHaveProperty(readonlyPath);
  kitExpect({ a: 1 }).not.toHaveProperty(readonlyPath);
  kitExpect([1]).toEqual(kitExpect.arrayContaining(readonlyItems));
  await kitExpect(Promise.resolve({ a: 1 })).resolves.toHaveProperty(readonlyPath);
};
