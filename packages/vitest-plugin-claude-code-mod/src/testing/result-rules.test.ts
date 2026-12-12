/* oxlint-disable vitest/no-standalone-expect, quality/no-unknown-returns, unicorn/no-array-fill-with-reference-type -- the rows call `$.prompt.fill`, a method name the rule mistakes for Array#fill; tests are declared through the kit's own test, which the rule does not recognise as a test block; the answers are deliberately malformed, which the typed on rejects */
import { expect, test as vitest } from "vitest";
import type { Body, TestOptions } from "./api-types.js";
import { createKit } from "./kit.js";

type Api = Parameters<Body>[0];

interface Row {
  event: string;
  call: ($: Api) => Promise<unknown>;
  valid: ReadonlyArray<unknown>;
  violating: ReadonlyArray<readonly [answer: unknown, reason: string]>;
}

const probe = new URL("./mods/probe.ts", import.meta.url);
const { test } = createKit({ modules: [probe], plugin: "probe" });

const DECISION = "no { decision } (one of allow, ask, deny)";
const UNREADABLE = "a result the site cannot read";
const NEITHER = "neither { result } nor { deny }";
const DESCRIPTION = "no { description } (a string)";
const OFFERED = "no { isOffered } (a boolean)";
const SPAWN = "neither { model } nor { deny }";
const REPORT = "neither { text } nor { consumed }";
const NOT_OBJECT = "something that is not a result object";
const SHOWN = "no { isShown } (a boolean)";
const TIP =
  "a tip that is not { text, id, label? } (a text that is not blank, of at most 500 characters, an id of 1 to 64 letters, digits, \".\", \"_\" or \"-\")";
const RENDER = "something that is not a tree element";
const FILL = "no { isFilled } (true or false)";
const SUGGEST = "no { isShown } (true or false)";
const EDIT = "no { text, cursor } (a string and a whole offset)";
const CHANGE = "no { text }";
const AUTOCOMPLETE = "no { suggestions } (a list)";
const SECTION = "no { text } (a string, or null to leave the section out)";
const CONTEXT = "no { blocks } (a list of { name, text })";
const COMPOSE = "no { sections } (a list of { id, text, scope })";
const ATTACHMENT = "no { text } (a string, or null to leave the attachment out)";
const MENTION = "neither { type } nor { deny }";
const SUBMIT = "neither { text } nor { drop }";
const CONFIG_VALUE = "a value that is not a boolean, a string, a number or a list of strings";
const VALUE_OR_DENY = "neither { value } nor { deny }";
const LABEL = "no { label } (a non-empty string)";
const TEXT = "no { text } (a string)";
const NO_VCS = "no { vcs } (a short lowercase slug)";
const NO_COPIES = "something that is not a list of { path, vcs }";
const NO_CHANGES = "changes that are not a list of { path, state } (modified, added, deleted, untracked, conflict)";
const NO_DIFF = "no { base, files } (a label, and each file once, as VcsDiffFile)";
const NO_COPY = "neither { path, vcs } nor { deny }";
const NO_RELEASE = "neither { isReleased: true } nor { kept }";
const START = "no { cwd }";
const NO_NEXT = "an answer without next (the row is kept; next(e) keeps it)";
const DENY_AFTER_NEXT = "a deny after next stored the row (refuse in place of next)";
const DENIED_ROW = "a deny of a row the engine appends (only a plugin's own append is refused)";
const SEND = "no { isDelivered } (true or false)";
const COMPACT = "neither { messages } nor { skip }";
const LOAD = "neither { skip } nor the { id } next() answered";
const CLIENT = "no { clientId }";
const CHANGED = "no { changed }";
const STOPPED = "no { isTurnRunning }";
const STATUS = "no { status }";
const SESSION_ID = "no { sessionId }";
const TURN_ID = "no { turnId }";
const TURN_TEXT = "no { text }";
const SITE = { component: "Pane", requestId: "x" };
const provider = { plugin: "engine", tier: "core" };

const decisions: ReadonlyArray<unknown> = [{ decision: "allow" }, { decision: "ask" }, { decision: "deny" }];
const undecided: Row["violating"] = [
  [{}, DECISION],
  [{ decision: "maybe" }, DECISION],
  [null, UNREADABLE],
  ["allow", UNREADABLE],
];

const valueOrDeny: Row["violating"] = [
  [{}, VALUE_OR_DENY],
  [{ result: 5 }, VALUE_OR_DENY],
  [null, NOT_OBJECT],
  ["x", NOT_OBJECT],
];
const textual: Row["violating"] = [
  [{}, TEXT],
  [{ text: 1 }, TEXT],
  [{ value: "t" }, TEXT],
  [null, NOT_OBJECT],
  ["x", NOT_OBJECT],
];

