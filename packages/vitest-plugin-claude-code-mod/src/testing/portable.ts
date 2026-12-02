/* oxlint-disable quality/no-reflect-get, quality/no-reflect-apply, quality/no-unknown-returns, quality/no-known-value-widening, quality/no-object-parameters, typescript/no-unsafe-function-type, typescript/no-unsafe-return -- a transparent Proxy over vitest's assertion object forwards arbitrary properties and matcher results it does not own */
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

const SELF = import.meta.filename.replaceAll("\\", "/");

const SELF_URL = import.meta.url;

const isOwnFrame = (line: string): boolean => line.includes(SELF) || line.includes(SELF_URL);

const OFFICIAL: ReadonlySet<string> = new Set(OFFICIAL_MATCHERS);

const INLINE_SNAPSHOT: ReadonlySet<string> = new Set(["toMatchInlineSnapshot", "toThrowErrorMatchingInlineSnapshot"]);

const FRAME_LOCATION = /^\s*at (?:.*? \((.+?):(\d+):\d+\)|(.+?):(\d+):\d+)$/;

const stripOwnFrames = (error: Error): void => {
  if (error.stack !== undefined) {
    error.stack = error.stack.split("\n").filter((line) => !isOwnFrame(line)).join("\n");
  }
};

const run = (fn: Function, target: unknown, args: Array<unknown>): unknown => {
  try {
    return Reflect.apply(fn, target, args);
  } catch (error) {
    if (error instanceof Error) {
      stripOwnFrames(error);
    }

    throw error;
  }
};

const PROMISE_MODIFIERS: ReadonlySet<string> = new Set(["resolves", "rejects"]);

const stripFlaggedErrorFrames = (assertion: object): void => {
  const flags: unknown = Reflect.get(assertion, "__flags");

  if (typeof flags !== "object" || flags === null) {
    return;
  }

  const error: unknown = Reflect.get(flags, "error");

  if (error instanceof Error && error.stack !== undefined) {
    const lines = error.stack.split("\n");

    error.stack = lines.filter((line, index) =>
      !isOwnFrame(line) && !(line.includes("Reflect.get (<anonymous>)") && isOwnFrame(lines[index + 1] ?? ""))
    ).join("\n");
  }
};

export const locate: (frame: string | undefined) => string = (frame) => {
  if (frame === undefined) {
    return "unknown location";
  }

  const match = FRAME_LOCATION.exec(frame);

  if (match === null) {
    return frame.trim();
  }

  const path = match[1] ?? match[3] ?? "";

  return `${path.startsWith("file://") ? fileURLToPath(path) : path}:${match[2] ?? match[4]}`;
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

  const report = (key: string, stack: string | undefined, frame = 2): void => {
    const message = `${
      locate(stack?.split("\n")[frame])
    }: portable: ${key}() is not among the eight matchers the official kit documents (${OFFICIAL_MATCHERS.join(", ")})`;

    if (mode === "error") {
      throw new Error(message);
    }

    if (!seen.has(message)) {
      seen.add(message);

      warn(message);
    }
  };

  const wrapValue = (key: string, value: unknown, target: object): unknown => {
    if (typeof value === "object" && value !== null) {
      return wrap(value);
    }

    if (typeof value !== "function") {
      return value;
    }

    if (OFFICIAL.has(key)) {
      return (...args: Array<unknown>): unknown => run(value, target, args);
    }

    if (INLINE_SNAPSHOT.has(key)) {
      report(key, new Error().stack, 3);

      return new Proxy(value, {
        get: (fn, prop) => (prop === "length" ? 0 : Reflect.get(fn, prop, fn)),
      }).bind(target);
    }

    return new Proxy(value, {
      apply(fn, _thisArg, args: Array<unknown>) {
        report(key, new Error().stack);

        return run(fn, target, args);
      },
      get(fn, prop) {
        const inner: unknown = Reflect.get(fn, prop, fn);

        return typeof prop === "string" ? wrapValue(prop, inner, fn) : inner;
      },
    });
  };

  const wrap = <T extends object>(assertion: T): T =>
    new Proxy(assertion, {
      get(target, key) {
        const value: unknown = Reflect.get(target, key, target);

        if (typeof key === "string" && PROMISE_MODIFIERS.has(key) && typeof value === "object" && value !== null) {
          stripFlaggedErrorFrames(value);
        }

        return typeof key === "string" ? wrapValue(key, value, target) : value;
      },
    });

  return new Proxy(base, {
    apply(target, _thisArg, args: Parameters<ExpectStatic>) {
      return wrap(target(...args));
    },
  });
};
