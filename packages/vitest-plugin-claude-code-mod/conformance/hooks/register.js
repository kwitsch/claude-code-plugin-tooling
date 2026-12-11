let calls = 0;

const COUNT = { plugin: "vitest-plugin-claude-code-mod", key: "count" };

const renders = { reads: 0, plain: 0 };

const nested = {};

const CONTROLS = "conformance-controls";

const FORWARDS = {
  "conformance-forward-null": (e) => ({ ...e, value: null }),
  "conformance-forward-undefined": (e) => ({ ...e, value: undefined }),
  "conformance-forward-missing": ({ value: _value, ...rest }) => rest,
  "conformance-forward-number": (e) => ({ ...e, value: 42 }),
  "conformance-forward-object": (e) => ({ ...e, value: { a: 1 } }),
  "conformance-forward-empty": (e) => ({ ...e, value: "" }),
};

function renderControls($, e) {
  const { Box, Button, Input, Select } = $.ui.resolve(e);

  return Box({
    flexDirection: "column",
    children: [
      Button({ key: "press-a", label: "A", onPress: () => $.store.set("pressed", "a") }),
      Button({ key: "press-b", label: "B", onPress: () => $.store.set("pressed", "b") }),
      Input({
        key: "name",
        value: "",
        onInput: (v) => $.store.set("changed", String(v)),
        onSubmit: (v) => $.store.set("submitted", String(v)),
      }),
      Select({
        key: "pick",
        value: "a",
        options: [{ value: "a", label: "A" }, { value: "b", label: "B" }],
        onSelect: (v) => $.store.set("picked", String(v)),
      }),
    ],
  });
}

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

  on("command.run", { command: "catch-replace" }, () => {
    throw new Error("conformance broke");
  }).catch(() => ({ text: "caught" }));

  on("command.run", { command: "catch-after-next" }, async (_$, _e, next) => {
    await next({ command: "catch-after-next", args: "" });

    throw new Error("conformance broke");
  }).catch((_, _e, next) => ({ text: `${next.error.kind} ${next.called}` }));

  on("command.run", { command: "self" }, async ($) => {
    const nested = await $.command.run({ command: "self" });

    return { text: `nested:${nested.text}` };
  });

  on("turn.complete", async ($) => {
    nested.plain = await $.command.run({ command: "plain" });
    nested.empty = await $.command.run({ command: "empty" });

    return { text: "nested" };
  });

  on("command.run", { command: "nested" }, () => ({ text: JSON.stringify(nested) }));

  on("command.run", { command: "store" }, async ($) => {
    try {
      return { text: String(await $.store.get("k")) };
    } catch (error) {
      return { text: `rejected: ${error.message}` };
    }
  });

  on("command.run", { command: "call-turn-complete" }, async ($) => {
    try {
      await $.turn.complete({ turnId: "t", reason: "answer", answer: "a", durationMs: 1, isAborted: false });

      return { text: "called" };
    } catch (error) {
      return { text: error.message };
    }
  });

  on("command.run", { command: "call-session-start" }, async ($) => {
    try {
      await $.session.start({ source: "startup", cwd: "/p", surface: "terminal", isInteractive: true });

      return { text: "called" };
    } catch (error) {
      return { text: error.message };
    }
  });

  on("command.run", { command: "call-session-end" }, async ($) => {
    try {
      await $.session.end({ reason: "other" });

      return { text: "called" };
    } catch (error) {
      return { text: error.message };
    }
  });

  on("command.run", { command: "save" }, async ($, e) => {
    try {
      await $.store.set("k", e.args);

      return { text: "saved" };
    } catch (error) {
      return { text: `rejected: ${error.message}` };
    }
  });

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

  on("command.run", { command: "state-bump" }, async ($) => {
    await $.state.set(COUNT, 100);

    return {};
  });

  on("command.run", { command: "renders" }, () => ({ text: JSON.stringify(renders) }));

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

  on("command.run", { command: "notify" }, async ($) => {
    await $.ui.notify("hello", { title: "T" });

    return {};
  });

  on("command.run", { command: "spawn" }, async ($) => ({
    text: JSON.stringify(await $.agent.spawn({ prompt: "p", description: "d", subagentType: "general-purpose" })),
  }));

  on("prompt.edit", { text: "budget" }, (_$, _e, next) => ({ text: JSON.stringify(next.budget), cursor: 0 }));

  on("prompt.edit", { text: "hang" }, () => new Promise(() => {}));

  on("prompt.edit", { text: "hang-caught" }, () => new Promise(() => {})).catch((_, _e, next) => ({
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

  on("ui.press", async ($, e, next) => {
    if (e.requestId !== CONTROLS) {
      return next(e);
    }

    await $.store.set("seen:press", JSON.stringify(e));

    return next(e);
  });

  on("ui.input", async ($, e, next) => {
    const forward = FORWARDS[e.requestId];

    if (e.requestId !== CONTROLS) {
      return next(forward ? forward(e) : e);
    }

    await $.store.set("seen:input", JSON.stringify(e));

    return next({ ...e, value: String(e.value).toUpperCase() });
  });

  on("ui.select", async ($, e, next) => {
    const forward = FORWARDS[e.requestId];

    if (e.requestId !== CONTROLS) {
      return next(forward ? forward(e) : e);
    }

    await $.store.set("seen:select", JSON.stringify(e));

    return next({ ...e, value: e.value === "a" ? "b" : e.value });
  });

  on("ui.render", { component: "Pane", requestId: CONTROLS }, renderControls);

  for (const requestId of Object.keys(FORWARDS)) {
    on("ui.render", { component: "Pane", requestId }, renderControls);
  }

  on("ui.render", { component: "Pane", requestId: "conformance-next" }, async (_$, e, next) => next(e));

  on("ui.render", { component: "Pane", requestId: "conformance-beneath" }, async ($, e, next) => {
    const { Box, Text } = $.ui.resolve(e);

    return Box({ children: [Text({ children: ["above"] }), await next(e)] });
  });

  on("ui.render", { component: "Pane", requestId: "conformance-own" }, ($, e) => {
    const { Box, Text } = $.ui.resolve(e);

    return Box({ children: [Text({ children: ["own"] })] });
  });

  on("ui.render", { component: "Pane", requestId: "conformance-discard" }, async ($, e, next) => {
    await next(e);

    const { Box, Text } = $.ui.resolve(e);

    return Box({ children: [Text({ children: ["discard"] })] });
  });

  on("ui.render", { component: "Pane", requestId: "conformance-redraw" }, ($, e) => {
    const { Box, Text } = $.ui.resolve(e);

    return Box({ children: [Text({ children: ["title=" + JSON.stringify(e.props?.title)] })] });
  });

  on("ui.render", { component: "Pane", requestId: "conformance-state-reads" }, async ($, e) => {
    renders.reads++;

    await $.state.get(COUNT);

    const { Text } = $.ui.resolve(e);

    return Text({ children: ["reads"] });
  });

  on("ui.render", { component: "Pane", requestId: "conformance-state-plain" }, ($, e) => {
    renders.plain++;

    const { Text } = $.ui.resolve(e);

    return Text({ children: ["plain"] });
  });
}
