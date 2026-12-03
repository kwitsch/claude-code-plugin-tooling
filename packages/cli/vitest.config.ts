import type { ViteUserConfig } from "vitest/config";
import { defineConfig } from "vitest/config";
import { coverage } from "../../vitest.coverage.js";

const config: ViteUserConfig = defineConfig({ test: { coverage } });

export default config;
