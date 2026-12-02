/* oxlint-disable quality/no-reflect-get, quality/no-reflect-apply, quality/no-unknown-returns -- a transparent Proxy over vitest's assertion object forwards arbitrary properties and matcher results it does not own */
import { fileURLToPath } from "node:url";
import type { ExpectStatic } from "vitest";

/** The eight matchers the official kit documents; the only list of them in the package source. */
export const OFFICIAL_MATCHERS: ReadonlyArray<string> = [
  "toBe",
  "toEqual",
  "toMatch",
  "toMatchObject",
  "toContain",
  "toBeDefined",
  "toBeUndefined",
  "toThrow",
];

const SELF = import.meta.filename;

const OFFICIAL: ReadonlySet<string> = new Set(OFFICIAL_MATCHERS);

const FRAME_LOCATION = /^\s*at (?:.*? \()?(.+?):(\d+):\d+\)?$/;

const locate = (frame: string | undefined): string => {
  if (frame === undefined) {
    return "unknown location";
  }

  const match = FRAME_LOCATION.exec(frame);

  return match === null
    ? frame.trim()
    : `${match[1].startsWith("file://") ? fileURLToPath(match[1]) : match[1]}:${match[2]}`;
};

/**
 * Wraps `expect` so that a matcher outside the eight the official kit documents is reported with the call site.
 *
 * @param base - The `expect` to wrap.
 * @param mode - `true` reports through `warn` and still runs the matcher; `"error"` throws instead.
 * @param warn - Receives each report once per call site and matcher.
 * @returns A Proxy of `base`; everything but the matcher calls of an assertion passes through.
 */
export const portableExpect: (
  base: ExpectStatic,
  mode: true | "error",
  warn: (message: string) => void,
) => ExpectStatic = (base, mode, warn) => {
  const seen = new Set<string>();

  const wrap = <T extends object>(assertion: T): T =>
    new Proxy(assertion, {
      get(target, key) {
        const value: unknown = Reflect.get(target, key, target);

        if (typeof key !== "string") {
          return value;
        }

        if (typeof value === "object" && value !== null) {
          return wrap(value);
        }

        if (typeof value !== "function") {
          return value;
        }

        if (OFFICIAL.has(key)) {
          return (...args: Array<unknown>): unknown => {
            try {
              return Reflect.apply(value, target, args);
            } catch (error) {
              if (error instanceof Error && error.stack !== undefined) {
                error.stack = error.stack.split("\n").filter((line) => !line.includes(SELF)).join("\n");
              }

              throw error;
            }
          };
        }

        return (...args: Array<unknown>): unknown => {
          const location = locate(new Error().stack?.split("\n")[2]);

          const message =
            `${location}: portable: ${key}() is not among the eight matchers the official kit documents (${
              OFFICIAL_MATCHERS.join(", ")
            })`;

          if (mode === "error") {
            throw new Error(message);
          }

          if (!seen.has(message)) {
            seen.add(message);

            warn(message);
          }

          return Reflect.apply(value, target, args);
        };
      },
    });

  return new Proxy(base, {
    apply(target, _thisArg, args: Parameters<ExpectStatic>) {
      return wrap(target(...args));
    },
  });
};
