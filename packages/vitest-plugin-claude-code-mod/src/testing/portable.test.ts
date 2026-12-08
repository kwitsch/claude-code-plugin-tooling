import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { Writable } from "node:stream";
import { pathToFileURL } from "node:url";
import type { ExpectStatic } from "vitest";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { createVitest } from "vitest/node";
import type { ClaudeCodeModOptions } from "../index.js";
import { claudeCodeMod } from "../index.js";
import type { Plugin } from "./api-types.js";
import { locate, OFFICIAL_MATCHERS, portableExpect, portablePlugins } from "./portable.js";

const OFFICIAL = [
  "toBe",
  "toEqual",
  "toStrictEqual",
  "toMatchObject",
  "toContain",
  "toContainEqual",
  "toHaveLength",
  "toHaveProperty",
  "toBeUndefined",
  "toBeDefined",
  "toBeNull",
  "toBeTruthy",
  "toBeFalsy",
  "toBeNaN",
  "toBeGreaterThan",
  "toBeGreaterThanOrEqual",
  "toBeLessThan",
  "toBeLessThanOrEqual",
  "toMatch",
  "toStartWith",
  "toEndWith",
  "toBeInstanceOf",
  "toThrow",
];

const WORDING = "not among the matchers the official kit documents";

const OFFICIAL_CALLS: ReadonlyArray<readonly [string, (e: ExpectStatic) => void]> = [
  ["toBe", (e) => {
    e(1).toBe(1);
  }],
  ["toEqual", (e) => {
    e({ a: 1 }).toEqual({ a: 1 });
  }],
  ["toMatch", (e) => {
    e("abc").toMatch("b");
  }],
  ["toMatchObject", (e) => {
    e({ a: 1, b: 2 }).toMatchObject({ a: 1 });
  }],
  ["toContain", (e) => {
    e([1]).toContain(1);
  }],
  ["toBeDefined", (e) => {
    e(1).toBeDefined();
  }],
  ["toBeUndefined", (e) => {
    e(undefined).toBeUndefined();
  }],
  ["toThrow", (e) => {
    e(() => {
      throw new Error("x");
    }).toThrow();
  }],
];

const setup = (mode: true | "error" = true) => {
  const warn = vi.fn<(message: string) => void>();

  return { warn, check: portableExpect(expect, mode, warn) };
};

describe("OFFICIAL_MATCHERS", () => {
  it("is exactly the matchers the official kit documents", () => {
    expect([...OFFICIAL_MATCHERS]).toEqual(OFFICIAL);
  });
});

describe("portableExpect", () => {
  it.each(OFFICIAL_CALLS)("stays silent for %s", (_name, call) => {
    const { warn, check } = setup();

    call(check);

    expect(warn).not.toHaveBeenCalled();
  });

  it.each(["toBeOneOf", "toBeTypeOf"])("warns once with matcher, file and line for %s", (name) => {
    const { warn, check } = setup();

    if (name === "toBeOneOf") {
      check(2).toBeOneOf([2]);
    } else {
      check(2).toBeTypeOf("number");
    }

    expect(warn).toHaveBeenCalledTimes(1);

    const message = String(warn.mock.calls[0]?.[0]);

    expect(message).toContain(`${name}()`);
    expect(message).toMatch(/portable\.test\.ts:\d+: /);
    expect(message).toContain("portable");
    expect(message).toContain(WORDING);
    expect(message).toContain(OFFICIAL.join(", "));
  });

  it("still runs the matcher, so a real failure is not hidden", () => {
    const { warn, check } = setup();

    expect(() => check(1).toBeOneOf([2])).toThrow("to be one of");
    expect(warn).toHaveBeenCalledTimes(1);
  });

  it("accepts the modifiers and the asymmetric matchers without a warning", async () => {
    const { warn, check } = setup();

    check(1).not.toBe(2);

    await check(Promise.resolve(1)).resolves.toBe(1);

    await check(Promise.reject(new Error("x"))).rejects.toThrow("x");

    check(1).toEqual(check.any(Number));

    check({ a: 1 }).toEqual(check.objectContaining({ a: 1 }));

    expect(typeof check.getState().testPath).toBe("string");
    expect(warn).not.toHaveBeenCalled();
  });

  it("does not let a modifier hide an unofficial matcher", () => {
    const { warn, check } = setup();

    check(1).not.toBeOneOf([2]);

    expect(warn).toHaveBeenCalledTimes(1);
    expect(String(warn.mock.calls[0]?.[0])).toContain("toBeOneOf()");
  });

  it("throws under error mode with matcher and location, and stays silent for the official matchers", () => {
    const { warn, check } = setup("error");

    for (const [, call] of OFFICIAL_CALLS) {
      call(check);
    }

    expect(() => check(1).toBeOneOf([1])).toThrow(/portable\.test\.ts:\d+: portable: toBeOneOf\(\)/);
    expect(warn).not.toHaveBeenCalled();
  });

  it("warns once per call site and matcher", () => {
    const { warn, check } = setup();

    for (let index = 0; index < 3; index += 1) {
      check(1).toBeOneOf([1]);
    }

    expect(warn).toHaveBeenCalledTimes(1);

    check(1).toBeOneOf([1]);

    expect(warn).toHaveBeenCalledTimes(2);
  });

  it("reports an inline snapshot matcher at the user line and still matches", () => {
    const { warn, check } = setup();

    check({ a: 1 }).toMatchInlineSnapshot(`
      {
        "a": 1,
      }
    `);

    expect(warn).toHaveBeenCalledTimes(1);
    expect(String(warn.mock.calls[0]?.[0])).toMatch(/portable\.test\.ts:\d+: portable: toMatchInlineSnapshot\(\)/);
  });

  it("throws at the property access for an inline snapshot matcher under error mode", () => {
    const { warn, check } = setup("error");

    expect(() => check({ a: 1 }).toMatchInlineSnapshot()).toThrow(
      /portable\.test\.ts:\d+: portable: toMatchInlineSnapshot\(\)/,
    );

    expect(warn).not.toHaveBeenCalled();
  });
});

