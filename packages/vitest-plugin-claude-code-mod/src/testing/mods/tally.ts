import type { RuntimeOn } from "../hooks.js";

let count = 0;

export const register: (on: RuntimeOn) => void = (on) => {
  on("tool.call", (_$, e, next) => {
    count++;

    return next(e);
  });

  on("command.run", { command: "tally" }, () => ({
    text: `Claude has made ${count} tool calls since this mod loaded`,
  }));
};
