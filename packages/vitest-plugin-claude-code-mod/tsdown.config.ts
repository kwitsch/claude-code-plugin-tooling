import { defineConfig } from "tsdown";

const config: ReturnType<typeof defineConfig> = defineConfig({
  entry: { index: "src/index.ts", testing: "src/testing/index.ts", environment: "src/environment.ts" },
  dts: true,
});

export default config;
