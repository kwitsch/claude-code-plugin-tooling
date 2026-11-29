import { fileURLToPath } from "node:url";
import { defineConfig, type ViteUserConfig } from "vitest/config";

// shortcut: hand-wired alias and provide until the package's own Vite plugin replaces them
const config: ViteUserConfig = defineConfig({
  resolve: {
    alias: [{
      find: /^claude-code\/testing$/,
      replacement: fileURLToPath(new URL("./src/testing/index.ts", import.meta.url)),
    }],
  },
  test: {
    include: ["src/**/*.test.ts", "conformance/claude-tests/**/*.test.ts"],
    provide: {
      claudeCodeMod: {
        plugin: "vitest-plugin-claude-code-mod",
        mods: [fileURLToPath(new URL("./conformance/hooks/register.js", import.meta.url))],
        userConfig: {},
      },
    },
  },
});
export default config;
