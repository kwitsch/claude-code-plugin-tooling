/* oxlint-disable quality/no-unknown-returns, quality/no-known-value-widening, typescript/no-unsafe-type-assertion -- the kit routes arbitrary, untyped hook payloads (`Data`, `unknown`) between mods and tests, and builds its `$` and `next` objects from Proxies and Object.assign */
import { runAct } from "../acts.js";
import type { Caller, Mounted, Site, TestApi } from "../api-types.js";
import { argError } from "../arg-rules.js";
import type { Hook, RuntimeHookApi, UiElement } from "../hooks.js";
import type { Meter } from "../meter.js";
import type { Data } from "../payload.js";
import { answers, isData, message } from "../payload.js";
import { ENGINE, NOT_CALLABLE, OPS, OWN_SHAPE, STORE_LIMIT, STREAMING, SURFACES } from "../tables.js";
import { elements, forwarded, found, handle, hasEscape, inputOf, matches, nodes } from "../ui-tree.js";
import { EngineCore } from "./core.js";

const answered = async function*(
  stream: AsyncGenerator<unknown, unknown>,
  refuse: (reason: unknown) => Error,
): AsyncGenerator<unknown, unknown> {
  const r = yield* stream;

  if (isData(r) && r.deny !== undefined) {
    throw refuse(r.deny);
  }

  return isData(r) && "value" in r ? (r.value ?? undefined) : r;
};

export class Engine extends EngineCore {
  engine(): TestApi {
    const fire = (event: string, input: Data) => {
      if (STREAMING.has(event)) {
        return async function*(this: Engine) {
          await this.load();

          return yield* this.dispatch(event, input, { origin: ENGINE }) as AsyncGenerator<unknown, unknown>;
        }.call(this);
      }

      return this.load().then(() => this.dispatch(event, input, { origin: ENGINE }));
    };

    return new Proxy(
      {},
      {
        get: (_, ns) =>
          !answers(ns) ? undefined : new Proxy(
            {},
            {
              get: (_2, v) => {
                if (!answers(v)) {
                  return undefined;
                }

                if (ns === "ui" && v === "mount") {
                  return (e: Data) => this.load().then(() => this.mount(e));
                }

                if (ns === "ui" && v === "press") {
                  return (t: { plugin: string; requestId?: string; key: string }) =>
                    this.load().then(() => this.control("ui.press", t, "Button", (b) => handle(b, "onPress")));
                }

                const event = `${String(ns)}.${String(v)}`;

                if (OPS.has(event)) {
                  return undefined;
                }

                return (input: Data = {}) => fire(event, input);
              },
            },
          ),
      },
    ) as TestApi;
  }

