/* oxlint-disable quality/no-unsafe-dictionary-type -- the schema tables and the exemption maps are keyed by event and member names */
import { readFileSync } from "node:fs";
import { assert, describe, expect, it } from "vitest";
import type { Alternative, EventSchemas } from "./event-schemas.js";
import { eventSchemas } from "./event-schemas.js";
import type { Relay } from "./rules.js";
import { INPUT_RULES, inputInvalid, invalid, RESULT_RULES } from "./rules.js";

const FIXTURE = `
declare module "m" {
  export interface Base { id: string }
  export interface Child extends Base { count: number; note?: string; gone?: undefined; vanished: undefined }
  export interface Merged { a: string }
  export interface Merged { b: string }
  export type Pair = { a: 'p' | 'q'; flag: boolean } | { b: Array<string>; list: ReadonlyArray<number> };
  type Both = { left: string } & ({ one: number } | { two: boolean });
  type Alias = Base;
  type Cyc = Cyc | { z: string };
  type Kinds = {
    s: string;
    n: number;
    b: boolean;
    lit: 7;
    tru: true;
    arr: Array<string>;
    tup: [string, number];
    obj: {};
    objReq: { inner: string };
    mix: string | number;
    same: 'p' | 'q';
    nul: string | null;
    ref: Base;
    via: Alias;
  };
  export type EngineEventOf = {
    'a.one': Base;
    'a.two': Child;
    'a.three': Pair;
    'a.four': Both;
    'a.five': Missing;
    'a.six': Cyc;
    'a.seven': Partial<Base>;
    'a.eight': string[];
    'a.nine': Alias;
    'a.ten': Kinds;
    'a.eleven': ({ x: string } | { y: string }) & { w: string };
    'a.twelve': Merged;
  };
}
`;

const text = { kind: "string", sample: "x" };
const OPEN = { required: {}, open: true };

describe("eventSchemas", () => {
  const schemas = eventSchemas(FIXTURE, "EngineEventOf");

  it("keys the result by event name", () => {
    expect(Object.keys(schemas)).toEqual([
      "a.one",
      "a.two",
      "a.three",
      "a.four",
      "a.five",
      "a.six",
      "a.seven",
      "a.eight",
      "a.nine",
      "a.ten",
      "a.eleven",
      "a.twelve",
    ]);
  });

  it("reads an interface as one closed alternative", () => {
    expect(schemas["a.one"]).toEqual([{ required: { id: text }, open: false }]);
  });

  it("merges an interface's extends, drops optional and undefined-typed members", () => {
    expect(schemas["a.two"]).toEqual([
      { required: { count: { kind: "number", sample: 0 }, id: text }, open: false },
    ]);
  });

  it("follows an alias to its declaration", () => {
    expect(schemas["a.nine"]).toEqual([{ required: { id: text }, open: false }]);
  });

  it("merges the declarations of an interface declared twice", () => {
    expect(schemas["a.twelve"]).toEqual([{ required: { a: text, b: text }, open: false }]);
  });

  it("turns a union into one alternative per member, with literal samples", () => {
    expect(schemas["a.three"]).toEqual([
      { required: { a: { kind: "string", sample: "p" }, flag: { kind: "boolean", sample: true } }, open: false },
      { required: { b: { kind: "list", sample: [] }, list: { kind: "list", sample: [] } }, open: false },
    ]);
  });

  it("crosses an intersection with a union", () => {
    expect(schemas["a.four"]).toEqual([
      { required: { left: text, one: { kind: "number", sample: 0 } }, open: false },
      { required: { left: text, two: { kind: "boolean", sample: true } }, open: false },
    ]);

    expect(schemas["a.eleven"]).toEqual([
      { required: { x: text, w: text }, open: false },
      { required: { y: text, w: text }, open: false },
    ]);
  });

  it("marks an unresolvable reference, a generic reference and a non-object type as open", () => {
    expect(schemas["a.five"]).toEqual([OPEN]);

    expect(schemas["a.seven"]).toEqual([OPEN]);

    expect(schemas["a.eight"]).toEqual([OPEN]);
  });

  it("does not hang on a self-referencing alias and keeps its resolvable alternative", () => {
    expect(schemas["a.six"]).toEqual([OPEN, { required: { z: text }, open: false }]);
  });

  it("derives a kind and a sample for each member type", () => {
    expect(schemas["a.ten"]).toEqual([
      {
        required: {
          s: text,
          n: { kind: "number", sample: 0 },
          b: { kind: "boolean", sample: true },
          lit: { kind: "number", sample: 7 },
          tru: { kind: "boolean", sample: true },
          arr: { kind: "list", sample: [] },
          tup: { kind: "list", sample: [] },
          obj: { kind: "object", sample: {} },
          objReq: { kind: "other", sample: undefined },
          mix: { kind: "other", sample: undefined },
          same: { kind: "string", sample: "p" },
          nul: { kind: "other", sample: undefined },
          ref: { kind: "other", sample: undefined },
          via: { kind: "other", sample: undefined },
        },
        open: false,
      },
    ]);
  });

  it("reads declarations outside a module block too", () => {
    const top = eventSchemas("interface B { id: string }\ntype EngineResultOf = { 'a.one': B };", "EngineResultOf");

    expect(top).toEqual({ "a.one": [{ required: { id: text }, open: false }] });
  });

  it("throws, naming the map, when the alias is missing or is not a type literal", () => {
    expect(() => eventSchemas("type Other = {};", "EngineEventOf")).toThrow("EngineEventOf");

    expect(() => eventSchemas("type EngineResultOf = Foo;", "EngineResultOf")).toThrow("EngineResultOf");
  });

  it("throws the first parse error", () => {
    expect(() => eventSchemas("type = ;", "EngineEventOf")).toThrow("does not parse");
  });
});

