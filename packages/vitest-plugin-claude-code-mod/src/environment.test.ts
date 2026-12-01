// @vitest-environment ./src/environment.ts
import { expect, test } from "vitest";
import environment from "./environment.js";

test("the claude-code-mod environment runs as ssr and keeps the Node globals", () => {
  expect(environment.name).toBe("claude-code-mod");
  expect(environment.viteEnvironment).toBe("ssr");
  expect(typeof globalThis.setTimeout).toBe("function");
});
