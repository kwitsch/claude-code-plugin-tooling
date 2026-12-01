import type { Environment } from "vitest/runtime";

const environment: Environment = {
  name: "claude-code-mod",
  viteEnvironment: "ssr",
  setup(_global, _options) {
    return { teardown() {} };
  },
};

export default environment;
