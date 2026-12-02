import { types } from "node:util";
import type { HookFn } from "./hooks.js";
import type { Data } from "./payload.js";
import { isData } from "./payload.js";

const freeze = (o: unknown): void => {
  if (isData(o) && !Object.isFrozen(o)) {
    Object.freeze(o);

    for (const k of Object.keys(o)) {
      freeze(o[k]);
    }
  }
};

const cloned = <T>(v: T) => {
  try {
    return structuredClone(v);
  } catch {
    return v;
  }
};

export const frozen = <T>(v: T): T => {
  const c = cloned(v);

  freeze(c);

  return c;
};

export const reTest = (re: RegExp, s: string): boolean => {
  re.lastIndex = 0;

  return re.test(s);
};

const reTestable = (re: RegExp, v: unknown) =>
  (typeof v === "string" || typeof v === "number" || typeof v === "boolean" || typeof v === "bigint" || v === null)
  && reTest(re, String(v));

export const fits = (matcher: Data | undefined, e: unknown): boolean =>
  matcher === undefined || Object.entries(matcher).every(([k, m]) => {
    const v = isData(e) ? e[k] : undefined;

    if (types.isRegExp(m)) {
      return v !== undefined && reTestable(m, v);
    }

    if (Array.isArray(m)) {
      return m.includes(v);
    }

    return isData(m) ? isData(v) && fits(m, v) : v === m;
  });

export const selects = (pattern: string, event: string): boolean =>
  pattern === event || pattern === "*" || (pattern.endsWith(".*") && event.startsWith(pattern.slice(0, -1)));

export const parseOn = (event: string, a: HookFn | Data, b?: HookFn): { fn: HookFn; matcher: Data | undefined } => {
  const fn = b ?? a;

  if (typeof fn !== "function") {
    throw new TypeError(`on("${event}"): no hook function`);
  }

  // oxlint-disable-next-line quality/no-known-value-widening -- the value is kit state typed for every later caller, not its initial literal
  return { fn, matcher: b === undefined || typeof a === "function" ? undefined : a };
};
