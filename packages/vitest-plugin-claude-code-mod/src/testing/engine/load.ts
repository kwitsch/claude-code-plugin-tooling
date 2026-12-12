import { vi } from "vitest";
import type { EngineConfig, Plugin } from "../api-types.js";
import type { Hook, HookFn } from "../hooks.js";
import { parseOn } from "../match.js";
import type { Tier } from "../next.js";
import type { Data } from "../payload.js";
import { isCallable, isData } from "../payload.js";
import { TIERS } from "../tables.js";

let loads = 0;

export const loadModules = async (cfg: EngineConfig, hooks: Array<Hook>): Promise<void> => {
  const registers: Array<Plugin["register"]> = [];

  vi.resetModules();

  for (const url of cfg.modules) {
    const mod: unknown = await import(`${url.href}${url.search ? "&" : "?"}claude-code-mod=${loads++}`);

    const register = isData(mod) ? mod.register : undefined;

    if (!isCallable(register)) {
      throw new Error(`${url.href}: exports no register function`);
    }

    registers.push(register);
  }

  const tier = cfg.tier ?? "user";

  const list: Array<{ name: string; tier: Tier; register: Plugin["register"]; options: unknown }> = [
    {
      name: cfg.plugin,
      tier,
      register: (on, o) => registers.forEach((r) => r(on, o)),
      options: cfg.options,
    },
    ...(cfg.plugins ?? []).map((p) => ({ ...p, tier: p.tier ?? "user", options: {} })),
  ];

  list.sort((x, y) => TIERS.indexOf(x.tier) - TIERS.indexOf(y.tier));

  list.forEach((p, idx) => {
    const bare = new Set<string>();

    p.register((event: string, a: HookFn | Data, b?: HookFn) => {
      const { fn, matcher } = parseOn(event, a, b);

      if (matcher === undefined) {
        if (bare.has(event)) {
          throw new Error(`${p.name}: ${event} registered twice without a matcher`);
        }

        bare.add(event);
      }

      const hook: Hook = { plugin: p.name, tier: p.tier, idx, event, matcher, fn };

      hooks.push(hook);

      return { catch: (handler) => void (hook.catcher = handler) };
    }, p.options ?? {});
  });
};