interface PortableRun {
  readonly state: string | undefined;
  readonly states: ReadonlyArray<string | undefined>;
  readonly messages: ReadonlyArray<string>;
  readonly output: string;
  readonly line: number;
  readonly file: string;
  readonly snapshotFile: string | undefined;
}

const CALL = "  expect(1).toBeOneOf([1]);";

const SOURCE: ReadonlyArray<string> = [
  "import { expect, test } from \"claude-code/testing\";",
  "",
  "test(\"calls an unofficial matcher\", async () => {",
  CALL,
  "});",
  "",
];

const runPortable = async (
  extra: Partial<ClaudeCodeModOptions>,
  lines: ReadonlyArray<string> = SOURCE,
  update = false,
): Promise<PortableRun> => {
  const dir = await mkdtemp(join(tmpdir(), "claude-code-mod-portable-"));

  await mkdir(join(dir, "hooks"), { recursive: true });

  await writeFile(join(dir, "package.json"), JSON.stringify({ name: "portable-run" }));

  await writeFile(join(dir, "hooks/register.js"), "export function register() {}\n");

  await writeFile(join(dir, "mod.test.js"), lines.join("\n"));

  let output = "";

  const sink = new Writable({
    write(_chunk: unknown, _encoding, callback) {
      callback();
    },
  });

  const exitCode = process.exitCode;

  const vitest = await createVitest(
    {
      root: dir,
      config: false,
      watch: false,
      update,
      include: ["mod.test.js"],
      reporters: [{
        onUserConsoleLog(log: { readonly content: string }) {
          output += log.content;
        },
      }],
    },
    { root: dir, plugins: [claudeCodeMod({ mod: "hooks/register.js", ...extra })] },
    { stdout: sink, stderr: sink },
  );

  try {
    const { testModules } = await vitest.start();

    const tests = [...(testModules[0]?.children.allTests() ?? [])];
    const result = tests.length === 1 ? tests[0]?.result() : undefined;

    return {
      state: result?.state,
      states: tests.map((test) => test.result().state),
      messages: result?.state === "failed" ? result.errors.map((error) => error.message) : [],
      output,
      line: lines.indexOf(CALL) + 1,
      file: await readFile(join(dir, "mod.test.js"), "utf8"),
      snapshotFile: await readFile(join(dir, "__snapshots__/mod.test.js.snap"), "utf8").catch(() => undefined),
    };
  } finally {
    await vitest.close();

    process.exitCode = exitCode;

    await rm(dir, { recursive: true, force: true });
  }
};

