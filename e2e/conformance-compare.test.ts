import { expect, test } from "vitest";
import { diff, parseBinary, parseVitest } from "./conformance-compare.js";

const vitest = parseVitest({
  testResults: [{
    name: "/x/ui.test.ts",
    assertionResults: [
      { title: "a", status: "passed" },
      { title: "b", status: "passed" },
      { title: "c", status: "passed" },
    ],
  }],
});

test("a test that differs or is missing in the binary run is reported", () => {
  const binary = parseBinary("ui.test.ts:\n(pass) a [1.20ms]\n(fail) b [3s]\n");

  expect(diff(vitest, binary)).toEqual([
    "ui.test.ts::b: vitest pass, binary fail",
    "ui.test.ts::c: vitest pass, binary missing",
  ]);
});

test("an output without any test result is a difference", () => {
  expect(diff(vitest, parseBinary("claude: command crashed\n"))).toEqual([
    "the claude plugin test output has no test result",
  ]);
});

test("equal runs have no difference", () => {
  expect(diff(vitest, new Map(vitest))).toEqual([]);
});