  api(
    hook: Hook,
    path: ReadonlyArray<Hook>,
    events: ReadonlyArray<string>,
    meter: () => Meter,
    site?: Site,
  ): { $: RuntimeHookApi; end: () => boolean } {
    let running = true;
    const caller: Caller = { plugin: hook.plugin, idx: hook.idx, hook, path, events, active: () => running, site };
    const origin = Object.freeze({ plugin: hook.plugin, tier: hook.tier });

    const held = (): boolean => running && events.includes("command.run");

    const check = (event: string, args: ReadonlyArray<unknown>): void => {
      const bad = argError(event, args, hook.plugin, held());

      if (bad !== undefined) {
        throw new Error(bad);
      }
    };

    const call = async (event: string, input: Data, signal?: AbortSignal, args?: ReadonlyArray<unknown>) => {
      await this.load();

      if (args) {
        check(event, args);
      }

      const refuse = (reason: unknown) => new Error(`${hook.plugin}: $.${event}: ${message(reason)}`);

      if (event === "store.set") {
        const size = (JSON.stringify(input.value) ?? "").length;

        if (size > STORE_LIMIT) {
          throw refuse(`the value is ${size} characters, over the ${STORE_LIMIT} limit`);
        }
      }

      const sent = this.dispatch(event, input, { origin, caller, signal });

      if (STREAMING.has(event)) {
        return sent;
      }

      const r: unknown = await sent;

      if (event === "agent.spawn" && isData(r) && r.deny === undefined && isData(r.result)) {
        return { model: r.model, agentId: r.result.agentId };
      }

      if (OWN_SHAPE.has(event)) {
        return r;
      }

      if (r && typeof r === "object" && "deny" in r && r.deny !== undefined) {
        if (event === "command.run") {
          return {};
        }

        throw refuse(r.deny);
      }

      if (r && typeof r === "object" && "value" in r) {
        return r.value;
      }

      if (event === "command.run" && r && typeof r === "object") {
        return r;
      }

      const err = new Error(`${event}: returned neither { value } nor { deny }`);

      this.fatal.push(err);

      throw err;
    };

    const timer = (event: string, ms: number, fn: () => unknown, repeat: boolean) => {
      const ctl = new AbortController();

      (async () => {
        do {
          await call(event, { ms }, ctl.signal);

          if (ctl.signal.aborted) {
            return;
          }

          try {
            await fn();
          } catch (error) {
            if (ctl.signal.aborted) {
              return;
            }

            this.report(hook, error);
          }
        } while (repeat);
      })().catch((error: unknown) => ctl.signal.aborted || this.report(hook, error));

      return { cancel: () => ctl.abort() };
    };

    const $ = new Proxy(
      {},
      {
        get: (_, ns) =>
          !answers(ns) ? undefined : new Proxy(
            {},
            {
              get: (_2, v) => {
                if (!answers(v)) {
                  return undefined;
                }

                const event = `${String(ns)}.${String(v)}`;

                if (NOT_CALLABLE.has(event)) {
                  return undefined;
                }

                if (event === "ui.resolve") {
                  return () => elements;
                }

                if (event === "clock.every") {
                  return (ms: number, fn: () => unknown) => {
                    try {
                      check(event, [ms, fn]);
                    } catch (error) {
                      this.reported.push(
                        `in ${hook.plugin}'s ${hook.event} hook: $.${event} rejected: ${message(error)}`,
                      );

                      throw error;
                    }

                    return timer(event, ms, fn, true);
                  };
                }

                if (event === "clock.after") {
                  return (ms: number, fn: () => unknown) => {
                    try {
                      check(event, [ms, fn]);
                    } catch (error) {
                      this.reported.push(
                        `in ${hook.plugin}'s ${hook.event} hook: $.${event} rejected: ${message(error)}`,
                      );

                      throw error;
                    }

                    return timer(event, ms, fn, false);
                  };
                }

                if (event === "ui.invalidate" || event === "ui.log") {
                  return (...args: Array<unknown>) =>
                    void call(event, inputOf(event, args)).catch((error: unknown) => this.report(hook, error));
                }

                if (STREAMING.has(event)) {
                  return (...args: Array<unknown>) => {
                    const stream = async function*(this: Engine) {
                      await this.load();

                      return yield* this.dispatch(event, inputOf(event, args), { origin, caller }) as AsyncGenerator<
                        unknown,
                        unknown
                      >;
                    }.call(this);

                    return event === "process.spawn"
                      ? answered(stream, (reason) => new Error(`${hook.plugin}: $.${event}: ${message(reason)}`))
                      : stream;
                  };
                }

                return (...args: Array<unknown>) => {
                  const sent = call(event, inputOf(event, args), undefined, args);
                  const p = event === "clock.sleep" ? sent : meter().held(sent);

                  p.catch((error: unknown) =>
                    this.reported.push(`in ${hook.plugin}'s ${hook.event} hook: $.${event} rejected: ${message(error)}`)
                  );

                  return p;
                };
              },
            },
          ),
      },
    ) as RuntimeHookApi;

    return { $, end: (): boolean => (running = false) };
  }