describe("portable mode in a real Vitest run", () => {
  const runs = new Map<string, PortableRun>();

  beforeAll(async () => {
    runs.set("warn", await runPortable({ portable: true }));

    runs.set("error", await runPortable({ portable: "error" }));

    runs.set("off", await runPortable({}));
  }, 120_000);

  it("warns with the matcher, the file and the exact source line under portable: true", () => {
    const run = runs.get("warn");

    expect(run?.state).toBe("passed");
    expect(run?.output).toContain("toBeOneOf()");
    expect(run?.output).toMatch(new RegExp(String.raw`mod\.test\.js:${run?.line}: portable: `));
    expect(run?.states).toEqual(["passed"]);
    expect(run?.file).toContain("expect(1).toBeOneOf([1]);");
    expect(run?.snapshotFile).toBeUndefined();
  });

  it("fails the test with the same location under portable: \"error\"", () => {
    const run = runs.get("error");

    expect(run?.state).toBe("failed");

    expect(run?.messages.join("\n")).toMatch(
      new RegExp(String.raw`mod\.test\.js:${run?.line}: portable: toBeOneOf\(\)`),
    );
  });

  it("leaves expect untouched and prints nothing without portable", () => {
    const run = runs.get("off");

    expect(run?.state).toBe("passed");
    expect(run?.output).toBe("");
  });
});

const INLINE_CALL = "  expect({ a: 1 }).toMatchInlineSnapshot();";

const INLINE_SOURCE: ReadonlyArray<string> = [
  "import { expect, test } from \"claude-code/testing\";",
  "",
  "test(\"inline\", () => {",
  INLINE_CALL,
  "});",
  "",
  "test(\"throws\", () => {",
  "  expect(() => {",
  "    throw new Error(\"boom\");",
  "  }).toThrowErrorMatchingInlineSnapshot();",
  "});",
  "",
  "test(\"file snapshot\", () => {",
  "  expect({ b: 2 }).toMatchSnapshot();",
  "});",
  "",
];

describe("portable mode inline snapshots in a real Vitest run", () => {
  let run: PortableRun | undefined;

  beforeAll(async () => {
    run = await runPortable({ portable: true }, INLINE_SOURCE, true);
  }, 120_000);

  it("passes all three tests", () => {
    expect(run?.states).toEqual(["passed", "passed", "passed"]);
  });

  it("writes both inline snapshots into the test file", () => {
    expect(run?.file).toMatch(/toMatchInlineSnapshot\(`[\s\S]*"a": 1[\s\S]*`\)/);
    expect(run?.file).toMatch(/toThrowErrorMatchingInlineSnapshot\(`[\s\S]*boom[\s\S]*`\)/);
  });

  it("writes the file snapshot into the snap file", () => {
    expect(run?.snapshotFile).toContain("\"b\": 2");
  });

  it("reports the inline matchers with the test file location", () => {
    const line = INLINE_SOURCE.indexOf(INLINE_CALL) + 1;
    const throwLine = INLINE_SOURCE.indexOf("  }).toThrowErrorMatchingInlineSnapshot();") + 1;

    expect(run?.output).toContain("toMatchInlineSnapshot()");
    expect(run?.output).toMatch(new RegExp(String.raw`mod\.test\.js:${line}: portable: toMatchInlineSnapshot\(\)`));

    expect(run?.output).toMatch(
      new RegExp(String.raw`mod\.test\.js:${throwLine}: portable: toThrowErrorMatchingInlineSnapshot\(\)`),
    );
  });
});

const RESOLVES_CALL = "  await expect(Promise.resolve(1)).resolves.toMatchInlineSnapshot();";

const REJECTS_CALL = "  await expect(Promise.reject(new Error(\"boom\"))).rejects.toMatchInlineSnapshot();";

const PROMISE_SOURCE: ReadonlyArray<string> = [
  "import { expect, test } from \"claude-code/testing\";",
  "",
  "test(\"resolves\", async () => {",
  RESOLVES_CALL,
  "});",
  "",
  "test(\"rejects\", async () => {",
  REJECTS_CALL,
  "});",
  "",
];

