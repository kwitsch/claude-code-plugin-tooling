import { defineConfig } from "tsdown";

const config: ReturnType<typeof defineConfig> = defineConfig({
  entry: { testing: "src/testing/index.ts" },
  dts: true,
});
export default config;