const DTS = readFileSync(new URL("../../../../types/claude-code.d.ts", import.meta.url), "utf8");
const VERSION = /^\/\/ Written by Claude Code (\d+\.\d+\.\d+)\.$/m.exec(DTS)?.[1] ?? "unknown";
const RESULTS = eventSchemas(DTS, "EngineResultOf");
const INPUTS = eventSchemas(DTS, "EngineEventOf");

const EVENT_NAME = /^[a-z]+\.[a-zA-Z]+$/;

const UNCHECKED_RESULTS: ReadonlyArray<string> = [
  "plugin.register",
  "turn.step",
  "ui.input",
  "ui.press",
  "ui.select",
];

const UNCHECKED_INPUTS: ReadonlyArray<string> = [
  "agent.spawn",
  "command.run",
  "engine.create",
  "plugin.register",
  "prompt.autocomplete",
  "prompt.change",
  "prompt.mention",
  "session.append",
  "session.attach",
  "session.detach",
  "session.end",
  "session.measure",
  "session.state",
  "session.stop",
  "telemetry.log",
  "telemetry.mark",
  "tool.check",
  "tool.judge",
  "tool.offer",
  "turn.step",
  "ui.fault",
  "ui.focus",
  "ui.input",
  "ui.key",
  "ui.message",
  "ui.offer",
  "ui.pointer",
  "ui.press",
  "ui.scroll",
  "ui.select",
  "ui.tip",
  "vcs.detect",
  "vcs.diff",
  "vcs.isolate",
  "vcs.list",
  "vcs.release",
  "vcs.status",
];

const STRICTER_THAN_DECLARED: Readonly<Record<string, string>> = {};

const NOT_PROBED =
  "#341: the input rule checks fewer members than the declaration requires; not tightened without an engine probe";

