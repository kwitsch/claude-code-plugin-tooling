import { defineConfig, type ViteUserConfig } from "vitest/config";
import { claudeCodeMod } from "./src/index.js";

// Explicit type: isolatedDeclarations cannot infer a default-export expression.
const config: ViteUserConfig = defineConfig({
  plugins: [claudeCodeMod({ mod: "conformance/hooks/register.js" })],
  test: { include: ["src/**/*.test.ts", "conformance/claude-tests/**/*.test.ts"] },
});
export default config;