const unanswered = (reason: string): Row["violating"] => [
  [{}, reason],
  [{ value: 5 }, reason],
  [{ result: 5 }, reason],
  [{ deny: "x" }, reason],
  [null, NOT_OBJECT],
  ["x", NOT_OBJECT],
];

const rows: ReadonlyArray<Row> = [
  {
    event: "tool.check",
    call: ($) => $.tool.check({ tool: "Bash", input: {} }),
    valid: decisions,
    violating: undecided,
  },
  {
    event: "tool.judge",
    call: ($) => $.tool.judge({ tool: "Bash", input: {} }),
    valid: decisions,
    violating: undecided,
  },
  {
    event: "tool.run",
    call: ($) => $.tool.run({ tool: "Bash", command: "ls" }),
    valid: [{ result: "x" }, { deny: "no" }],
    violating: [[{ value: "x" }, NEITHER], [null, NEITHER]],
  },
  {
    event: "tool.describe",
    call: ($) => $.tool.describe({ tool: "Bash", description: "d", provider }),
    valid: [{ description: "d" }],
    violating: [[{}, DESCRIPTION], [{ description: 1 }, DESCRIPTION], [null, DESCRIPTION], ["d", DESCRIPTION]],
  },
  {
    event: "tool.offer",
    call: ($) => $.tool.offer({ tool: "Bash", provider, for: "list" }),
    valid: [{ isOffered: true }, { isOffered: false }],
    violating: [[{}, OFFERED], [{ isOffered: "yes" }, OFFERED], [null, NOT_OBJECT], ["yes", NOT_OBJECT]],
  },
  {
    event: "agent.offer",
    call: ($) => $.agent.offer({ agent: "Explore", description: "d", source: "built-in", provider }),
    valid: [{ isOffered: true }, { isOffered: false }],
    violating: [[{}, OFFERED], [{ isOffered: "yes" }, OFFERED], [null, NOT_OBJECT], ["yes", NOT_OBJECT]],
  },
  {
    event: "agent.spawn",
    call: ($) =>
      $.agent.spawn({
        tool_use_id: "t",
        prompt: "p",
        description: "d",
        subagentType: "Explore",
        provider,
        parentModel: "m",
      }),
    valid: [{ model: "m" }, { model: "m", result: { agentId: "a" } }, { deny: "no" }],
    violating: [
      [{}, SPAWN],
      [{ value: "x" }, SPAWN],
      [{ result: { agentId: "a" } }, SPAWN],
      [null, NOT_OBJECT],
      ["x", NOT_OBJECT],
    ],
  },
  {
    event: "agent.report",
    call: ($) => $.agent.report({ agentId: "a", subagentType: "Explore", provider, status: "completed", text: "t" }),
    valid: [{ text: "x" }, { consumed: "seen" }],
    violating: [
      [{}, REPORT],
      [{ value: "x" }, REPORT],
      [{ result: "x" }, REPORT],
      [{ deny: "no" }, REPORT],
      [null, NOT_OBJECT],
      ["x", NOT_OBJECT],
    ],
  },
  {
    event: "ui.tip",
    call: ($) => $.ui.tip({ candidates: [] }),
    valid: [
      { id: null },
      { id: "t", text: "x" },
      { id: "x" },
      { id: "x", label: 3 },
      { id: "x", text: undefined },
      { id: "x", text: "t", label: "l" },
      { id: "x", text: "t", label: 3 },
      { id: "a.b_c-1", text: "t" },
      { id: "a".repeat(64), text: "a".repeat(500) },
    ],
    violating: [
      [{}, UNREADABLE],
      [{ value: "x" }, UNREADABLE],
      [{ result: "x" }, UNREADABLE],
      [{ deny: "no" }, UNREADABLE],
      [null, NOT_OBJECT],
      ["x", NOT_OBJECT],
      [{ id: "x", text: 5 }, TIP],
      [{ id: null, text: "x" }, TIP],
      [{ text: "x" }, TIP],
      [{ id: "x", text: "   " }, TIP],
      [{ id: "x", text: "" }, TIP],
      [{ id: "x", text: "a".repeat(501) }, TIP],
      [{ id: "", text: "t" }, TIP],
      [{ id: "a".repeat(65), text: "t" }, TIP],
      [{ id: "bad id", text: "t" }, TIP],
    ],
  },
  {
    event: "ui.offer",
    call: ($) => $.ui.offer({ kind: "hint", place: "toast", id: "stash-hint" }),
    valid: [{ isShown: true }, { isShown: false }],
    violating: [
      [{}, SHOWN],
      [{ isShown: "yes" }, SHOWN],
      [{ deny: "no" }, SHOWN],
      [null, NOT_OBJECT],
      ["x", NOT_OBJECT],
    ],
  },
  {
    event: "ui.scroll",
    call: ($) => $.ui.scroll({ component: "Pane", requestId: "x", offset: 0, by: 1 }),
    valid: [{}, { deny: "no-surface" }],
    violating: [[null, NOT_OBJECT], ["x", NOT_OBJECT]],
  },
  {
    event: "ui.focus",
    call: ($) => $.ui.focus({ component: "Pane", requestId: "x", origin: { kind: "key" } }),
    valid: [{}, { deny: "no-surface" }],
    violating: [[null, NOT_OBJECT], ["x", NOT_OBJECT]],
  },
  {
    event: "prompt.fill",
    call: ($) => $.prompt.fill({ text: "x", mode: "insert" }),
    valid: [{ isFilled: true }, { isFilled: false }],
    violating: [
      [{}, FILL],
      [{ isFilled: "yes" }, FILL],
      [{ value: 5 }, FILL],
      [{ result: 5 }, FILL],
      [{ deny: "x" }, FILL],
      [null, NOT_OBJECT],
      ["x", NOT_OBJECT],
    ],
  },
  {
    event: "prompt.suggest",
    call: ($) => $.prompt.suggest({ text: "x" }),
    valid: [{ isShown: true }, { isShown: false }],
    violating: [
      [{}, SUGGEST],
      [{ isShown: "yes" }, SUGGEST],
      [{ value: 5 }, SUGGEST],
      [{ result: 5 }, SUGGEST],
      [{ deny: "x" }, SUGGEST],
      [null, NOT_OBJECT],
      ["x", NOT_OBJECT],
    ],
  },
  {
    event: "prompt.edit",
    call: ($) => $.prompt.edit({ text: "x", inputText: "", cursor: 0, start: 0, end: 0 }),
    valid: [{ text: "t", cursor: 0 }, { text: "", cursor: 3 }],
    violating: [
      [{}, EDIT],
      [{ text: "t" }, EDIT],
      [{ cursor: 0 }, EDIT],
      [{ text: "t", cursor: 1.5 }, EDIT],
      [{ text: "t", cursor: "0" }, EDIT],
      [{ text: "t", cursor: -1 }, EDIT],
      [{ deny: "x" }, EDIT],
      [null, NOT_OBJECT],
      ["x", NOT_OBJECT],
    ],
  },
  {
    event: "prompt.change",
    call: ($) => $.prompt.change({ text: "x" }),
    valid: [{ text: "t" }],
    violating: [
      [{}, CHANGE],
      [{ text: 1 }, CHANGE],
      [{ value: 5 }, CHANGE],
      [{ deny: "x" }, CHANGE],
      [null, NOT_OBJECT],
      ["x", NOT_OBJECT],
    ],
  },
  {
    event: "prompt.autocomplete",
    call: ($) => $.prompt.autocomplete({ text: "#" }),
    valid: [{ suggestions: [] }, { suggestions: [{ text: "#1" }] }],
    violating: [
      [{}, AUTOCOMPLETE],
      [{ suggestions: "x" }, AUTOCOMPLETE],
      [{ deny: "x" }, AUTOCOMPLETE],
      ["x", AUTOCOMPLETE],
      [null, UNREADABLE],
    ],
  },
  {
    event: "prompt.section",
    call: ($) => $.prompt.section({ name: "memory" }),
    valid: [{ text: "t" }, { text: null }],
    violating: [
      [{}, SECTION],
      [{ text: 1 }, SECTION],
      [{ deny: "x" }, SECTION],
      [null, NOT_OBJECT],
      ["x", NOT_OBJECT],
    ],
  },
  {
    event: "prompt.context",
    call: ($) => $.prompt.context({ blocks: [] }),
    valid: [{ blocks: [] }, { blocks: [{ name: "n", text: "t" }] }],
    violating: [
      [{}, CONTEXT],
      [{ blocks: "x" }, CONTEXT],
      [{ blocks: [{ name: "n" }] }, CONTEXT],
      [{ blocks: [null] }, CONTEXT],
      [{ deny: "x" }, CONTEXT],
      [null, CONTEXT],
      ["x", CONTEXT],
    ],
  },
  {
    event: "prompt.compose",
    call: ($) =>
      $.prompt.compose({ promptModel: "m", model: "m", outputStyle: null, tools: [], traits: [], surfaces: [] }),
    valid: [{ sections: [] }, { sections: [{ id: "a:b", text: "t", scope: "session" }] }],
    violating: [
      [{}, COMPOSE],
      [{ sections: "x" }, COMPOSE],
      [{ sections: [{ id: "a", text: "t" }] }, COMPOSE],
      [{ deny: "x" }, COMPOSE],
      ["x", COMPOSE],
      [null, UNREADABLE],
    ],
  },
  {
    event: "prompt.attachment",
    call: ($) => $.prompt.attachment({ type: "file", text: "x" }),
    valid: [{ text: "t" }, { text: null }],
    violating: [
      [{}, ATTACHMENT],
      [{ text: 1 }, ATTACHMENT],
      [{ deny: "x" }, ATTACHMENT],
      [null, NOT_OBJECT],
      ["x", NOT_OBJECT],
    ],
  },
  {
    event: "prompt.mention",
    call: ($) => $.prompt.mention({ text: "x" }),
    valid: [{ type: "file" }, { deny: "secret" }],
    violating: [
      [{}, MENTION],
      [{ value: 5 }, MENTION],
      [{ result: 5 }, MENTION],
      [null, NOT_OBJECT],
      ["x", NOT_OBJECT],
    ],
  },
  {
    event: "prompt.submit",
    call: ($) => $.prompt.submit({ text: "x", wait: false }),
    valid: [{ text: "t" }, { drop: true }],
    violating: [
      [{}, SUBMIT],
      [{ value: 5 }, SUBMIT],
      [{ deny: "x" }, SUBMIT],
      [null, UNREADABLE],
      ["x", NOT_OBJECT],
    ],
  },
  {
    event: "command.describe",
    call: ($) => $.command.describe({ command: "go", description: "d", isHidden: false }),
    valid: [{ description: "d" }, { description: "d", isHidden: true }],
    violating: [
      [{}, DESCRIPTION],
      [{ description: 1 }, DESCRIPTION],
      [null, DESCRIPTION],
      ["x", DESCRIPTION],
    ],
  },
  {
    event: "command.run",
    call: ($) => $.command.run({ command: "go" }),
    valid: [{}, { text: "t" }, { deny: "no" }, "done"],
    violating: [[null, UNREADABLE]],
  },
  {
    event: "config.set",
    call: ($) => $.config.set({ key: "verbose", value: true }),
    valid: [{ value: true }, { value: "dark" }, { value: 5 }, { value: ["a", "b"] }, { value: [] }, { deny: "no" }],
    violating: [
      [{}, CONFIG_VALUE],
      [{ result: 5 }, CONFIG_VALUE],
      [{ value: null }, CONFIG_VALUE],
      [{ value: {} }, CONFIG_VALUE],
      [{ value: [1] }, CONFIG_VALUE],
      [null, NOT_OBJECT],
      ["x", NOT_OBJECT],
    ],
  },
  {
    event: "config.describe",
    call: ($) => $.config.describe({ key: "verbose", label: "Verbose", isHidden: false }),
    valid: [{ label: "L" }, { label: "L", description: "d", isHidden: true }],
    violating: [
      [{}, LABEL],
      [{ label: "" }, LABEL],
      [{ label: 1 }, LABEL],
      [null, LABEL],
      ["x", LABEL],
    ],
  },
  {
    event: "telemetry.log",
    call: ($) => $.telemetry.log({ to: "anthropic", event: "e" }),
    valid: [{ value: 1 }, { deny: "no" }],
    violating: valueOrDeny,
  },
  {
    event: "telemetry.mark",
    call: ($) => $.telemetry.mark({ feature: "learn_page", kind: "sad" }),
    valid: [{ value: 1 }, { deny: "no" }],
    violating: valueOrDeny,
  },
  {
    event: "skill.prompt",
    call: ($) => $.skill.prompt({ skill: "commit", text: "t" }),
    valid: [{ text: "t" }, { text: "" }],
    violating: textual,
  },
  {
    event: "attribution.text",
    call: ($) => $.attribution.text({ kind: "commit", text: "t" }),
    valid: [{ text: "t" }, { text: "" }],
    violating: textual,
  },
  {
    event: "vcs.detect",
    call: ($) => $.vcs.detect({ path: "/repo" }),
    valid: [
      null,
      {
        vcs: "git",
        root: "/repo",
        mainRoot: null,
        revision: "a1",
        branch: "main",
        defaultBranch: "main",
        remote: null,
      },
      { vcs: "hg" },
    ],
    violating: [
      [{}, NO_VCS],
      [[], NO_VCS],
      [{ vcs: 1 }, NO_VCS],
      [{ vcs: "Git" }, NO_VCS],
      [{ vcs: "" }, NO_VCS],
      [{ vcs: "git status" }, NO_VCS],
      [{ deny: "x" }, NO_VCS],
      ["git", NOT_OBJECT],
    ],
  },
  {
    event: "vcs.diff",
    call: ($) => $.vcs.diff({ path: "/repo", vcs: "git", base: "head" }),
    valid: [
      { base: "head", files: [] },
      {
        base: "main",
        files: [{ path: "a.ts", renamedFrom: null, added: 1, removed: 0, isBinary: false, isUntracked: false }],
      },
      { unknown: "no git" },
      { unknown: null },
    ],
    violating: [
      [{}, NO_DIFF],
      [{ base: "b" }, NO_DIFF],
      [{ files: [] }, NO_DIFF],
      [{ base: 1, files: [] }, NO_DIFF],
      [{ base: "b", files: "x" }, NO_DIFF],
      [{ base: "b", files: [{}] }, NO_DIFF],
      [{ base: "b", files: [null] }, NO_DIFF],
      [{ base: "b", files: [{ path: "a" }, { path: "a" }] }, NO_DIFF],
      [null, NOT_OBJECT],
      ["x", NOT_OBJECT],
    ],
  },
  {
    event: "vcs.isolate",
    call: ($) => $.vcs.isolate({ name: "w", from: "/repo", for: "session", base: "head" }),
    valid: [{ path: "/w", vcs: "git" }, { path: "/w", vcs: "git", branch: "b", revision: "r" }, { deny: "no" }],
    violating: [
      [{}, NO_COPY],
      [{ path: "/w" }, NO_COPY],
      [{ vcs: "git" }, NO_COPY],
      [{ path: 1, vcs: "git" }, NO_COPY],
      [{ result: 1 }, NO_COPY],
      [null, NOT_OBJECT],
      ["x", NOT_OBJECT],
    ],
  },
  {
    event: "vcs.list",
    call: ($) => $.vcs.list({ path: "/repo" }),
    valid: [[], [{ path: "/w", vcs: "git" }], [{ path: "/w", vcs: "git", branch: "b" }]],
    violating: [
      [null, NO_COPIES],
      [{}, NO_COPIES],
      ["x", NO_COPIES],
      [[null], NO_COPIES],
      [["x"], NO_COPIES],
      [[{ path: "/w" }], NO_COPIES],
      [[{ vcs: "git" }], NO_COPIES],
      [[{ path: 1, vcs: "git" }], NO_COPIES],
    ],
  },
  {
    event: "vcs.status",
    call: ($) => $.vcs.status({ path: "/repo" }),
    valid: [
      { changes: [], unpublished: 0 },
      { changes: [{ path: "a", state: "modified" }], unpublished: 1 },
      {
        changes: [
          { path: "a", state: "modified" },
          { path: "b", state: "added" },
          { path: "c", state: "deleted" },
          { path: "d", state: "untracked" },
          { path: "e", state: "conflict" },
        ],
        unpublished: 0,
      },
      { unknown: "why" },
    ],
    violating: [
      [{}, NO_CHANGES],
      [{ changes: "x" }, NO_CHANGES],
      [{ changes: [null] }, NO_CHANGES],
      [{ changes: [{ state: "added" }] }, NO_CHANGES],
      [{ changes: [{ path: "a", state: "weird" }] }, NO_CHANGES],
      [{ unknown: null }, NO_CHANGES],
      [null, NOT_OBJECT],
      ["x", NOT_OBJECT],
    ],
  },
  {
    event: "vcs.release",
    call: ($) => $.vcs.release({ path: "/w", name: "w", vcs: "git", isDiscard: false, reason: "done" }),
    valid: [{ isReleased: true }, { isReleased: true, note: "shelved" }, { kept: "dirty" }],
    violating: [
      [{}, NO_RELEASE],
      [{ isReleased: false }, NO_RELEASE],
      [{ isReleased: "yes" }, NO_RELEASE],
      [{ note: "n" }, NO_RELEASE],
      [null, NOT_OBJECT],
      ["x", NOT_OBJECT],
    ],
  },
  {
    event: "session.start",
    call: ($) => $.session.start({ cwd: "/p", surface: "terminal", isInteractive: true }),
    valid: [{ cwd: "/p" }],
    violating: [...unanswered(START), [{ cwd: 5 }, START]],
  },
  {
    event: "session.receive",
    call: ($) => $.session.receive({ origin: { kind: "user" }, text: "t" }),
    valid: [{ text: "t" }, { consumed: "muted" }],
    violating: unanswered(REPORT),
  },
  {
    event: "session.append",
    call: ($) =>
      $.session.append({
        message: { role: "user", content: "hi" },
        door: "prompt",
        origin: { kind: "user" },
        uuid: "u",
      }),
    valid: [],
    violating: [
      [{}, NO_NEXT],
      [{ value: 5 }, NO_NEXT],
      [{ result: 5 }, NO_NEXT],
      [{ message: {}, uuid: "u" }, NO_NEXT],
      [{ deny: "x" }, DENIED_ROW],
      [null, NOT_OBJECT],
      ["x", NOT_OBJECT],
    ],
  },
  {
    event: "session.send",
    call: ($) => $.session.send({ to: "s", text: "t" }),
    valid: [{ isDelivered: true }, { isDelivered: false, reason: "no" }],
    violating: [...unanswered(SEND), [{ isDelivered: "yes" }, SEND]],
  },
  {
    event: "session.compact",
    call: ($) => $.session.compact({ messages: [] }),
    valid: [{ messages: [] }, { skip: "off" }],
    violating: unanswered(COMPACT),
  },
  {
    event: "session.load",
    call: ($) => $.session.load({ id: "s" }),
    valid: [{ skip: "on hold" }],
    violating: [...unanswered(LOAD), [{ id: "x" }, LOAD]],
  },
  {
    event: "session.attach",
    call: ($) => $.session.attach({ surface: "terminal", clientId: "c" }),
    valid: [{ clientId: "c" }],
    violating: [...unanswered(CLIENT), [{ clientId: 5 }, CLIENT]],
  },
  {
    event: "session.detach",
    call: ($) => $.session.detach({ surface: "terminal", clientId: "c", reason: "detach" }),
    valid: [{ clientId: "c" }],
    violating: [...unanswered(CLIENT), [{ clientId: 5 }, CLIENT]],
  },
  {
    event: "session.measure",
    call: ($) => $.session.measure({ context: {}, rateLimits: [] }),
    valid: [{ changed: [] }],
    violating: [...unanswered(CHANGED), [{ changed: "x" }, CHANGED]],
  },
  {
    event: "session.stop",
    call: ($) => $.session.stop({ isTurnRunning: false }),
    valid: [{ isTurnRunning: false }],
    violating: [...unanswered(STOPPED), [{ isTurnRunning: "yes" }, STOPPED]],
  },
  {
    event: "session.state",
    call: ($) => $.session.state({ status: "idle" }),
    valid: [{ status: "idle" }],
    violating: [...unanswered(STATUS), [{ status: 5 }, STATUS]],
  },
  {
    event: "session.end",
    call: ($) => $.session.end({ reason: "other", sessionId: "s", resume: {} }),
    valid: [{ sessionId: "s" }],
    violating: [...unanswered(SESSION_ID), [{ sessionId: 5 }, SESSION_ID]],
  },
  {
    event: "turn.start",
    call: ($) => $.turn.start({ text: "x", turnId: "t" }),
    valid: [{ turnId: "t" }],
    violating: [...unanswered(TURN_ID), [{ turnId: 5 }, TURN_ID]],
  },
  {
    event: "turn.complete",
    call: ($) => $.turn.complete({ turnId: "t", reason: "answer", answer: "a", durationMs: 1, isAborted: false }),
    valid: [{ text: "t" }],
    violating: [...unanswered(TURN_TEXT), [{ text: 5 }, TURN_TEXT]],
  },
];

