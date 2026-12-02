import cloudflare from "@cloudflare/oxlint-config";
import landmines from "@interfere/landmines/configs/all.json" with { type: "json" };
import { defineConfig } from "oxlint";

export default defineConfig({
  extends: [cloudflare, landmines],
  env: cloudflare.env,
  plugins: ["typescript"],
  categories: { correctness: "error" },
  rules: { "typescript/no-explicit-any": "error", "landmines/package-scripts": "off" },
  overrides: [
    {
      files: ["packages/*/src/**", "e2e/**"],
      rules: { "landmines/no-explicit-return-types": "off" },
    },
  ],
  ignorePatterns: [
    ...(cloudflare.ignorePatterns ?? []),
    "**/dist",
    "fixtures/*/expected",
    "fixtures/*/plugin",
    "fixtures/*/src/hook-types.d.ts",
    "fixtures/*/src/hook-types.ts",
    ".claude/worktrees",
  ],
});
