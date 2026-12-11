import type { RuntimeOn } from "../hooks.js";

export const register: (on: RuntimeOn, options?: unknown) => void = (on, options) => {
  on("command.run", { command: "origin" }, (_$, _e, next) => ({ text: JSON.stringify(next.origin) }));

  on("command.run", { command: "options" }, () => ({ text: JSON.stringify(options) }));

  on("command.run", { command: "store" }, async ($) => {
    try {
      return { text: String(await $.store.get("k")) };
    } catch (error) {
      return { text: `rejected: ${error instanceof Error ? error.message : String(error)}` };
    }
  });

  on("command.run", { command: "env" }, async ($) => ({ text: String(await $.env.get("VAR")) }));

  on("command.run", { command: "now" }, async ($) => ({ text: String(await $.clock.now()) }));

  on("command.run", { command: "submit" }, async ($) => ({
    text: JSON.stringify(await $.prompt.submit({ text: "wake" })),
  }));

  on("command.run", { command: "unhandled" }, async ($) => ({ text: await $.store.get("k") }));

  on("command.run", { command: "call" }, async ($, e) => {
    const request: unknown = JSON.parse(String(e.args));

    if (
      typeof request !== "object" || request === null || !("event" in request) || typeof request.event !== "string"
      || !("input" in request)
    ) {
      throw new TypeError("call: args need { event, input }");
    }

    const [ns = "", name = ""] = request.event.split(".");

    try {
      return { text: JSON.stringify({ ok: await $[ns][name](request.input) }) };
    } catch (error) {
      return { text: JSON.stringify({ rejected: error instanceof Error ? error.message : String(error) }) };
    }
  });

  on("tool.call", () => {
    throw new Error("probe broke");
  });

  on("ui.close", { id: "p" }, async (_$, e, next) => {
    const r = await next(e);

    return { value: `probe saw ${JSON.stringify(r)} from ${String(e.id)}` };
  });
};
