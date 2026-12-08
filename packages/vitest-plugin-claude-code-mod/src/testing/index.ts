/* oxlint-disable landmines/max-exports-per-module -- the public `claude-code/testing` entry; its exports are the package API and cannot be split */
import type { mock as officialMock, test as officialTest } from "claude-code/testing";
import { pathToFileURL } from "node:url";
import { expect as vitestExpect, inject } from "vitest";
import { PROVIDED_KEY } from "../provided.js";
import type { KitExpect } from "./matchers.js";
import "./matchers.js";
import type { Body, TestFn, TestOptions } from "./api-types.js";
import { createKit, mock as kitMock } from "./kit.js";
import type { Tier } from "./next.js";
import { portableExpect, portablePlugins } from "./portable.js";

export { describe } from "vitest";

const portable = inject(PROVIDED_KEY)?.portable ?? false;

/** Vitest's own `expect`; with the plugin's `portable` option it also reports matchers not among the ones the official kit documents. */
// oxlint-disable-next-line typescript/no-unsafe-type-assertion -- Vitest's runtime accepts the read-only path that its types refuse
export const expect: KitExpect = (portable === false
  ? vitestExpect
  : portableExpect(vitestExpect, portable, (message) => {
    // oxlint-disable-next-line no-console -- portable mode reports through the test's console by design
    console.warn(message);
  })) as never;

export type { ProvidedOptions } from "../provided.js";

/** The mock kit, typed as the official `claude-code/testing` declares it. */
// oxlint-disable-next-line typescript/no-unsafe-type-assertion -- the kit's looser mock is published under the official type
export const mock: typeof officialMock = kitMock as never;

export type * from "claude-code/testing";

export type {
  EngineInterface as HookApi,
  Hook,
  HookFailure as HookError,
  Next,
  NextBudget,
  On,
  TargetTier,
  Tier,
} from "claude-code";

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

const kitTest: TestFn = (name: string, a: TestOptions | Body, b?: Body) => {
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

/** One test: `test(name, [{ options, plugins, timeoutMs }], async ($, on) => ...)`, typed as the official `claude-code/testing` declares it. */
// oxlint-disable-next-line typescript/no-unsafe-type-assertion -- the kit's looser test is published under the official type
export const test: typeof officialTest = kitTest as never;