const escaped = (s: string): string => s.replaceAll(/[.*+?^${}()|[\]\\]/g, String.raw`\$&`);

const skipped = (plugin: string, event: string, reason: string): RegExp =>
  new RegExp(
    `the engine reported:\\n(?: {2}.*\\n)* {2}${escaped(plugin)}'s ${escaped(event)} hook was skipped: ${
      escaped(plugin)
    }: returned ${escaped(reason)}`,
  );

const failedClosed = (plugin: string, event: string, reason: string): RegExp => {
  const chars = `returned ${reason}`.length;

  return new RegExp(
    `the engine reported:\\n(?: {2}.*\\n)* {2}hook failed closed: ${
      escaped(plugin)
    }: errorKind=HooksError errorChars=${chars} \\(${escaped(event)}; its \\.catch answered\\)\\n {2}${
      escaped(plugin)
    }'s ${escaped(event)} hook: ${escaped(plugin)}: returned ${escaped(reason)}`,
  );
};

const capture = (opts: TestOptions, build: Body): () => Promise<void> => {
  let body: (() => Promise<void>) | undefined;
  const { test: run } = createKit({ modules: [probe], plugin: "probe", runner: (_name, _opts, fn) => (body = fn) });

  run("x", opts, async ($, on) => {
    await build($, on);

    throw new Error("end of test");
  });

  if (!body) {
    throw new Error("runner not called");
  }

  return body;
};

