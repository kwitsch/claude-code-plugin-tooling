/* oxlint-disable typescript/no-unsafe-assignment, typescript/no-unsafe-call -- the plugin resolves only in the temp consumer project that run.sh creates, not in this repo */
import { claudeCodeMod } from "@kwitsch/vitest-plugin-claude-code-mod";
import type { ViteUserConfig } from "vitest/config";
import { defineConfig } from "vitest/config";

const config: ViteUserConfig = defineConfig({ plugins: [claudeCodeMod({ mod: "./src/register.ts" })] });

export default config;
