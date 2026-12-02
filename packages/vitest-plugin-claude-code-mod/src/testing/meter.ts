import type { HookError } from "./next.js";
import { isData, message } from "./payload.js";

const timeouts = new WeakSet<object>();

class Timeout extends Error {
  constructor(text: string) {
    super(text);

    timeouts.add(this);
  }

  static is(error: unknown): error is Timeout {
    return isData(error) && timeouts.has(error);
  }
}

export class Meter {
  readonly ms: number;
  left: number;
  since = 0;
  holds = 0;
  live = false;
  timer: ReturnType<typeof setTimeout> | undefined;
  expire: () => void = () => {};

  constructor(ms: number) {
    this.ms = ms;
    this.left = ms === 0 ? Infinity : ms;
  }

  get remainingMs(): number {
    return Math.max(0, this.live && this.holds === 0 ? this.left - (performance.now() - this.since) : this.left);
  }

  start(expire: () => void): void {
    if (this.ms === 0) {
      return;
    }

    this.expire = expire;
    this.live = true;

    this.run();
  }

  run(): void {
    this.since = performance.now();

    this.timer = setTimeout(() => {
      this.left = 0;

      this.stop();

      this.expire();
    }, this.left);
  }

  stop(): void {
    this.live = false;

    clearTimeout(this.timer);
  }

  held<T>(p: Promise<T>): Promise<T> {
    if (this.holds++ === 0 && this.live) {
      this.left -= performance.now() - this.since;

      clearTimeout(this.timer);
    }

    return p.finally(() => {
      if (--this.holds === 0 && this.live) {
        this.run();
      }
    });
  }
}

// oxlint-disable-next-line quality/no-unknown-returns -- hooks and mods API calls return arbitrary, untyped mod values
export const within = (meter: Meter, expire: () => void, run: () => unknown): Promise<unknown> => {
  const expired = new Promise<never>((_, reject) => {
    meter.start(() => {
      expire();

      reject(new Timeout(`exceeded its ${meter.ms} ms budget`));
    });
  });

  const over = () => meter.live && meter.ms !== 0 && meter.remainingMs === 0;

  const timeout = (): never => {
    expire();

    throw new Timeout(`exceeded its ${meter.ms} ms budget`);
  };

  const ran = new Promise<unknown>((resolve) => {
    resolve(run());
  }).then(
    (v) => (over() ? timeout() : v),
    (error: unknown) => (over() ? timeout() : Promise.reject(error)),
  );

  return Promise.race([ran, expired]).finally(() => meter.stop());
};

export const withBudget = <F extends object>(f: F, meter: Meter): F =>
  Object.defineProperty(f, "budget", {
    get: () => ({ ms: meter.ms, remainingMs: meter.remainingMs }),
    enumerable: true,
    configurable: true,
  });

export const hookError = (err: unknown, budget: number): HookError =>
  Object.freeze(
    Timeout.is(err) ? { kind: "timeout", budget } : { kind: "throw", message: message(err), budget },
  );
