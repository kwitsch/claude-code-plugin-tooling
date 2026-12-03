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

describe("README client acts", () => {
  it("documents all 18 members and the no-Client deviation", async () => {
    const text = await readme();

    expect(text).toContain("all 18 members");

    expect(text).toContain("<act>: the drawing holds no Client");

    expect(text).toContain("a mounted drawing: <field>: expected ...");

    expect(text).not.toContain("Not implemented: the client acts");
  });
});
