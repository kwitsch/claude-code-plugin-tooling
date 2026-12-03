import { readFile } from "node:fs/promises";
import { describe, expect, it } from "vitest";

const readme = async (): Promise<string> => readFile(new URL("../../README.md", import.meta.url), "utf8");

describe("README mounted handle", () => {
  it("documents keepsBeneath and the engine-node bottom of the ui.render chain", async () => {
    const text = await readme();

    expect(text).toContain(
      "keepsBeneath: this test has its own ui.render hook at this site, so look for what it drew with find",
    );

    expect(text).toContain("`select`, `keepsBeneath()`");

    expect(text).not.toContain("Not implemented: `keepsBeneath()`");

    expect(text).not.toContain("no implementation for ui.render");
  });
});

describe("README redraw and skipped ui.render hooks", () => {
  it("documents redraw, the skipped hook and the narrowed handle list", async () => {
    const text = await readme();

    expect(text).toContain("`keepsBeneath()`, `redraw()`");

    expect(text).toContain("a mounted drawing: props: expected record");

    expect(text).toContain("A failing `ui.render` hook is skipped");

    expect(text).toContain("the handle's `redraw` is scoped to its own site");

    expect(text).not.toContain("Not implemented: `redraw()`");
  });
});

describe("README engine-behaviour deviations", () => {
  it("states the verified .catch replacement and drops the unverified deviation", async () => {
    const text = await readme();

    expect(text).toContain(
      "A `.catch` handler's result replaces the failing hook's result, even when the hook had already called `next`; the answer beneath is discarded.",
    );

    expect(text).not.toContain("its exact semantics in the engine are unverified");
  });

  it("states where the test's stubs sit relative to core", async () => {
    const text = await readme();

    expect(text).toContain(
      "The test's stubs sit beneath `core`: `next.to(e, \"core\")` skips them, while a plain `next` still reaches them.",
    );
  });

  it("states the verified command.run re-entry refusal and its self-call", async () => {
    const text = await readme();

    expect(text).toContain("as in Claude Code 2.1.335");

    expect(text).toContain("a hook's call of its own `command.run` is refused too");
  });

  it("states the verified $.state redraw scope and drops the old deviation", async () => {
    const text = await readme();

    expect(text).toContain("A `$.state.set` redraws only the mounted sites whose `ui.render` hook read the value.");

    expect(text).not.toContain("not only those that read the value");
  });

  it("states the verified budget scope and drops the old unmetered sentence", async () => {
    const text = await readme();

    expect(text).not.toContain(
      "The test's own stubs and streaming hooks (`turn.step`, `process.spawn`) run without a budget",
    );

    expect(text).toContain(
      "A streaming hook (`turn.step`, `process.spawn`) reports its budget in `next.budget`, but the kit neither counts it down nor enforces it.",
    );
  });

  it("states both budget report forms and the escape-sequence deviation", async () => {
    const text = await readme();

    expect(text).toContain("`<plugin>'s <event> hook was skipped: <plugin>: exceeded <n>ms budget`");

    expect(text).toContain("`<plugin>'s <event> hook: <plugin>: exceeded <n>ms budget`");

    expect(text).toContain("a text child holds a control character (an escape sequence)");

    expect(text).not.toContain("exceeded its <n> ms budget");
  });

  it("states that the throw report line is the kit's own wording", async () => {
    const text = await readme();

    expect(text).toContain("A hook that throws is reported as `in <plugin>'s <event> hook: <message>`");
  });
});

describe("README client acts", () => {
  it("documents all 18 members and the no-Client deviation", async () => {
    const text = await readme();

    expect(text).toContain("all 18 members");

    expect(text).toContain("<act>: the drawing holds no Client");

    expect(text).toContain("a mounted drawing: <field>: expected ...");

    expect(text).not.toContain("Not implemented: the client acts");
  });
});