const LOOSER_THAN_DECLARED = {
  "input:agent.offer.description": NOT_PROBED,
  "input:agent.offer.source": NOT_PROBED,
  "input:agent.report.agentId": NOT_PROBED,
  "input:agent.report.status": NOT_PROBED,
  "input:agent.report.subagentType": NOT_PROBED,
  "input:attribution.text.text": NOT_PROBED,
  "input:command.describe.command": NOT_PROBED,
  "input:command.describe.immediate": NOT_PROBED,
  "input:command.describe.isHidden": NOT_PROBED,
  "input:config.describe.isHidden": NOT_PROBED,
  "input:config.describe.key": NOT_PROBED,
  "input:prompt.compose.model": NOT_PROBED,
  "input:prompt.edit.cursor": NOT_PROBED,
  "input:prompt.edit.end": NOT_PROBED,
  "input:prompt.edit.start": NOT_PROBED,
  "input:prompt.fill.mode": NOT_PROBED,
  "input:prompt.submit.wait": NOT_PROBED,
  "input:session.send.text": NOT_PROBED,
  "input:session.start.isInteractive": NOT_PROBED,
  "input:skill.prompt.text": NOT_PROBED,
  "input:tool.describe.description": NOT_PROBED,
  "input:turn.start.text": NOT_PROBED,
} satisfies Readonly<Record<string, string>>;

const UNPROBEABLE: ReadonlyArray<string> = [
  "input:config.set",
  "input:prompt.context",
  "input:session.compact",
  "result:prompt.attachment",
  "result:prompt.autocomplete",
  "result:prompt.compose",
  "result:prompt.context",
  "result:prompt.section",
  "result:session.state",
];

const RELAYS: ReadonlyArray<Relay> = [
  { called: false, own: false },
  { called: false, own: true },
  { called: true, own: false },
  { called: true, own: true },
];

interface Side {
  readonly name: "result" | "input";
  readonly schemas: EventSchemas;
  readonly ruled: ReadonlySet<string>;
  readonly unchecked: ReadonlyArray<string>;
  readonly probe: (event: string, value: unknown) => ReadonlyArray<string | undefined>;
}

const ruledEvents = (rules: Readonly<Record<string, unknown>>): ReadonlySet<string> =>
  new Set(Object.entries(rules).filter(([, rule]) => rule !== undefined).map(([event]) => event));

const SIDES: ReadonlyArray<Side> = [
  {
    name: "result",
    schemas: RESULTS,
    ruled: ruledEvents(RESULT_RULES),
    unchecked: UNCHECKED_RESULTS,
    probe: (event, value) => RELAYS.map((relay) => invalid(event, value, relay)),
  },
  {
    name: "input",
    schemas: INPUTS,
    ruled: ruledEvents(INPUT_RULES),
    unchecked: UNCHECKED_INPUTS,
    probe: (event, value) => [inputInvalid(event, value)],
  },
];

const remedy = (what: string): string =>
  `${what} (claude-code.d.ts of Claude Code ${VERSION}; review the rules in rules.ts, then update the lists in this test)`;

const alternativesOf = (side: Side, event: string): ReadonlyArray<Alternative> => side.schemas[event] ?? [];

const declared = (side: Side): ReadonlyArray<string> =>
  Object.entries(side.schemas)
    .filter(([, alts]) => alts.every((alt) => !alt.open) && alts.some((alt) => Object.keys(alt.required).length > 0))
    .map(([event]) => event)
    .toSorted();

const sampled = (alt: Alternative): Record<string, unknown> =>
  Object.fromEntries(
    Object.entries(alt.required).filter(([, member]) => member.sample !== undefined).map((
      [name, member],
    ) => [name, member.sample]),
  );

const isComplete = (alt: Alternative): boolean =>
  !alt.open && Object.values(alt.required).every((member) => member.sample !== undefined);

const accepted = (side: Side, event: string, value: unknown): boolean =>
  side.probe(event, value).some((reason) => reason === undefined);

const stricter = (side: Side): ReadonlyArray<string> =>
  [...side.ruled]
    .flatMap((event) =>
      alternativesOf(side, event).some((alt) => isComplete(alt) && !accepted(side, event, sampled(alt)))
        ? [`${side.name}:${event}`]
        : []
    )
    .toSorted();

const singleClosed = (side: Side, event: string): Alternative | undefined => {
  const alts = alternativesOf(side, event);
  const only = alts[0];

  return alts.length === 1 && only !== undefined && !only.open ? only : undefined;
};

const unprobeable = (side: Side): ReadonlyArray<string> =>
  [...side.ruled].flatMap((event) => {
    const only = singleClosed(side, event);

    return only !== undefined && !accepted(side, event, sampled(only)) ? [`${side.name}:${event}`] : [];
  }).toSorted();

