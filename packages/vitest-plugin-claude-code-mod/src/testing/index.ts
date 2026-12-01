/* oxlint-disable landmines/max-exports-per-module -- the public `claude-code/testing` entry; its exports are the package API and cannot be split */
import { pathToFileURL } from "node:url";
import { expect, inject } from "vitest";
import { PROVIDED_KEY } from "../provided.js";
import type { Body, TestFn, TestOptions, Tier } from "./kit.js";
import { createKit } from "./kit.js";

export { describe, expect } from "vitest";

export type { ProvidedOptions } from "../provided.js";

export { mock } from "./kit.js";

export type {
  Body,
  Clock,
  FoundElement,
  HookApi,
  HookError,
  Mock,
  Mounted,
  Next,
  NextBudget,
  On,
  TestApi,
  TestFn,
  TestOptions,
  Tier,
} from "./kit.js";

const TIERS: ReadonlySet<Tier> = new Set<Tier>(["prepend", "user", "append", "builtin"]);
let current: { readonly tier: Tier; readonly file: string | undefined } | undefined;

/**
 * Sets the tier of the mod under test: call it once, at the top of the test file.
 *
 * @param name - prepend, user (the default), append or builtin.
 */
export const tier: (name: Tier) => void = (name) => {
  if (!TIERS.has(name)) {
    throw new Error(`tier: unknown tier "${String(name)}"`);
  }

  current = { tier: name, file: expect.getState().testPath };
};

/**
 * One test: `test(name, [{ options, plugins, timeoutMs }], async ($, on) => ...)`.
 *
 * @param name - The test's name.
 * @param a - The body, or the test's options.
 * @param b - The body, after the options.
 */
export const test: TestFn = (name: string, a: TestOptions | Body, b?: Body) => {
  const provided = inject(PROVIDED_KEY);

  if (provided === undefined) {
    throw new Error("claude-code/testing: no mod configured; add claudeCodeMod({ mod }) to the Vitest plugins");
  }

  const kit = createKit({
    modules: provided.mods.map((p) => pathToFileURL(p)),
    plugin: provided.plugin,
    options: { ...provided.userConfig },
    tier: current?.file === expect.getState().testPath ? (current?.tier ?? "user") : "user",
  });

  if (typeof a === "function") {
    kit.test(name, a);
  } else if (b === undefined) {
    throw new TypeError("body is not a function");
  } else {
    kit.test(name, a, b);
  }
};