const relay = (event: string, answer: unknown): TestOptions => ({
  plugins: [{
    name: "relay",
    register(on) {
      on(event, () => answer);
    },
  }],
});

for (const row of rows) {
  for (const answer of row.valid) {
    test(`${row.event} resolves the valid answer ${JSON.stringify(answer)} unchanged`, async ($, on) => {
      on(row.event, () => answer);

      expect(await row.call($)).toEqual(answer);
    });
  }

  for (const [answer, reason] of row.violating) {
    vitest(`${row.event} skips a stub answering ${JSON.stringify(answer)} with "${reason}"`, async () => {
      const body = capture({}, async ($, on) => {
        on(row.event, () => answer);

        await row.call($).catch(() => undefined);
      });

      await expect(body()).rejects.toThrow(skipped("test", row.event, reason));
    });
  }
}

test("a telemetry.log stub answering { value: undefined } passes", async ($, on) => {
  on("telemetry.log", () => ({ value: undefined }));

  expect(await $.telemetry.log({ to: "anthropic", event: "e" })).toStrictEqual({ value: undefined });
});

test("a telemetry.mark stub answering { value: undefined } passes", async ($, on) => {
  on("telemetry.mark", () => ({ value: undefined }));

  expect(await $.telemetry.mark({ feature: "learn_page", kind: "sad" })).toStrictEqual({ value: undefined });
});