const looser = (side: Side): ReadonlyArray<string> =>
  [...side.ruled].flatMap((event) => {
    const only = singleClosed(side, event);

    if (only === undefined || !accepted(side, event, sampled(only))) {
      return [];
    }

    return Object.entries(only.required)
      .filter(([, member]) => member.sample !== undefined)
      .filter(([name]) =>
        accepted(side, event, Object.fromEntries(Object.entries(sampled(only)).filter(([key]) => key !== name)))
      )
      .map(([name]) => `${side.name}:${event}.${name}`);
  }).toSorted();

const exempted = (map: Readonly<Record<string, string>>, side: Side): ReadonlyArray<string> =>
  Object.keys(map).filter((key) => key.startsWith(`${side.name}:`)).toSorted();

describe("rules against the pinned declaration", () => {
  for (const side of SIDES) {
    describe(`${side.name} rules`, () => {
      it("the declaration parses into events", () => {
        const events = Object.keys(side.schemas);

        expect(events.length).toBeGreaterThan(0);

        for (const event of events) {
          expect(event).toMatch(EVENT_NAME);
        }
      });

      it("every ruled event is declared", () => {
        const undeclared = [...side.ruled].filter((event) => !Object.hasOwn(side.schemas, event)).toSorted();

        assert.deepEqual(undeclared, [], remedy(`a rule for an event the declaration lacks (${side.name})`));
      });

      it("every declared event with required members has a rule or is listed as unchecked", () => {
        const unlisted = declared(side).filter((event) => !side.ruled.has(event));

        assert.deepEqual(
          unlisted.filter((event) => !side.unchecked.includes(event)),
          [],
          remedy(
            `new events in the declaration (${side.name}): add a rule, or paste this list into the UNCHECKED list: ${
              JSON.stringify(unlisted)
            }`,
          ),
        );
      });

      it("the unchecked list stays exact and sorted", () => {
        const stale = side.unchecked.filter((event) => side.ruled.has(event) || !declared(side).includes(event));

        assert.deepEqual(
          stale,
          [],
          remedy(`unchecked entries that are now ruled or no longer declared (${side.name})`),
        );

        expect([...side.unchecked]).toEqual(side.unchecked.toSorted());
      });

      it("no rule rejects a value the declaration accepts, except the listed ones", () => {
        assert.deepEqual(
          stricter(side),
          exempted(STRICTER_THAN_DECLARED, side),
          remedy(`rules stricter than the declaration (${side.name}): file an issue, then list "${side.name}:<event>"`),
        );
      });

      it("every probed event accepts its own sample, except the listed ones", () => {
        assert.deepEqual(
          unprobeable(side),
          UNPROBEABLE.filter((key) => key.startsWith(`${side.name}:`)),
          remedy(`events whose sample the rule rejects, so no member can be probed (${side.name})`),
        );
      });

      it("no rule accepts a value that lacks a declared member, except the listed ones", () => {
        assert.deepEqual(
          looser(side),
          exempted(LOOSER_THAN_DECLARED, side),
          remedy(
            `rules looser than the declaration (${side.name}): file an issue, then list "${side.name}:<event>.<member>"`,
          ),
        );
      });
    });
  }

  it("justifies every exemption with a filed issue and a reason", () => {
    for (const [key, reason] of [...Object.entries(STRICTER_THAN_DECLARED), ...Object.entries(LOOSER_THAN_DECLARED)]) {
      assert.match(reason, /^#\d+: \S/, `exemption ${key} needs "#<issue number>: <reason>"`);
    }
  });
});

describe("the pinned declaration", () => {
  it("names the Claude Code version that wrote it on its first line", () => {
    expect(DTS.split(/\r?\n/)[0]).toMatch(/^\/\/ Written by Claude Code \d+\.\d+\.\d+\.$/);
  });

  it("is the Claude Code version the README Compatibility table names", () => {
    const readme = readFileSync(new URL("../../README.md", import.meta.url), "utf8");
    const section = readme.slice(readme.indexOf("## Compatibility"));

    expect(section, `update the Compatibility table to Claude Code ${VERSION}`).toContain(`${VERSION} (Claude Code)`);
  });
});
