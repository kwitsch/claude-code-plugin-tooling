import { defineConfig, type ViteUserConfig } from "vitest/config";

// Explicit type: isolatedDeclarations cannot infer a default-export expression.
const config: ViteUserConfig = defineConfig({
  test: { include: ["src/**/*.test.ts"] },
});
export default config;
