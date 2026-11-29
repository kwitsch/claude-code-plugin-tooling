// Conformance fixture: one mod with the behaviours the claude-tests check, keyed by command and matcher.
let calls = 0;

/** The $.state value the count and peek commands share. */
const COUNT = { plugin: "vitest-plugin-claude-code-mod", key: "count" };

export function register(on, _options) {
  let tab = "one";
  on("tool.call", (_$, e, next) => {
    calls++;
    return next(e);
  });
  on("tool.call", { tool: "Broken" }, () => {
    throw new Error("conformance broke");
  });
  on("command.run", { command: "tally" }, () => ({
    text: `Claude has made ${calls} tool calls since this mod loaded`,
  }));
  on("command.run", { command: "origin" }, (_$, _e, next) => ({ text: JSON.stringify(next.origin) }));
  on("command.run", { command: "store" }, async ($) => {
    try {
      return { text: String(await $.store.get("k")) };
    } catch (err) {
      return { text: `rejected: ${err.message}` };
    }
  });
  on("command.run", { command: "save" }, async ($, e) => {
    try {
      await $.store.set("k", e.args);
      return { text: "saved" };
    } catch (err) {
      return { text: `rejected: ${err.message}` };
    }
  });
  // The engine wants a literal name in $.env.get, so each variable the tests read gets its own call.
  on("command.run", { command: "env" }, async ($, e) => ({
    text: String(e.args === "GREETING" ? await $.env.get("GREETING") : await $.env.get("CONFORMANCE")),
  }));
  on("command.run", { command: "count" }, async ($) => {
    const { value } = await $.state.get(COUNT);
    const count = Number(value ?? 0) + 1;
    await $.state.set(COUNT, count);
    return { text: String(count) };
  });
  on("command.run", { command: "peek" }, async ($) => ({ text: String((await $.state.get(COUNT)).value) }));
  on("command.run", { command: "countdown" }, ($, e) => {
    let left = Number(e.args);
    const timer = $.clock.every(1000, () => {
      left -= 1;
      if (left === 0) {
        timer.cancel();
        void $.ui.toast("Time is up");
      }
    });
    return {};
  });
  on("prompt.edit", { text: "budget" }, (_$, _e, next) => ({ text: JSON.stringify(next.budget), cursor: 0 }));
  on("prompt.edit", { text: "hang" }, () => new Promise(() => {}));
  on("prompt.edit", { text: "hang-caught" }, () => new Promise(() => {})).catch((_$, _e, next) => ({
    text: next.error.kind,
    cursor: 0,
  }));
  on("prompt.edit", { text: "catch-hang" }, () => {
    throw new Error("conformance broke");
  }).catch(() => new Promise(() => {}));
  on("ui.render", { component: "Pane", requestId: "conformance-tabs" }, async ($, e) => {
    const { Box, Text, Button } = $.ui.resolve(e);
    const count = Number((await $.store.get("count")) ?? 0);
    const press = (fn) => async () => {
      await fn();
      $.ui.invalidate("ui.render");
    };
    return Box({
      flexDirection: "column",
      children: [
        Button({ key: "tab-one", label: "One", onPress: press(() => (tab = "one")) }),
        Button({ key: "tab-two", label: "Two", onPress: press(() => (tab = "two")) }),
        ...(tab === "two"
          ? [
            Text({ children: [`Count: ${count}`] }),
            Button({ key: "more", label: "More", onPress: press(() => $.store.set("count", count + 1)) }),
          ]
          : [Text({ children: ["Hello"] })]),
      ],
    });
  });
  on("ui.render", { component: "Pane", requestId: "conformance-escape" }, ($, e) => {
    const { Text } = $.ui.resolve(e);
    return Text({ children: ["\u001b[31mred"] });
  });
}
