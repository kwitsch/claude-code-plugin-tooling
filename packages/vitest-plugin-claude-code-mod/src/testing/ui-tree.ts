/* oxlint-disable landmines/max-exports-per-module -- helpers of the UI tree and payload handling, one export per helper */
/* oxlint-disable quality/no-unknown-returns, quality/no-known-value-widening  -- the kit routes arbitrary, untyped hook payloads (`Data`, `unknown`) between mods and tests, and builds its `$` and `next` objects from Proxies and Object.assign */
import { types } from "node:util";
import type { FoundElement, Query } from "./api-types.js";
import type { UiElement } from "./hooks.js";
import { reTest } from "./match.js";
import type { Data } from "./payload.js";
import { answers, isCallable, isData } from "./payload.js";
import { POSITIONAL } from "./tables.js";

export const hasEscape = (n: unknown): boolean =>
  typeof n === "string"
    ? n.includes("\u001b")
    : Array.isArray(n)
    ? n.some(hasEscape)
    : isData(n)
    ? Object.values(n).some(hasEscape)
    : false;

export const textOf = (n: unknown): string => {
  const children: Array<unknown> = isData(n) && Array.isArray(n.children) ? n.children : [];

  return children.map((c) => (typeof c === "string" || typeof c === "number" ? String(c) : isData(c) ? textOf(c) : ""))
    .join("");
};

export const isElement = (n: unknown): n is UiElement => isData(n) && typeof n.type === "string";

export const nodes = (n: unknown, out: Array<UiElement> = []): Array<UiElement> => {
  if (Array.isArray(n)) {
    for (const c of n) {
      nodes(c, out);
    }
  } else if (isElement(n)) {
    out.push(n);

    nodes(n.children ?? [], out);
  }

  return out;
};

export const matches = (n: UiElement, q: Query): boolean =>
  (q.type === undefined || n.type === q.type) && (q.key === undefined || n.props?.key === q.key)
  && (q.text === undefined || (types.isRegExp(q.text) ? reTest(q.text, textOf(n)) : textOf(n).includes(q.text)));

export const found = (n: UiElement): FoundElement => ({
  type: n.type,
  key: typeof n.props?.key === "string" ? n.props.key : undefined,
  props: Object.fromEntries(Object.entries(n.props ?? {}).filter(([, v]) => !isCallable(v))),
  text: textOf(n),
  children: n.children,
});

export const handle = (n: UiElement, name: string, ...args: Array<unknown>): unknown => {
  const f = n.props[name];

  return isCallable(f) ? f(...args) : undefined;
};

export const elements = new Proxy(
  {},
  {
    get: (_, type) =>
      answers(type)
        ? (props: Data = {}) => {
          const { children, ...rest } = props;

          return {
            type,
            props: rest,
            children: children === undefined ? [] : [children].flat(Infinity) as Array<unknown>,
          };
        }
        : undefined,
  },
) as Record<string, (props?: Data) => UiElement>;

export const inputOf = (event: string, args: Array<unknown>): Data => {
  const names = POSITIONAL[event];

  if (!names) {
    const first = args[0] ?? {};

    return isData(first) ? first : {};
  }

  const out: Data = {};

  names.forEach((
    n,
    i,
  ) => (n === "..." ? Object.assign(out, args[i]) : args[i] !== undefined && (out[n] = args[i])));

  return out;
};

export const forwarded = (f: Data | undefined, fallback: unknown): unknown => {
  const value = f?.["value"];

  return typeof value === "string" ? value : fallback;
};
