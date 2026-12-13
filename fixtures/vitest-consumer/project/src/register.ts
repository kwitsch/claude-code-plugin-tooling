/* oxlint-disable typescript/no-unsafe-assignment, typescript/no-unsafe-call --the claude-code module resolves only through the packed kit's alias in the temp consumer project that run.sh creates, not in this repo */
import { atom, read, update } from "claude-code";
import { greeting } from "./greeting.js";

type Reply = { readonly text: string };

type On = (
  event: string,
  matcher: { readonly command: string },
  fn: ($: unknown) => Reply | Promise<Reply>,
) => void;

const count = atom({ plugin: "vitest-consumer", key: "count" }, 0);

export const register: (on: On) => void = (on) => {
  on("command.run", { command: "hello" }, () => ({ text: greeting("from the packed kit") }));

  on("command.run", { command: "count" }, async ($) => {
    await update($, count, (n: number) => n + 1);

    return { text: String(await read($, count)) };
  });
};