describe("portable mode inline snapshots behind resolves and rejects in a real Vitest run", () => {
  let run: PortableRun | undefined;

  beforeAll(async () => {
    run = await runPortable({ portable: true }, PROMISE_SOURCE, true);
  }, 120_000);

  it("passes both tests", () => {
    expect(run?.states).toEqual(["passed", "passed"]);
  });

  it("writes both inline snapshots into the test file", () => {
    expect(run?.file).toMatch(/resolves\.toMatchInlineSnapshot\(`[\s\S]*1[\s\S]*`\)/);
    expect(run?.file).toMatch(/rejects\.toMatchInlineSnapshot\(`[\s\S]*boom[\s\S]*`\)/);
  });

  it("writes no snapshot file", () => {
    expect(run?.snapshotFile).toBeUndefined();
  });

  it("reports the inline matcher with the test file location", () => {
    const resolvesLine = PROMISE_SOURCE.indexOf(RESOLVES_CALL) + 1;
    const rejectsLine = PROMISE_SOURCE.indexOf(REJECTS_CALL) + 1;

    expect(run?.output).toMatch(
      new RegExp(String.raw`mod\.test\.js:${resolvesLine}: portable: toMatchInlineSnapshot\(\)`),
    );

    expect(run?.output).toMatch(
      new RegExp(String.raw`mod\.test\.js:${rejectsLine}: portable: toMatchInlineSnapshot\(\)`),
    );
  });
});

describe("README", () => {
  it("documents portable mode and keeps the deviation bullet in line with OFFICIAL_MATCHERS", async () => {
    const readme = await readFile(new URL("../../README.md", import.meta.url), "utf8");

    expect(readme).toContain("## Portable mode");
    expect(readme).toContain("](#portable-mode)");
    expect(readme).toContain(WORDING);
    expect(readme).not.toContain("are not supported in portable mode");
    expect(readme).toContain("toMatchInlineSnapshot");
    expect(readme).toContain("is also verified behind `.resolves` and `.rejects`");
    expect(readme).not.toContain("not verified behind");
    expect(readme).toContain("chai property assertions");

    for (const name of OFFICIAL_MATCHERS) {
      expect(readme).toContain(`\`${name}\``);
    }
  });
});

const read = (value: unknown): void => {
  expect(value).toBeDefined();
};

const walk = (start: unknown, keys: ReadonlyArray<string>): void => {
  let current: unknown = start;

  for (const key of keys) {
    if (typeof current !== "object" && typeof current !== "function") {
      throw new TypeError(`${key}: the previous read is not an object`);
    }

    if (current === null) {
      throw new TypeError(`${key}: the previous read is null`);
    }

    // oxlint-disable-next-line quality/no-reflect-get -- the test reads properties the chai types do not declare
    current = Reflect.get(current, key);
  }
};

const PROPERTY_READS: ReadonlyArray<readonly [string, (e: ExpectStatic) => void]> = [
  ["true", (e) => {
    read(e(true).to.be.true);
  }],
  ["ok", (e) => {
    read(e(1).to.be.ok);
  }],
  ["null", (e) => {
    read(e(null).to.be.null);
  }],
  ["empty", (e) => {
    read(e([]).to.be.empty);
  }],
  ["exist", (e) => {
    read(e(1).to.exist);
  }],
];

