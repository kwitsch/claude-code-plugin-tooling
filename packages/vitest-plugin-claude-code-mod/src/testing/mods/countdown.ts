import type { RuntimeOn } from "../hooks.js";

export const register: (on: RuntimeOn) => void = (on) => {
  on("command.run", { command: "countdown" }, ($, e) => {
    let left = Number(e.args);

    const timer: { cancel: () => void } = $.clock.every(1000, () => {
      left -= 1;

      if (left === 0) {
        timer.cancel();

        void $.ui.toast("Time is up");
      }
    });

    return {};
  });
};
