import type { Assertion, ExpectStatic } from "vitest";
import { expect } from "vitest";

declare module "vitest" {
  interface Matchers<R, T> {
    /** Passes when a string received starts with the prefix; the official kit's matcher, which Vitest lacks. */
    toStartWith: (prefix: string) => R;
    /** Passes when a string received ends with the suffix; the official kit's matcher, which Vitest lacks. */
    toEndWith: (suffix: string) => R;
  }
}

const describeReceived = (
  received: unknown,
): string => (typeof received === "string" ? JSON.stringify(received) : String(received));

const stringMatcher =
  (name: string, phrase: string, test: (received: string, affix: string) => boolean) =>
  (
    received: unknown,
    affix: string,
  ) => {
    const pass = typeof received === "string" && test(received, affix);

    return {
      pass,
      message: () =>
        `expect(received)${pass ? ".not" : ""}.${name}()\n\nExpected: ${pass ? "not " : ""}${phrase} ${
          JSON.stringify(affix)
        }\nReceived: ${describeReceived(received)}`,
    };
  };

expect.extend({
  toStartWith: stringMatcher("toStartWith", "starting with", (received, affix) => received.startsWith(affix)),
  toEndWith: stringMatcher("toEndWith", "ending with", (received, affix) => received.endsWith(affix)),
});

interface PathMatcher<R> {
  /** Takes the path as a read-only array too, as the official kit does. */
  toHaveProperty: (path: string | ReadonlyArray<string>, value?: unknown) => R;
}

type WithPath<R> = PathMatcher<R> & { not: PathMatcher<R> };

/** Vitest's `expect` with the signatures the official kit declares and Vitest's types refuse: a read-only array as a `toHaveProperty` path or as the items of `arrayContaining`. */
export type KitExpect = ExpectStatic & {
  (actual: unknown, message?: string): Assertion & WithPath<void> & {
    resolves: WithPath<Promise<void>>;
    rejects: WithPath<Promise<void>>;
  };
  arrayContaining: (items: ReadonlyArray<unknown>) => ReturnType<ExpectStatic["arrayContaining"]>;
};