describe("portable chai chains", () => {
  it("keeps a chainable method usable as a chain and warns once", () => {
    const { warn, check } = setup();

    check([1, 2]).to.have.length.above(1);

    expect(warn).toHaveBeenCalledTimes(1);
    expect(String(warn.mock.calls[0]?.[0])).toMatch(/portable\.test\.ts:\d+: portable: above\(\)/);
  });

  it("still throws on every repeated call under error mode", () => {
    const { check } = setup("error");

    for (let index = 0; index < 2; index += 1) {
      expect(() => check(1).toBeOneOf([1])).toThrow(/portable: toBeOneOf\(\)/);
    }
  });

  it("reports a chai property assertion once with the key and the test file location", () => {
    const { warn, check } = setup();

    read(check(true).to.be.true);

    expect(warn).toHaveBeenCalledTimes(1);
    expect(String(warn.mock.calls[0]?.[0])).toMatch(/portable\.test\.ts:\d+: portable: true is not among/);
    expect(String(warn.mock.calls[0]?.[0])).toContain(OFFICIAL.join(", "));
  });

  it.each(PROPERTY_READS)("names the property %s in its report", (name, call) => {
    const { warn, check } = setup();

    call(check);

    expect(warn).toHaveBeenCalledTimes(1);

    expect(String(warn.mock.calls[0]?.[0])).toMatch(
      new RegExp(String.raw`portable\.test\.ts:\d+: portable: ${name} is not among`),
    );
  });

  it("throws on every property read under error mode", () => {
    const { warn, check } = setup("error");

    for (let index = 0; index < 2; index += 1) {
      expect(() => read(check(true).to.be.true)).toThrow(/portable\.test\.ts:\d+: portable: true is not among/);
    }

    expect(warn).not.toHaveBeenCalled();
  });

  it("stays silent for the modifiers under error mode", async () => {
    const { warn, check } = setup("error");

    check(1).not.toBe(2);

    await check(Promise.resolve(1)).resolves.toBe(1);

    expect(warn).not.toHaveBeenCalled();
  });

  it("stays silent for the chain words under error mode", () => {
    const { check } = setup("error");

    expect(() =>
      walk(check(1), [
        "to",
        "be",
        "been",
        "is",
        "that",
        "which",
        "and",
        "has",
        "have",
        "with",
        "at",
        "of",
        "same",
        "but",
      ])
    ).not.toThrow();

    expect(() => walk(check(1), ["to", "does", "still", "also"])).not.toThrow();

    expect(() => walk(check({ a: 1 }), ["itself", "to", "have", "deep", "nested", "own", "ordered", "any", "all"]))
      .not.toThrow();
  });

  it("reports only the matcher after a flag modifier", () => {
    const { warn, check } = setup();

    check({ a: 1 }).to.deep.equal({ a: 1 });

    expect(warn).toHaveBeenCalledTimes(1);
    expect(String(warn.mock.calls[0]?.[0])).toContain("equal()");
  });

  it("does not report the internal reads of a wrapped assertion under error mode", () => {
    const { check } = setup("error");

    expect(() => walk(check(1), ["__flags"])).not.toThrow();
    expect(() => walk(check(1).to, ["__flags"])).not.toThrow();
    expect(() => walk(check([1]).to.include, ["prototype"])).not.toThrow();
  });

  it("does not report a read of _obj and returns the subject unwrapped", () => {
    const { check } = setup("error");
    const subject = { a: 1 };

    expect(() => walk(check(subject), ["_obj"])).not.toThrow();

    // oxlint-disable-next-line quality/no-reflect-get -- the test reads a property the chai types do not declare
    expect(Reflect.get(check(subject), "_obj")).toBe(subject);
  });

  it("does not report a read of object from __flags", () => {
    const { check } = setup("error");

    expect(() => walk(check(expect(1)), ["__flags", "object"])).not.toThrow();
  });

  it.each([true, "error"] as const)("lets a failing property assertion throw its own error under mode %s", (mode) => {
    const { warn, check } = setup(mode);

    expect(() => read(check(false).to.be.true)).toThrow(/to be true/);
    expect(() => read(check(false).to.be.true)).not.toThrow(/portable/);
    expect(warn).not.toHaveBeenCalled();
  });
});

const FILE = resolve("/a/b c.ts");

describe("portable stack frames", () => {
  it("keeps portable.ts out of a failing official matcher's stack", () => {
    const check = portableExpect(expect, true, () => {});

    let stack = "";

    try {
      check(1).toBe(2);
    } catch (error) {
      stack = error instanceof Error ? String(error.stack) : "";
    }

    expect(stack).not.toMatch(/testing[\\/]portable\.ts/);
  });

  it.each([
    ["a plain path", "    at /a/b.ts:5:3", "/a/b.ts:5"],
    ["a named frame", "    at fn (/a/b.ts:5:3)", "/a/b.ts:5"],
    ["a file URL", `    at ${pathToFileURL(FILE).href}:5:3`, `${FILE}:5`],
    ["a path with a space", "    at fn (/my mods/x.test.ts:12:1)", "/my mods/x.test.ts:12"],
    ["parentheses in an anonymous frame", "    at /p (copy)/x.test.ts:5:3", "/p (copy)/x.test.ts:5"],
    ["an unmatched frame", "  garbage ", "garbage"],
    ["a missing frame", undefined, "unknown location"],
  ])("locates %s", (_name, frame, expected) => {
    expect(locate(frame)).toBe(expected);
  });
});

const PLUGIN_FRAME = "    at /a/mod.test.js:7:1";

const closureReport = (name: string, uses: string): string =>
  `/a/mod.test.js:7: portable: inline plugin "${name}" register() uses ${uses} from outside its own source, which claude plugin test does not provide because it serializes register`;

const tagged = (tag: string, on: unknown): ReadonlyArray<unknown> => [tag, on];