vitest("a hook of an inline plugin answering a malformed tool.check result is skipped under its plugin", async () => {
  const body = capture(relay("tool.check", {}), async ($) => {
    await $.tool.check({ tool: "Bash", input: {} }).catch(() => undefined);
  });

  await expect(body()).rejects.toThrow(skipped("relay", "tool.check", DECISION));
});

vitest("a skipped violating hook lets the hook beneath answer, and the violation is still reported", async () => {
  let got: unknown;
  const body = capture(
    {
      plugins: [
        { name: "relay", register: (on) => void on("tool.check", () => ({})) },
        { name: "backup", register: (on) => void on("tool.check", () => ({ decision: "allow" })) },
      ],
    },
    async ($) => {
      got = await $.tool.check({ tool: "Bash", input: {} });
    },
  );

  await expect(body()).rejects.toThrow(skipped("relay", "tool.check", DECISION));

  expect(got).toEqual({ decision: "allow" });
});

for (const [door, kind] of [["prompt", "user"], ["plugin", "plugin"]]) {
  vitest(`a session.append hook answering { deny } after next is skipped (door ${door})`, async () => {
    const body = capture({}, async ($, on) => {
      on("session.append", async (_$, e, next) => {
        await next(e);

        return { deny: "late" };
      });

      await $.session.append({
        message: { role: "user", content: "hi" },
        door,
        origin: { kind },
        uuid: "u",
      });
    });

    await expect(body()).rejects.toThrow(skipped("test", "session.append", DENY_AFTER_NEXT));
  });
}

