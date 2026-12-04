import { expect, it } from "vitest";
import { fixturePlugin, validatePlugin } from "./claude.js";

it.each(["mod-only", "mod-split", "script-only", "mcp-server", "mcp-hook"])("%s passes validate --strict", (name) => {
  const { status, report } = validatePlugin(fixturePlugin(name));

  expect({ status, manifest: report.manifest }).toMatchObject({ status: 0 });
});

it.each(["mod-and-script", "bin-and-skill", "shared-bundle"])(
  "%s has no manifest error or warning under validate --strict",
  (name) => {
    const { report } = validatePlugin(fixturePlugin(name));

    expect(report.manifest).toMatchObject({ errors: [], warnings: [] });
  },
);