const generated = (body: string): Plugin => ({
  name: "generated",
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion, typescript/no-implied-eval -- the test needs a function whose source holds a generated identifier
  register: new Function("on", body) as Plugin["register"],
});

describe("portablePlugins", () => {
  it("reports a method-shorthand register that reads a local let of the test", () => {
    let abandonNext = false;

    abandonNext = !abandonNext;

    const plugin: Plugin = {
      name: "above",
      register() {
        return abandonNext;
      },
    };

    expect(portablePlugins([plugin], PLUGIN_FRAME)).toEqual({
      reports: [closureReport("above", "abandonNext")],
      unchecked: [],
    });
  });

  it("reports a register that only assigns an outer variable", () => {
    let seen: unknown;

    const plugin: Plugin = {
      name: "writer",
      register(e) {
        seen = e;
      },
    };

    expect(portablePlugins([plugin], PLUGIN_FRAME)).toEqual({
      reports: [closureReport("writer", "seen")],
      unchecked: [],
    });

    expect(seen).toBeUndefined();
  });

  it("stays silent for an arrow register that reads only its params and globals", () => {
    const plugin: Plugin = {
      name: "clean",
      register: (on, options) => [on, options, Math.max(1, 2), JSON.stringify(1)],
    };

    expect(portablePlugins([plugin], PLUGIN_FRAME)).toEqual({ reports: [], unchecked: [] });
  });

  it("returns one not-checked message and no report for a bound register", () => {
    const plugin: Plugin = { name: "bound", register: tagged.bind(undefined, "t") };

    expect(portablePlugins([plugin], PLUGIN_FRAME)).toEqual({
      reports: [],
      unchecked: [
        "/a/mod.test.js:7: portable: inline plugin \"bound\" register() was not checked: its source could not be read",
      ],
    });
  });

  it("joins two outside names in one message", () => {
    const seen: Array<unknown> = [];
    const marker = "m";

    const plugin: Plugin = {
      name: "two",
      register(on) {
        seen.push([on, marker]);
      },
    };

    expect(portablePlugins([plugin], PLUGIN_FRAME)).toEqual({
      reports: [closureReport("two", "seen, marker")],
      unchecked: [],
    });

    expect(seen).toEqual([]);
  });

  it("reports an imported function as an imported binding and never prints Vite's identifier", () => {
    const plugin: Plugin = {
      name: "imported",
      register() {
        return join("a", "b");
      },
    };

    const result = portablePlugins([plugin], PLUGIN_FRAME);

    expect(result).toEqual({ reports: [closureReport("imported", "an imported binding")], unchecked: [] });
    expect(JSON.stringify(result)).not.toContain("__vite_ssr_");
  });

  it("lists plain names first, then each label once", () => {
    const seen: Array<unknown> = [];
    const marker = "m";

    const plugin: Plugin = {
      name: "mixed",
      register() {
        seen.push(join(marker, "x"));
      },
    };

    expect(portablePlugins([plugin], PLUGIN_FRAME)).toEqual({
      reports: [closureReport("mixed", "seen, marker, an imported binding")],
      unchecked: [],
    });

    expect(seen).toEqual([]);
  });

  it("labels a vi.mock-hoisted import as an imported binding", () => {
    expect(portablePlugins([generated("return __vi_import_0__.x(on)")], PLUGIN_FRAME)).toEqual({
      reports: [closureReport("generated", "an imported binding")],
      unchecked: [],
    });
  });

  it("labels another generated name as a name generated by Vitest's transform", () => {
    expect(portablePlugins([generated("return __vite_ssr_import_meta__.url")], PLUGIN_FRAME)).toEqual({
      reports: [closureReport("generated", "a name generated by Vitest's transform")],
      unchecked: [],
    });
  });
});

const CLOSURE_CALL =
  "test(\"x\", { plugins: [{ name: \"above\", register(on) { on(\"prompt.submit\", (_$, e, next) => abandonNext ? e : next(e)); } }] }, async () => {";

const CLOSURE_SOURCE: ReadonlyArray<string> = [
  "import { test } from \"claude-code/testing\";",
  "",
  "let abandonNext = false;",
  "",
  CLOSURE_CALL,
  "  abandonNext = true;",
  "});",
  "",
];

const CLOSURE_REPORT = `mod.test.js:${
  CLOSURE_SOURCE.indexOf(CLOSURE_CALL) + 1
}: portable: inline plugin "above" register() uses abandonNext from outside its own source, which claude plugin test does not provide because it serializes register`;