vitest("a catch handler answering a malformed tool.check result does not hide the failure", async () => {
  const body = capture({}, async ($, on) => {
    on("tool.check", () => {
      throw new Error("boom");
    }).catch(() => ({}));

    await $.tool.check({ tool: "Bash", input: {} });
  });

  await expect(body()).rejects.toThrow(
    /the engine reported:\n(?: {2}.*\n)* {2}in the test's tool\.check hook: boom/,
  );
});

test("a catch handler answering a valid tool.check result is accepted", async ($, on) => {
  on("tool.check", () => {
    throw new Error("boom");
  }).catch(() => ({ decision: "allow" }));

  expect(await $.tool.check({ tool: "Bash", input: {} })).toEqual({ decision: "allow" });
});

interface CaughtRow {
  event: string;
  call: ($: Api) => Promise<unknown>;
  malformed: unknown;
  catches: unknown;
  reason: string;
}

const caughtRows: ReadonlyArray<CaughtRow> = [
  {
    event: "tool.check",
    call: ($) => $.tool.check({ tool: "Bash", input: {} }),
    malformed: {},
    catches: { decision: "allow" },
    reason: DECISION,
  },
  {
    event: "tool.call",
    call: ($) => $.tool.call({ tool: "Grep" }),
    malformed: { value: "x" },
    catches: { result: "y" },
    reason: NEITHER,
  },
];

