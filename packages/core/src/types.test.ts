import { expect, expectTypeOf, it } from "vitest";
import type { BuildEntry, IssueCode, PackageJson, PluginConfig, PluginManifest } from "./index.js";
import { ISSUE_CODES } from "./index.js";

const accepts = <T>(value: T) => value;

it("PluginManifest accepts the minimal manifest and rejects invalid ones", () => {
  expectTypeOf<{ name: "x" }>().toExtend<PluginManifest>();

  // @ts-expect-error -- name is required
  accepts<PluginManifest>({ version: "1.0.0" });

  // @ts-expect-error -- unknown fields are rejected
  accepts<PluginManifest>({ name: "x", unknownField: true });

  // @ts-expect-error -- an author needs a name
  accepts<PluginManifest>({ name: "x", author: { email: "a@b.c" } });

  // @ts-expect-error -- a manifest repository is a string
  accepts<PluginManifest>({ name: "x", repository: { url: "https://example.com" } });
});

it("PackageJson accepts author as string or object and extra fields", () => {
  expectTypeOf<{ author: "Jane" }>().toExtend<PackageJson>();

  expectTypeOf<{ author: { name: "Jane"; email: "j@example.com" } }>().toExtend<PackageJson>();

  expectTypeOf<{ name: "x"; private: true }>().toExtend<PackageJson>();
});

it("Issue codes are exactly ISSUE_CODES, unique and kebab-case", () => {
  expectTypeOf<IssueCode>().toEqualTypeOf<
    | "name-missing"
    | "name-invalid"
    | "name-reserved"
    | "author-invalid"
    | "homepage-invalid"
    | "repository-invalid"
    | "field-unknown"
    | "path-invalid"
    | "path-missing"
    | "template-invalid"
    | "entry-conflict"
    | "field-type"
    | "entry-unused"
    | "hook-input-invalid"
    | "hook-types-stale"
    | "hook-placeholder-unknown"
    | "hook-input-conflict"
    | "mod-invalid"
  >();

  expect(new Set(ISSUE_CODES).size).toBe(ISSUE_CODES.length);

  expect(ISSUE_CODES).toContain("hook-input-conflict");

  for (const code of ISSUE_CODES) {
    expect(code).toMatch(/^[a-z]+(-[a-z]+)*$/);
  }
});

it("PluginConfig accepts hooksTemplate, mcpTemplate, manifest, assets and scripts and rejects removed fields", () => {
  expectTypeOf<{
    hooksTemplate: "hooks.template.json";
    mcpTemplate: "mcp.template.json";
    manifest: { displayName: "Graphmind Helper" };
    assets: "assets";
  }>().toExtend<PluginConfig>();

  accepts<PluginConfig>({ mcpTemplate: "mcp.template.json" });

  accepts<PluginConfig>({ scripts: { bin: ["src/bin/doctor.ts"] } });

  accepts<PluginConfig>({ scripts: { skills: { dprint: ["src/skills/dprint/run-dprint.ts"] } } });

  accepts<PluginConfig>({ scripts: {} });

  // @ts-expect-error -- mod was removed
  accepts<PluginConfig>({ mod: "src/mods/register.ts" });

  // @ts-expect-error -- hooksTemplate is a single path
  accepts<PluginConfig>({ hooksTemplate: ["hooks.template.json"] });

  // @ts-expect-error -- mcpTemplate is a single path
  accepts<PluginConfig>({ mcpTemplate: ["mcp.template.json"] });

  // @ts-expect-error -- assets is a single path
  accepts<PluginConfig>({ assets: ["assets"] });

  // @ts-expect-error -- bin was moved into scripts
  accepts<PluginConfig>({ bin: "src/bin/doctor.ts" });

  // @ts-expect-error -- skillScripts was moved into scripts
  accepts<PluginConfig>({ skillScripts: { dprint: ["src/skills/dprint/run-dprint.ts"] } });

  // @ts-expect-error -- scripts has a fixed shape
  accepts<PluginConfig>({ scripts: { bin: "src/bin/doctor.ts" } });

  // @ts-expect-error -- scripts has a fixed shape
  accepts<PluginConfig>({ scripts: { skills: ["src/skills/dprint/run-dprint.ts"] } });
});

it("PluginConfig accepts bundles and files as string records and BuildEntry knows bundle", () => {
  expect(accepts<PluginConfig>({ bundles: { "lib/shared": "src/lib/shared/index.ts" } })).toHaveProperty("bundles");

  accepts<PluginConfig>({ files: { "mcp/main.wasm": "/deps/main.wasm", "lib/greeting.txt": "data/greeting.txt" } });

  // @ts-expect-error -- bundles is a record
  accepts<PluginConfig>({ bundles: ["src/lib/shared/index.ts"] });

  // @ts-expect-error -- files is a record
  accepts<PluginConfig>({ files: ["data/greeting.txt"] });

  accepts<BuildEntry>({ kind: "bundle", source: "src/lib/shared/index.ts", output: "lib/shared/index.mjs" });

  // @ts-expect-error -- vendor is not a build entry kind
  accepts<BuildEntry>({ kind: "vendor", source: "a.ts", output: "a.mjs" });
});
