/* oxlint-disable quality/no-unknown-returns, quality/no-known-value-widening -- the kit routes arbitrary, untyped hook payloads (`Data`, `unknown`) between mods and tests */
import type { Site } from "../api-types.js";
import type { Data } from "../payload.js";

/** The state the engine itself answers the bottom of every chain from: mounted sites, which sites read which state key, the engine node refs, and the state store. */
export abstract class EngineBottom {
  mounts: Set<Site> = new Set();
  readers: Map<string, Set<Site>> = new Map();
  forget(site: Site): void {
    for (const set of this.readers.values()) {
      set.delete(site);
    }
  }

  engineRefs: Set<number> = new Set();
  state: Map<string, { value: unknown; version: number }> = new Map();

  bottom(event: string, e: Data, site?: Site): unknown {
    if (event === "ui.invalidate") {
      for (const m of this.mounts) {
        if (e.event === "ui.render") {
          m.redraw();
        }
      }

      return { value: undefined };
    }

    if (event === "session.append") {
      return { value: { message: e.message, uuid: e.uuid } };
    }

    if (event === "state.get" || event === "state.set") {
      const key = JSON.stringify([e.plugin, e.key, e.id ?? null]);
      const now = this.state.get(key) ?? { value: undefined, version: 0 };

      if (event === "state.get") {
        if (site) {
          const set = this.readers.get(key) ?? new Set<Site>();

          set.add(site);

          this.readers.set(key, set);
        }

        return { value: { ...now } };
      }

      if (e.ifVersion !== undefined && e.ifVersion !== now.version) {
        return { value: { isSet: false, version: now.version } };
      }

      this.state.set(key, { value: e.value, version: now.version + 1 });

      for (const m of this.readers.get(key) ?? []) {
        m.redraw();
      }

      return { value: { isSet: true, version: now.version + 1 } };
    }

    if (event === "ui.render") {
      const ref = this.engineRefs.size;

      this.engineRefs.add(ref);

      return { type: "engine", ref };
    }

    throw new Error(`no implementation for ${event}`);
  }
}