for (const row of caughtRows) {
  vitest(`a valid catch answer resolves a malformed ${row.event} answer but the test still fails`, async () => {
    let got: unknown;
    const body = capture({}, async ($, on) => {
      on(row.event, () => row.malformed).catch(() => row.catches);

      got = await row.call($);
    });

    await expect(body()).rejects.toThrow(failedClosed("test", row.event, row.reason));
    await expect(body()).rejects.not.toThrow(/was skipped/);

    expect(got).toEqual(row.catches);
  });
}

vitest("the tool.check failed-closed report counts 50 error characters", async () => {
  const body = capture({}, async ($, on) => {
    on("tool.check", () => ({})).catch(() => ({ decision: "allow" }));

    await $.tool.check({ tool: "Bash", input: {} });
  });

  await expect(body()).rejects.toThrow(
    /hook failed closed: test: errorKind=HooksError errorChars=50 \(tool\.check; its \.catch answered\)/,
  );
});

vitest("a catch handler answering a malformed prompt.edit result does not hide the failure", async () => {
  const body = capture({}, async ($, on) => {
    on("prompt.edit", () => {
      throw new Error("boom");
    }).catch(() => ({ text: "t" }));

    await $.prompt.edit({ text: "x", inputText: "", cursor: 0, start: 0, end: 0 });
  });

  await expect(body()).rejects.toThrow(
    /the engine reported:\n(?: {2}.*\n)* {2}in the test's prompt\.edit hook: boom/,
  );
});

