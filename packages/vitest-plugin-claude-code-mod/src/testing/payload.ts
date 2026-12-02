/** An event's input, and the fields a matcher compares. */
// oxlint-disable-next-line quality/no-unsafe-dictionary-type -- hook payloads are arbitrary, untyped mod data (Data)
export type Data = Record<string, unknown>;

export const isData = (v: unknown): v is Data => typeof v === "object" && v !== null;

// oxlint-disable-next-line quality/no-unknown-returns -- hooks and mods API calls return arbitrary, untyped mod values
export const isCallable = (v: unknown): v is (...args: Array<unknown>) => unknown => typeof v === "function";

export const isAssertion = (err: unknown): boolean =>
  isData(err) && (err.name === "AssertionError" || err.matcherResult !== undefined);

export const message = (err: unknown): string => (err instanceof Error ? err.message : String(err));

export const answers = (k: string | symbol): k is string => typeof k === "string" && k !== "then";
