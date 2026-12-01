import type { ViteUserConfig } from "vitest/config";
import { defineConfig } from "vitest/config";
import { claudeCodeMod } from "./src/index.js";

const config: ViteUserConfig = defineConfig({
  plugins: [claudeCodeMod({ mod: "conformance/hooks/register.js" })],
  test: { include: ["src/**/*.test.ts"] },
});

export default config;
