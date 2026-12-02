import { expect, it } from "vitest";
import { fixturePlugin, validatePlugin } from "./claude.js";

it.each([
  "mod-only",
  "script-only",
  "mod-and-script",
  "mcp-server",
  "bin-and-skill",
  "shared-bundle",
  "mcp-hook",
  "mcp-hook-converter",
])(
  "%s passes validate --strict",
  (name) => {
    const { status, report } = validatePlugin(fixturePlugin(name));

    expect({ status, manifest: report.manifest }).toMatchObject({ status: 0 });
  },
);
