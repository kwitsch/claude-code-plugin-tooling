import type { Caller } from "../api-types.js";
import type { Hook } from "../hooks.js";
import { fits, selects } from "../match.js";
import type { Data } from "../payload.js";

export const chainOf = (
  hooks: ReadonlyArray<Hook>,
  stubs: ReadonlyArray<Hook>,
  event: string,
  e: Data,
  caller?: Caller,
): Array<Hook> => {
  const plugins = hooks.filter((h) => {
    if (!selects(h.event, event) || !fits(h.matcher, e)) {
      return false;
    }

    if (!caller) {
      return true;
    }

    if (h.idx > caller.idx) {
      return false;
    }

    return h.plugin !== caller.plugin
      || (caller.hook !== undefined && caller.active() && (caller.hook !== h || event === "command.run"));
  });

  return [...plugins, ...stubs.filter((h) => selects(h.event, event) && fits(h.matcher, e))];
};