test("a catch handler answering a valid prompt.edit result is accepted", async ($, on) => {
  on("prompt.edit", () => {
    throw new Error("boom");
  }).catch(() => ({ text: "t", cursor: 0 }));

  expect(await $.prompt.edit({ text: "x", inputText: "", cursor: 0, start: 0, end: 0 })).toEqual({
    text: "t",
    cursor: 0,
  });
});

const mountOf = (plugin: string) => ({
  plugin,
  component: "Pane",
  requestId: "x",
  surface: "terminal",
  viewport: { columns: 100, rows: 30 },
  props: {},
});

const rendered: ReadonlyArray<unknown> = [{}, { value: "x" }, { result: "x" }, { deny: "no" }, null, "x"];

test("a ui.render stub answering the kit's Text element passes", async ($, on) => {
  on("ui.render", SITE, (h, e) => {
    const { Text } = h.ui.resolve(e);

    return Text({ children: ["x"] });
  });

  const ui = await $.ui.mount(mountOf("probe"));

  expect((await ui.findAll({ type: "Text" })).map((n) => n.text)).toEqual(["x"]);
});

test("a ui.render stub answering the kit's Box of Text passes", async ($, on) => {
  on("ui.render", SITE, (h, e) => {
    const { Box, Text } = h.ui.resolve(e);

    return Box({ children: [Text({ children: ["x"] })] });
  });

  const ui = await $.ui.mount(mountOf("probe"));

  expect((await ui.findAll({ type: "Text" })).map((n) => n.text)).toEqual(["x"]);
});

for (const answer of rendered) {
  vitest(`ui.render skips a stub answering ${JSON.stringify(answer)} with "${RENDER}"`, async () => {
    const body = capture({}, async ($, on) => {
      on("ui.render", SITE, () => answer);

      await $.ui.mount(mountOf("probe"));
    });

    await expect(body()).rejects.toThrow(skipped("test", "ui.render", RENDER));
  });
}

vitest("a hook of an inline plugin answering a malformed ui.render result is skipped under its plugin", async () => {
  let kept: boolean | undefined;
  const body = capture(relay("ui.render", {}), async ($) => {
    const ui = await $.ui.mount(mountOf("relay"));

    kept = await ui.keepsBeneath();
  });

  await expect(body()).rejects.toThrow(skipped("relay", "ui.render", RENDER));

  expect(kept).toBe(true);
});

test("a session.append stub relaying next(e) passes and resolves to the bottom's answer", async ($, on) => {
  on("session.append", (_$, e, next) => next(e));

  const message = { role: "user", content: "hi" };

  expect(await $.session.append({ message, door: "prompt", origin: { kind: "user" }, uuid: "u" })).toEqual({
    value: { message, uuid: "u" },
  });
});

test("a plugin's own session.append refused with { deny } passes without a skip report", {
  plugins: [{
    name: "writer",
    register(on) {
      on("command.run", { command: "write" }, async ($) => ({
        text: await $.session.append({ message: {}, door: "plugin", origin: { kind: "plugin" }, uuid: "u" }).then(
          () => "kept",
          (error: unknown) => error instanceof Error ? error.message : String(error),
        ),
      }));
    },
  }],
}, async ($, on) => {
  on("session.append", () => ({ deny: "no" }));

  expect(await $.command.run({ command: "write" })).toEqual({
    text: expect.stringContaining("$.session.append: no"),
  });
});

test("a session.load stub answering { id } after it called next passes", async ($, on) => {
  on("session.load", async (_$, e, next) => {
    await Promise.resolve(next(e)).catch(() => undefined);

    return { id: "s" };
  });

  expect(await $.session.load({ id: "s" })).toEqual({ id: "s" });
});

vitest(
  "a hook of an inline plugin answering a malformed session.state result is skipped under its plugin",
  async () => {
    const body = capture(relay("session.state", {}), async ($) => {
      await $.session.state({ status: "idle" }).catch(() => undefined);
    });

    await expect(body()).rejects.toThrow(skipped("relay", "session.state", STATUS));
  },
);

vitest("a catch handler answering a malformed session.state result does not hide the failure", async () => {
  const body = capture({}, async ($, on) => {
    on("session.state", () => {
      throw new Error("boom");
    }).catch(() => ({}));

    await $.session.state({ status: "idle" });
  });

  await expect(body()).rejects.toThrow(
    /the engine reported:\n(?: {2}.*\n)* {2}in the test's session\.state hook: boom/,
  );
});

test("a catch handler answering a valid session.state result is accepted", async ($, on) => {
  on("session.state", () => {
    throw new Error("boom");
  }).catch(() => ({ status: "idle" }));

  expect(await $.session.state({ status: "busy" })).toEqual({ status: "idle" });
});