  async mount(e: Data): Promise<Mounted> {
    if (typeof e.surface !== "string" || !SURFACES.includes(e.surface)) {
      throw new Error(`$.ui.mount: surface must be one of ${SURFACES.join(", ")}`);
    }

    const surface = e.surface;
    const site: Site = {
      e: e.props === undefined ? { ...e, props: {} } : e,
      tree: undefined,
      drawing: Promise.resolve(),
      mounted: true,
      unmounting: false,
      redraw: () => undefined,
    };

    const render = async () => {
      if (!site.mounted) {
        return;
      }

      this.activity++;

      this.forget(site);

      const tree = await this.dispatch("ui.render", site.e, { origin: ENGINE, site });

      if (hasEscape(tree)) {
        throw new Error(
          `${
            typeof site.e.plugin === "string" ? site.e.plugin : this.cfg.plugin
          }'s ui.render hook drew an escape sequence`,
        );
      }

      site.tree = tree;

      this.activity++;
    };

    site.redraw = () => (site.drawing = site.drawing.then(render).catch((error: unknown) => {
      this.reported.push(`ui.render: ${message(error)}`);

      this.fatal.push(error);
    }));

    this.mounts.add(site);

    const first = render();

    site.drawing = first.catch(() => undefined);

    try {
      await first;
    } catch (error) {
      site.mounted = false;

      this.forget(site);

      this.mounts.delete(site);

      throw error;
    }

    const drawn = async () => {
      await site.drawing;

      return nodes(site.tree);
    };

    const drive = (
      event: string,
      type: string,
      key: string,
      act: (n: UiElement, e: Data) => unknown,
      extra?: Data,
    ) => this.control(event, { plugin: e.plugin, requestId: e.requestId, key }, type, act, site, extra);

    const live = (): void => {
      if (!site.mounted || site.unmounting) {
        throw new Error("this drawing was unmounted");
      }
    };

    return {
      surface,
      drawn: async () => (await site.drawing, site.tree),
      find: async (q) => {
        const n = (await drawn()).find((x) => matches(x, q));

        return n && found(n);
      },
      findAll: async (q) => (await drawn()).filter((n) => matches(n, q)).map(found),
      press: ({ key }) => drive("ui.press", "Button", key, (b) => handle(b, "onPress")),
      input: ({ key, text, kind }) =>
        drive(
          "ui.input",
          "Input",
          key,
          (n, f) => handle(n, kind === "change" ? "onInput" : "onSubmit", forwarded(f, text)),
          { kind: kind ?? "submit", value: text },
        ),
      select: ({ key, value }) =>
        drive("ui.select", "Select", key, (n, f) => handle(n, "onSelect", forwarded(f, value)), { value }),
      keepsBeneath: async () => {
        live();

        await site.drawing;

        if (this.chain("ui.render", site.e).some((h) => h.plugin === "test")) {
          throw new Error(
            "keepsBeneath: this test has its own ui.render hook at this site, so look for what it drew with find",
          );
        }

        return nodes(site.tree).some((n) =>
          n.type === "engine" && "ref" in n && typeof n.ref === "number" && this.engineRefs.has(n.ref)
        );
      },
      redraw: async (props) => {
        runAct("redraw", props, live);

        if (props !== undefined) {
          site.e = { ...site.e, props };
        }

        site.redraw();

        await site.drawing;
      },
      key: async (event) => runAct("key", event, live),
      pointer: async (event) => runAct("pointer", event, live),
      post: async (data) => runAct("post", data, live),
      setBeneath: async (beneath) => runAct("setBeneath", beneath, live),
      resize: async (size) => runAct("resize", size, live),
      setWindowFocused: async (isFocused) => runAct("setWindowFocused", isFocused, live),
      setMotionReduced: async (isReduced) => runAct("setMotionReduced", isReduced, live),
      advance: async (ms) => runAct("advance", ms, live),
      unmount: async () => {
        live();

        site.unmounting = true;

        await site.drawing;

        site.mounted = false;

        this.forget(site);

        this.mounts.delete(site);
      },
    } satisfies Mounted;
  }

  async control(
    event: string,
    target: { plugin: unknown; requestId?: unknown; key: string },
    type: string,
    act: (n: UiElement, e: Data) => unknown,
    site?: Site,
    extra: Data = {},
  ): Promise<unknown> {
    const sites = site
      ? [site]
      : [...this.mounts].filter((s) =>
        s.e.plugin === target.plugin && (target.requestId === undefined || s.e.requestId === target.requestId)
      );

    await Promise.all(sites.map((s) => s.drawing));

    const found = sites.flatMap((s) =>
      nodes(s.tree).filter((n) => n.type === type && n.props?.key === target.key).map((n) => ({ n, s }))
    );

    if (found.length !== 1) {
      const where = site ? ` in this ${String(site.e.component)} on the ${String(site.e.surface)} surface` : "";

      throw new Error(
        `${event.slice(3)}: ${found.length ? "several" : "no"} ${type} of ${
          String(target.plugin)
        } keyed "${target.key}" is drawn${where}`,
      );
    }

    const e = {
      plugin: target.plugin,
      element: target.key,
      component: found[0].s.e.component,
      requestId: target.requestId ?? found[0].s.e.requestId,
      surface: found[0].s.e.surface,
      ...extra,
    };

    const r = await this.dispatch(event, e, { origin: ENGINE, bottom: (fwd) => act(found[0].n, fwd) });

    await Promise.all(sites.map((s) => s.drawing));

    return r;
  }

  async settle(): Promise<void> {
    for (let n = 0;; n++) {
      if (n > 10_000) {
        throw new Error("settle: work never stops (a zero-period timer?)");
      }

      const before = this.activity;

      await new Promise((r) => {
        setImmediate(r);
      });

      if (this.activity === before) {
        return;
      }
    }
  }
}