const IMPORTED_SOURCE: ReadonlyArray<string> = [
  "import { join } from \"node:path\";",
  "import { test } from \"claude-code/testing\";",
  "",
  "test(\"x\", { plugins: [{ name: \"above\", register(on) { on(join(\"prompt\", \"submit\"), (_$, e, next) => next(e)); } }] }, async () => {});",
  "",
];

const BOUND_SOURCE: ReadonlyArray<string> = [
  "import { test } from \"claude-code/testing\";",
  "",
  "test(\"x\", { plugins: [{ name: \"bound\", register: ((tag, on) => on(\"prompt.submit\", (_$, e, next) => next(e))).bind(null, \"t\") }] }, async () => {});",
  "",
];

const CLEAN_SOURCE: ReadonlyArray<string> = [
  "import { test } from \"claude-code/testing\";",
  "",
  "test(\"x\", { plugins: [{ name: \"clean\", register(on) { const tag = \"clean\"; on(\"prompt.submit\", (_$, e, next) => next({ ...e, tag, at: Date.now() })); } }] }, async () => {});",
  "",
];

const MALFORMED_SOURCE: ReadonlyArray<string> = [
  "import { test } from \"claude-code/testing\";",
  "",
  "test(\"bad\", { plugins: [undefined] }, async () => {});",
  "",
  "test(\"next\", async () => {});",
  "",
];

const LATE_SOURCE: ReadonlyArray<string> = [
  "import { beforeAll } from \"vitest\";",
  "import { test } from \"claude-code/testing\";",
  "",
  "let seen;",
  "const plugins = [];",
  "",
  "beforeAll(() => { plugins.push({ name: \"late\", register(on) { seen = on; } }); });",
  "",
  "test(\"x\", { plugins }, async () => {});",
  "",
];

describe("portable inline plugins in a real Vitest run", () => {
  const runs = new Map<string, PortableRun>();

  beforeAll(async () => {
    runs.set("warn", await runPortable({ portable: true }, CLOSURE_SOURCE));

    runs.set("error", await runPortable({ portable: "error" }, CLOSURE_SOURCE));

    runs.set("off", await runPortable({}, CLOSURE_SOURCE));

    runs.set("imported", await runPortable({ portable: true }, IMPORTED_SOURCE));

    runs.set("bound", await runPortable({ portable: "error" }, BOUND_SOURCE));

    runs.set("clean", await runPortable({ portable: true }, CLEAN_SOURCE));

    runs.set("malformed", await runPortable({ portable: true }, MALFORMED_SOURCE));

    runs.set("late", await runPortable({ portable: true }, LATE_SOURCE));
  }, 180_000);

  it("warns with the test call's file and line under portable: true and still passes", () => {
    const run = runs.get("warn");

    expect(run?.state).toBe("passed");
    expect(run?.output).toContain(CLOSURE_REPORT);
  });

  it("fails only that test with the same message under portable: \"error\"", () => {
    const run = runs.get("error");

    expect(run?.state).toBe("failed");
    expect(run?.messages.join("\n")).toContain(CLOSURE_REPORT);
  });

  it("prints nothing and passes without portable", () => {
    const run = runs.get("off");

    expect(run?.state).toBe("passed");
    expect(run?.output).toBe("");
  });

  it("reports an imported function as an imported binding without Vite's identifiers", () => {
    const run = runs.get("imported");

    expect(run?.state).toBe("passed");
    expect(run?.output).toContain("register() uses an imported binding from outside its own source");
    expect(run?.output).not.toContain("__vite_ssr_");
    expect(run?.output).not.toContain("__vi_import_");
  });

  it("warns that a bound register was not checked and still passes under portable: \"error\"", () => {
    const run = runs.get("bound");

    expect(run?.state).toBe("passed");
    expect(run?.output).toContain("register() was not checked");
  });

  it("prints nothing for a register that uses only on, its own locals and globals", () => {
    const run = runs.get("clean");

    expect(run?.state).toBe("passed");
    expect(run?.output).toBe("");
  });

  it("fails only a test with a malformed plugin entry and still runs the next test", () => {
    const run = runs.get("malformed");

    expect(run?.states).toEqual(["failed", "passed"]);
  });

  it("checks a plugins array filled in beforeAll", () => {
    const run = runs.get("late");

    expect(run?.output).toContain("inline plugin \"late\" register() uses seen from outside its own source");
  });
});
