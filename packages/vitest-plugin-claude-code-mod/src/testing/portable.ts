/* oxlint-disable quality/no-reflect-get, quality/no-reflect-apply, quality/no-unknown-returns, quality/no-known-value-widening, quality/no-object-parameters, typescript/no-unsafe-function-type, typescript/no-unsafe-return -- a transparent Proxy over vitest's assertion object forwards arbitrary properties and matcher results it does not own */
import { freeNames } from "@kwitsch/claude-code-plugin-core";
import { fileURLToPath } from "node:url";
import type { ExpectStatic } from "vitest";
import type { Plugin } from "./api-types.js";

/** The matchers the official kit documents; the only list of them in the package source. */
export const OFFICIAL_MATCHERS: ReadonlyArray<string> = [
  "toBe",
  "toEqual",
  "toStrictEqual",
  "toMatchObject",
  "toContain",
  "toContainEqual",
  "toHaveLength",
  "toHaveProperty",
  "toBeUndefined",
  "toBeDefined",
  "toBeNull",
  "toBeTruthy",
  "toBeFalsy",
  "toBeNaN",
  "toBeGreaterThan",
  "toBeGreaterThanOrEqual",
  "toBeLessThan",
  "toBeLessThanOrEqual",
  "toMatch",
  "toStartWith",
  "toEndWith",
  "toBeInstanceOf",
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

const CHAIN_WORDS: ReadonlySet<string> = new Set([
  "to",
  "be",
  "been",
  "is",
  "that",
  "which",
  "and",
  "has",
  "have",
  "with",
  "at",
  "of",
  "same",
  "but",
  "does",
  "still",
  "also",
  "not",
  "itself",
  "deep",
  "nested",
  "own",
  "ordered",
  "any",
  "all",
  ...PROMISE_MODIFIERS,
]);

const isAssertion = (value: object): boolean => {
  const flags: unknown = Reflect.get(value, "__flags");

  return typeof flags === "object" && flags !== null;
};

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
 * Wraps `expect` so that a matcher outside the ones the official kit documents, or a chai property assertion such as `.to.be.true`, is reported with the call site.
 *
 * @param base - The `expect` to wrap.
 * @param mode - `true` reports through `warn` and still runs the assertion; `"error"` throws instead. A chai property assertion runs before it is reported, so a failing one throws chai's own error first and the portable error appears only once it passes.
 * @param warn - Receives each report once per call site and matcher or chai property assertion.
 * @returns A Proxy of `base`; everything but the matcher calls and the chai property assertions (reported when the property is read) of an assertion passes through.
 */
export const portableExpect: (
  base: ExpectStatic,
  mode: true | "error",
  warn: (message: string) => void,
) => ExpectStatic = (base, mode, warn) => {
  const seen = new Set<string>();

  const report = (label: string, stack: string | undefined, frame = 2): void => {
    const message = `${
      locate(stack?.split("\n")[frame])
    }: portable: ${label} is not among the matchers the official kit documents (${OFFICIAL_MATCHERS.join(", ")})`;

    if (mode === "error") {
      throw new Error(message);
    }

    if (!seen.has(message)) {
      seen.add(message);

      warn(message);
    }
  };

  const wrapValue = (key: string, value: unknown, target: object): unknown => {
    if (key === "_obj" || key === "__flags") {
      return value;
    }

    if (typeof value === "object" && value !== null) {
      if (!CHAIN_WORDS.has(key) && isAssertion(value)) {
        // WARNING: frame 3 counts wrapValue and the get trap that called it
        report(key, new Error().stack, 3);
      }

      return wrap(value);
    }

    if (typeof value !== "function") {
      return value;
    }

    if (OFFICIAL.has(key)) {
      return (...args: Array<unknown>): unknown => run(value, target, args);
    }

    if (INLINE_SNAPSHOT.has(key)) {
      report(`${key}()`, new Error().stack, 3);

      return new Proxy(value, {
        get: (fn, prop) => (prop === "length" ? 0 : Reflect.get(fn, prop, fn)),
      }).bind(target);
    }

    return new Proxy(value, {
      apply(fn, _thisArg, args: Array<unknown>) {
        report(`${key}()`, new Error().stack);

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

const IMPORTED_BINDING = /^__vi(?:te_ssr)?_import_\d+__$/;

const GENERATED_NAME = /^__vi(?:te)?_/;

const usageLabel = (name: string): string => {
  if (IMPORTED_BINDING.test(name)) {
    return "an imported binding";
  }

  return GENERATED_NAME.test(name) ? "a name generated by Vitest's transform" : name;
};

/**
 * Checks each inline plugin's `register` for names it uses from outside its own source; `claude plugin test` serializes `register`, so such a name is not defined there.
 *
 * @param plugins - The test's inline plugins.
 * @param frame - The stack frame of the `test(...)` call.
 * @returns `reports`: one message per plugin that uses an outside name; `unchecked`: one message per plugin whose source could not be read.
 */
export const portablePlugins: (
  plugins: ReadonlyArray<Plugin>,
  frame: string | undefined,
) => { readonly reports: ReadonlyArray<string>; readonly unchecked: ReadonlyArray<string> } = (plugins, frame) => {
  const reports: Array<string> = [];
  const unchecked: Array<string> = [];

  for (const plugin of plugins) {
    const register: unknown = plugin.register;

    if (typeof register === "function") {
      const source = Function.prototype.toString.call(register);
      const names = freeNames(`(${source})`) ?? freeNames(`({${source}})`);
      const prefix = `${locate(frame)}: portable: inline plugin "${plugin.name}" register()`;

      if (names === undefined) {
        unchecked.push(`${prefix} was not checked: its source could not be read`);
      } else {
        const labelled = names.filter((name) => !(name in globalThis)).map((name) => [name, usageLabel(name)] as const);
        const uses = [
          ...labelled.filter(([name, label]) => name === label).map(([name]) => name),
          ...new Set(labelled.filter(([name, label]) => name !== label).map(([, label]) => label)),
        ];

        if (uses.length > 0) {
          reports.push(
            `${prefix} uses ${
              uses.join(", ")
            } from outside its own source, which claude plugin test does not provide because it serializes register`,
          );
        }
      }
    }
  }

  return { reports, unchecked };
};
