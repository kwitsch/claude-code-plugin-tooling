import type { Hook } from "../hooks.js";
import { Timeout } from "../meter.js";
import { isAssertion, isData, message } from "../payload.js";

export class Skipped extends Error {}

export interface Sink {
  reported: Array<string>;
  fatal: Array<unknown>;
}

const failedClosed = (sink: Sink, hook: Hook, detail: string): void => {
  sink.reported.push(
    `hook failed closed: ${hook.plugin}: errorKind=HooksError errorChars=${detail.length} (${hook.event}; its .catch answered)`,
    `${hook.plugin}'s ${hook.event} hook: ${hook.plugin}: ${detail}`,
  );
};

export const reportHook = (sink: Sink, hook: Hook, err: unknown): void => {
  if (Timeout.is(err)) {
    sink.reported.push(`${hook.plugin}'s ${hook.event} hook was skipped: ${hook.plugin}: ${err.message}`);

    return;
  }

  if (isData(err) && err.constructor === Skipped) {
    sink.reported.push(`${hook.plugin}'s ${hook.event} hook was skipped: ${message(err)}`);

    if (hook.plugin === "test") {
      sink.fatal.push(err);
    }

    return;
  }

  const where = hook.plugin === "test" ? `the test's ${hook.event} hook` : `${hook.plugin}'s ${hook.event} hook`;

  sink.reported.push(`in ${where}: ${message(err)}`);

  if (isAssertion(err)) {
    sink.fatal.push(err);
  }
};

export const caughtHook = (sink: Sink, hook: Hook, err: unknown): void => {
  if (Timeout.is(err)) {
    failedClosed(sink, hook, err.message);

    return;
  }

  if (isData(err) && err.constructor === Skipped) {
    failedClosed(sink, hook, message(err).replace(`${hook.plugin}: `, ""));

    if (hook.plugin === "test") {
      sink.fatal.push(err);
    }
  }
};
