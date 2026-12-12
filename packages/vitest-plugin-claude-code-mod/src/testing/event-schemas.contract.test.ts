/* oxlint-disable quality/no-unsafe-dictionary-type -- the schema tables and the exemption maps are keyed by event and member names */
import { readFileSync } from "node:fs";
import { assert, describe, expect, it } from "vitest";
import type { Alternative, EventSchemas } from "./event-schemas.js";
import { eventSchemas } from "./event-schemas.js";
import type { Relay } from "./rules.js";
import { INPUT_RULES, inputInvalid, invalid, RESULT_RULES } from "./rules.js";

const DTS = readFileSync(new URL("../../../../types/claude-code.d.ts", import.meta.url), "utf8");
const VERSION = /^\/\/ Written by Claude Code (\d+\.\d+\.\d+)\.$/m.exec(DTS)?.[1] ?? "unknown";
const RESULTS = eventSchemas(DTS, "EngineResultOf");
const INPUTS = eventSchemas(DTS, "EngineEventOf");

const EVENT_NAME = /^[a-z]+\.[a-zA-Z]+$/;

const UNCHECKED_RESULTS: ReadonlyArray<string> = [
  "plugin.register",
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

const ENGINE_ACCEPTS =
  "#341: probed with claude plugin test 2.1.346: the engine accepts a next() argument that omits this member (a changed one is rejected where the rule says so), so the kit does too";

const LOOSER_THAN_DECLARED = {
  "input:prompt.fill.mode": ENGINE_ACCEPTS,
  "input:session.start.isInteractive": ENGINE_ACCEPTS,
  "input:turn.start.text": ENGINE_ACCEPTS,
} satisfies Readonly<Record<string, string>>;

const RULED_OPS: ReadonlySet<string> = new Set(["result:process.spawn"]);

const UNPROBEABLE: ReadonlyArray<string> = [
  "input:config.set",
  "input:prompt.compose",
  "input:prompt.context",
  "input:session.compact",
  "result:prompt.attachment",
  "result:prompt.autocomplete",
  "result:prompt.compose",
  "result:prompt.context",
  "result:prompt.section",
  "result:session.state",
  "result:turn.step",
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
  readonly probe: (event: string, value: unknown, original?: unknown) => ReadonlyArray<string | undefined>;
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
    probe: (event, value, original) => [inputInvalid(event, value, original)],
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

const accepted = (side: Side, event: string, value: unknown, original?: unknown): boolean =>
  side.probe(event, value, original).some((reason) => reason === undefined);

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
        accepted(
          side,
          event,
          Object.fromEntries(Object.entries(sampled(only)).filter(([key]) => key !== name)),
          sampled(only),
        )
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
        const undeclared = [...side.ruled]
          .filter((event) => !Object.hasOwn(side.schemas, event) && !RULED_OPS.has(`${side.name}:${event}`))
          .toSorted();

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
