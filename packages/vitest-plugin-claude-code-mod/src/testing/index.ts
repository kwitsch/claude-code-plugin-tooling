/* oxlint-disable landmines/max-exports-per-module -- the public `claude-code/testing` entry; its exports are the package API and cannot be split */
import type { Tier } from "claude-code";
import { pathToFileURL } from "node:url";
import { expect as vitestExpect, inject } from "vitest";
import { PROVIDED_KEY } from "../provided.js";
import type { Body, TestFn, TestOptions } from "./api-types.js";
import { createKit } from "./kit.js";
import { portableExpect, portablePlugins } from "./portable.js";

export { describe } from "vitest";

const portable = inject(PROVIDED_KEY)?.portable ?? false;

/** Vitest's own `expect`; with the plugin's `portable` option it also reports matchers not among the eight the official kit documents. */
export const expect: typeof vitestExpect = portable === false
  ? vitestExpect
  : portableExpect(vitestExpect, portable, (message) => {
    // oxlint-disable-next-line no-console -- portable mode reports through the test's console by design
    console.warn(message);
  });

export type { ProvidedOptions } from "../provided.js";

export { mock } from "./kit.js";

export type { EngineInterface as HookApi, Hook, HookFailure, Next, NextBudget, TargetTier, Tier } from "claude-code";

export type { On } from "./hooks.js";

export type { Body, Clock, FoundElement, Mock, Mounted, TestApi, TestFn, TestOptions } from "./api-types.js";

export type * as ClaudeCodeTesting from "claude-code/testing";

export type { HookError } from "./next.js";

const TIERS: ReadonlySet<Tier> = new Set<Tier>(["prepend", "user", "append", "builtin"]);
let current: { readonly tier: Tier; readonly file: string | undefined } | undefined;

const reportedPlugins = new Set<string>();

const warnOnce = (message: string): void => {
  if (!reportedPlugins.has(message)) {
    reportedPlugins.add(message);

    // oxlint-disable-next-line no-console -- portable mode reports through the test's console by design
    console.warn(message);
  }
};

/**
 * Sets the tier of the mod under test: call it once, at the top of the test file.
 *
 * @param name - prepend, user (the default), append or builtin.
 */
export const tier: (name: Tier) => void = (name) => {
  if (!TIERS.has(name)) {
    throw new Error(`tier: unknown tier "${String(name)}"`);
  }

  current = { tier: name, file: vitestExpect.getState().testPath };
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
    userConfig: provided.declared,
    tier: current?.file === vitestExpect.getState().testPath ? (current?.tier ?? "user") : "user",
  });

  if (typeof a === "function") {
    kit.test(name, a);
  } else if (b === undefined) {
    throw new TypeError("body is not a function");
  } else if (portable === false) {
    kit.test(name, a, b);
  } else {
    const frame = new Error().stack?.split("\n")[2];

    kit.test(name, a, ($, on) => {
      if (a.plugins !== undefined && a.plugins.length > 0) {
        const { reports, unchecked } = portablePlugins(a.plugins, frame);

        for (const message of unchecked) {
          warnOnce(message);
        }

        if (portable === "error" && reports.length > 0) {
          throw new Error(reports.join("\n"));
        }

        for (const message of reports) {
          warnOnce(message);
        }
      }

      return b($, on);
    });
  }
};
