/* oxlint-disable typescript/no-unsafe-call, typescript/ban-ts-comment -- the packed kit and the official declaration resolve only in the temp consumer project that run.sh creates, not in this repo */
import { test } from "@kwitsch/vitest-plugin-claude-code-mod/testing";

// @ts-expect-error -- unused when the kit's types degrade to any: the official declaration must reach the packed entry
test("the packed kit is typed by the official declaration", 1);
