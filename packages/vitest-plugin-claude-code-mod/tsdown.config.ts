import { defineConfig } from "tsdown";

const config: ReturnType<typeof defineConfig> = defineConfig({
  entry: {
    index: "src/index.ts",
    testing: "src/testing/index.ts",
    atoms: "src/testing/atoms.ts",
    environment: "src/environment.ts",
  },
  dts: true,
  copy: { from: "../../types/claude-code.d.ts", to: "dist" },
  banner: ({ fileName }) =>
    fileName === "testing.d.mts" ? { dts: "/// <reference path=\"./claude-code.d.ts\" />" } : undefined,
  deps: { dts: { neverBundle: ["claude-code", "claude-code/testing"] } },
});

export default config;
