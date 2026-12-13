/* oxlint-disable typescript/no-unsafe-call --the kit resolves only in the temp consumer project that run.sh creates, not in this repo */
import { expect, test } from "claude-code/testing";

test("the mod answers /hello through the packed kit", async ($) => {
  expect(await $.command.run({ command: "hello", args: "" })).toEqual({ text: "hello from the packed kit" });
});

test("the mod counts with claude-code atoms through the packed kit", async ($) => {
  expect(await $.command.run({ command: "count", args: "" })).toEqual({ text: "1" });

  expect(await $.command.run({ command: "count", args: "" })).toEqual({ text: "2" });
});
