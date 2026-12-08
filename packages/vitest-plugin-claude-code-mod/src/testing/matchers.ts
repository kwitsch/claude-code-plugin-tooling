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
