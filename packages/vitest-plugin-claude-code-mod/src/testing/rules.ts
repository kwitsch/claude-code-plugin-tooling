/* oxlint-disable quality/no-known-value-widening -- the kit routes arbitrary, untyped hook payloads (`Data`, `unknown`) between mods and tests, and builds its `$` and `next` objects from Proxies and Object.assign */
import type { Data } from "./payload.js";
import { isData } from "./payload.js";
import { isElement } from "./ui-tree.js";

const answered = (r: unknown): boolean => isData(r) && ("result" in r || r.deny !== undefined);

const NEITHER = "neither { result } nor { deny }";
const UNREADABLE = "a result the site cannot read";
const NOT_OBJECT = "something that is not a result object";
const TIP =
  "a tip that is not { text, id, label? } (a text that is not blank, of at most 500 characters, an id of 1 to 64 letters, digits, \".\", \"_\" or \"-\")";
const DECISIONS: ReadonlySet<unknown> = new Set(["allow", "ask", "deny"]);

const decided = (r: unknown): string | undefined =>
  !isData(r) ? UNREADABLE : DECISIONS.has(r.decision) ? undefined : "no { decision } (one of allow, ask, deny)";

const needsAnswer = (r: unknown): string | undefined => answered(r) ? undefined : NEITHER;

const objectOnly = (r: unknown): string | undefined => isData(r) ? undefined : NOT_OBJECT;

const boolField = (name: string, hint = "a boolean"): (r: unknown) => string | undefined => (r) =>
  !isData(r) ? NOT_OBJECT : typeof r[name] === "boolean" ? undefined : `no { ${name} } (${hint})`;

const nullUnreadable = (other = NOT_OBJECT): (r: unknown) => string => (r) => r === null ? UNREADABLE : other;

const shape =
  (
    ok: (r: Data) => boolean,
    reason: string,
    absent: (r: unknown) => string = () => NOT_OBJECT,
  ): (r: unknown) => string | undefined =>
  (r) => isData(r) ? (ok(r) ? undefined : reason) : absent(r);

const listOf = (value: unknown, keys: ReadonlyArray<string>): value is Array<Data> =>
  Array.isArray(value) && value.every((x) => isData(x) && keys.every((k) => typeof x[k] === "string"));

const NO_SUGGESTIONS = "no { suggestions } (a list)";
const NO_BLOCKS = "no { blocks } (a list of { name, text })";
const NO_SECTIONS = "no { sections } (a list of { id, text, scope })";

const nullableText = (what: string): (r: unknown) => string | undefined =>
  shape(
    (r) => r.text === null || typeof r.text === "string",
    `no { text } (a string, or null to leave the ${what} out)`,
  );

const isConfigValue = (v: unknown): boolean =>
  typeof v === "boolean" || typeof v === "string" || typeof v === "number"
  || (Array.isArray(v) && v.every((x) => typeof x === "string"));

const describes = (r: unknown): string | undefined =>
  isData(r) && typeof r.description === "string" ? undefined : "no { description } (a string)";

const valueOrDeny = shape((r) => "value" in r || r.deny !== undefined, "neither { value } nor { deny }");

const textOf = shape((r) => typeof r.text === "string", "no { text } (a string)");

const reported = shape((r) => "text" in r || r.consumed !== undefined, "neither { text } nor { consumed }");

const VCS_SLUG = /^[a-z][a-z0-9._-]{0,31}$/;
const TIP_ID = /^[A-Za-z0-9._-]{1,64}$/;
const CHANGE_STATES: ReadonlySet<unknown> = new Set(["modified", "added", "deleted", "untracked", "conflict"]);

const NO_VCS = "no { vcs } (a short lowercase slug)";
const NO_COPIES = "something that is not a list of { path, vcs }";
const NO_CHANGES = "changes that are not a list of { path, state } (modified, added, deleted, untracked, conflict)";
const NO_DIFF = "no { base, files } (a label, and each file once, as VcsDiffFile)";
const NO_COPY = "neither { path, vcs } nor { deny }";
const NO_RELEASE = "neither { isReleased: true } nor { kept }";
const NO_NEXT = "an answer without next (the row is kept; next(e) keeps it)";
const DENIED_ROW = "a deny of a row the engine appends (only a plugin's own append is refused)";
const DENY_AFTER_NEXT = "a deny after next stored the row (refuse in place of next)";
const NO_STUB_ANSWER = "neither { value } nor { deny }";
const NO_STEP_RESULT = "no result (and read no next() stream to its end)";
const OTHER_STEP = "a { turnId, index } other than the step it answers for";
const NO_ANSWER = "no { answer, toolUses }";
const NO_LOAD = "neither { skip } nor the { id } next() answered";

const isChange = (x: unknown): boolean => isData(x) && typeof x.path === "string" && CHANGE_STATES.has(x.state);

const isDiffFiles = (v: unknown): boolean => listOf(v, ["path"]) && new Set(v.map((f) => f.path)).size === v.length;

const detected = shape((r) => typeof r.vcs === "string" && VCS_SLUG.test(r.vcs), NO_VCS);

const isString = (v: unknown): boolean => typeof v === "string";

const isTip = (r: Data): boolean =>
  typeof r.text === "string" && r.text.trim() !== "" && r.text.length <= 500 && typeof r.id === "string"
  && TIP_ID.test(r.id);

const field = (name: string, ok: (v: unknown) => boolean): (r: unknown) => string | undefined =>
  shape((r) => ok(r[name]), `no { ${name} }`);

export interface Relay {
  called: boolean;
  own: boolean;
  input?: Data;
  stub?: boolean;
}

type Rule = (r: unknown, relay: Relay) => string | undefined;

export const RESULT_RULES: Record<string, Rule | undefined> = {
  "tool.call": needsAnswer,
  "tool.run": needsAnswer,
  "tool.check": decided,
  "tool.judge": decided,
  "tool.describe": describes,
  "tool.offer": boolField("isOffered"),
  "agent.offer": boolField("isOffered"),
  "agent.spawn": (r) =>
    !isData(r) ? NOT_OBJECT : "model" in r || r.deny !== undefined ? undefined : "neither { model } nor { deny }",
  "agent.report": reported,
  "ui.render": (r) => isElement(r) ? undefined : "something that is not a tree element",
  "ui.tip": (r) =>
    !isData(r)
      ? NOT_OBJECT
      : r.text !== undefined
      ? (isTip(r) ? undefined : TIP)
      : r.id === null || typeof r.id === "string"
      ? undefined
      : UNREADABLE,
  "ui.offer": boolField("isShown"),
  "ui.scroll": objectOnly,
  "ui.focus": objectOnly,
  "prompt.fill": boolField("isFilled", "true or false"),
  "prompt.suggest": boolField("isShown", "true or false"),
  "prompt.edit": shape(
    (r) => typeof r.text === "string" && Number.isInteger(r.cursor) && Number(r.cursor) >= 0,
    "no { text, cursor } (a string and a whole offset)",
  ),
  "prompt.change": shape((r) => typeof r.text === "string", "no { text }"),
  "prompt.autocomplete": shape(
    (r) => Array.isArray(r.suggestions),
    NO_SUGGESTIONS,
    nullUnreadable(NO_SUGGESTIONS),
  ),
  "prompt.section": nullableText("section"),
  "prompt.context": shape((r) => listOf(r.blocks, ["name", "text"]), NO_BLOCKS, () => NO_BLOCKS),
  "prompt.compose": shape(
    (r) => listOf(r.sections, ["id", "text", "scope"]),
    NO_SECTIONS,
    nullUnreadable(NO_SECTIONS),
  ),
  "prompt.attachment": nullableText("attachment"),
  "prompt.mention": shape((r) => "type" in r || r.deny !== undefined, "neither { type } nor { deny }"),
  "prompt.submit": shape((r) => "text" in r || "drop" in r, "neither { text } nor { drop }", nullUnreadable()),
  "command.describe": describes,
  "command.run": (r) => r === null ? UNREADABLE : undefined,
  "config.set": shape(
    (r) => r.deny !== undefined || isConfigValue(r.value),
    "a value that is not a boolean, a string, a number or a list of strings",
  ),
  "config.describe": (r) =>
    isData(r) && typeof r.label === "string" && r.label !== "" ? undefined : "no { label } (a non-empty string)",
  "telemetry.log": valueOrDeny,
  "telemetry.mark": valueOrDeny,
  "skill.prompt": textOf,
  "attribution.text": textOf,
  "vcs.detect": (r) => r === null ? undefined : detected(r),
  "vcs.diff": shape(
    (r) => typeof r.unknown === "string" || r.unknown === null || (typeof r.base === "string" && isDiffFiles(r.files)),
    NO_DIFF,
  ),
  "vcs.isolate": shape(
    (r) => r.deny !== undefined || (typeof r.path === "string" && typeof r.vcs === "string"),
    NO_COPY,
  ),
  "vcs.list": (r) => listOf(r, ["path", "vcs"]) ? undefined : NO_COPIES,
  "vcs.status": shape(
    (r) => typeof r.unknown === "string" || (Array.isArray(r.changes) && r.changes.every(isChange)),
    NO_CHANGES,
  ),
  "vcs.release": shape((r) => r.isReleased === true || r.kept !== undefined, NO_RELEASE),
  "session.start": field("cwd", isString),
  "session.receive": reported,
  "session.append": (r, relay) =>
    !isData(r)
      ? NOT_OBJECT
      : r.deny !== undefined
      ? (relay.called ? DENY_AFTER_NEXT : relay.own ? undefined : DENIED_ROW)
      : relay.called
      ? undefined
      : NO_NEXT,
  "session.send": boolField("isDelivered", "true or false"),
  "session.compact": shape((r) => "messages" in r || r.skip !== undefined, "neither { messages } nor { skip }"),
  "session.load": (r, relay) =>
    !isData(r) ? NOT_OBJECT : r.skip !== undefined || (relay.called && typeof r.id === "string") ? undefined : NO_LOAD,
  "session.attach": field("clientId", isString),
  "session.detach": field("clientId", isString),
  "session.measure": field("changed", Array.isArray),
  "session.stop": field("isTurnRunning", (v) => typeof v === "boolean"),
  "session.state": field("status", isString),
  "session.end": field("sessionId", isString),
  "turn.start": field("turnId", isString),
  "turn.step": (r, relay) =>
    r === undefined
      ? (relay.called ? undefined : NO_STEP_RESULT)
      : !isData(r)
      ? NOT_OBJECT
      : relay.input !== undefined && (r.turnId !== relay.input.turnId || r.index !== relay.input.index)
      ? OTHER_STEP
      : isString(r.answer) && Array.isArray(r.toolUses)
      ? undefined
      : NO_ANSWER,
  "process.spawn": (r, relay) =>
    !relay.stub
      ? undefined
      : r === undefined
      ? (relay.called ? undefined : NO_STEP_RESULT)
      : !isData(r)
      ? NOT_OBJECT
      : "value" in r || r.deny !== undefined
      ? undefined
      : NO_STUB_ANSWER,
  "turn.complete": field("text", isString),
};

export const chunkInvalid = (event: string, chunk: unknown): string | undefined =>
  event !== "process.spawn"
    ? undefined
    : !isData(chunk)
    ? "yielded a chunk with no { stream, text } (not an object)"
    : chunk.stream !== "stdout" && chunk.stream !== "stderr"
    ? "yielded a chunk with a stream that is neither \"stdout\" nor \"stderr\""
    : isString(chunk.text) && chunk.text !== ""
    ? undefined
    : "yielded a chunk with a text that is not a non-empty string";

export const invalid = (event: string, r: unknown, relay: Relay): string | undefined => RESULT_RULES[event]?.(r, relay);

type InputRule = (input: unknown, original?: unknown) => string | undefined;

const inputShape = (reason: string, ok: (i: Data) => boolean): InputRule => shape(ok, reason, () => reason);

const given = (key: string): InputRule => inputShape(`no { ${key} }`, (i) => i[key] !== undefined);

const stringKey = (key: string): InputRule => inputShape(`no { ${key} } (a string)`, (i) => isString(i[key]));

const namedKey = (key: string): InputRule =>
  inputShape(`no { ${key} } (a non-empty string)`, (i) => isString(i[key]) && i[key] !== "");

const namedKeyReason = (key: string, reason: string): InputRule =>
  inputShape(reason, (i) => isString(i[key]) && i[key] !== "");

const boolKey = (key: string): InputRule => inputShape(`no { ${key} } (a boolean)`, (i) => typeof i[key] === "boolean");

const ENVELOPE =
  "the envelope is the engine's; a rewrite keeps agentId, parentAgentId, copiedTo, subagentType, provider, status";

const pinned = (key: string, why: string, whenPresent = false): InputRule => (input, original) =>
  isData(input) && isData(original) && input[key] !== original[key] && !(whenPresent && input[key] === undefined)
    ? `a changed ${key} (${why})`
    : undefined;

const inOrder = (i: Data): boolean => {
  const { text, cursor, start, end } = i;

  return isString(text)
    && [cursor, start, end].every((n) => Number.isInteger(n))
    && Number(start) >= 0
    && Number(start) <= Number(end)
    && Number(end) <= String(text).length
    && Number(cursor) >= 0
    && Number(cursor) <= String(text).length;
};

const namesKey = (key: string): InputRule =>
  inputShape(
    `no { ${key} } (a list of names)`,
    (i) => Array.isArray(i[key]) && i[key].every((name) => isString(name)),
  );

const OUTPUT_STYLE = "no { outputStyle } (null, or { name, isKeepingCodingInstructions })";

const outputStyle = inputShape(
  OUTPUT_STYLE,
  (i) =>
    i.outputStyle === null
    || (isData(i.outputStyle) && isString(i.outputStyle.name)
      && typeof i.outputStyle.isKeepingCodingInstructions === "boolean"),
);

const STEP_ENVELOPE = "the envelope is the engine's; a rewrite keeps turnId, index, messageCount, agentId";

const OFFSETS = "a { cursor, start, end } outside the text (whole offsets, ordered)";

const chain = (...rules: ReadonlyArray<InputRule>): InputRule => (input, original) => {
  for (const rule of rules) {
    const reason = rule(input, original);

    if (reason !== undefined) {
      return reason;
    }
  }

  return undefined;
};

export const INPUT_RULES: Record<string, InputRule | undefined> = {
  "ui.render": inputShape("no { props } (an object)", (i) => isData(i.props)),
  "agent.offer": chain(given("agent"), given("description"), pinned("source", "the hooks beneath match on it")),
  "agent.report": chain(
    stringKey("text"),
    pinned("agentId", ENVELOPE),
    pinned("status", ENVELOPE),
    pinned("subagentType", ENVELOPE),
  ),
  "prompt.submit": chain(given("text"), given("wait")),
  "prompt.fill": stringKey("text"),
  "prompt.suggest": stringKey("text"),
  "prompt.edit": chain(
    inputShape("no { text, inputText } (strings)", (i) => isString(i.text) && isString(i.inputText)),
    inputShape(OFFSETS, inOrder),
  ),
  "prompt.section": given("name"),
  "prompt.context": inputShape(NO_BLOCKS, (i) => listOf(i.blocks, ["name", "text"])),
  "prompt.compose": chain(
    inputShape("no { promptModel } (a model id)", (i) => isString(i.promptModel) && i.promptModel !== ""),
    pinned("model", "pinned", true),
    outputStyle,
    namesKey("tools"),
    namesKey("traits"),
    namesKey("surfaces"),
  ),
  "prompt.attachment": stringKey("text"),
  "tool.describe": chain(given("tool"), given("description")),
  "command.describe": chain(
    stringKey("description"),
    pinned("command", "the engine lists and caches by it"),
    pinned("immediate", "read only: the command declares whether it runs mid-turn; next(e) passes it on"),
    boolKey("isHidden"),
  ),
  "config.set": given("value"),
  "config.describe": chain(namedKey("label"), boolKey("isHidden"), pinned("key", "pinned")),
  "skill.prompt": chain(given("skill"), given("text")),
  "attribution.text": chain(given("kind"), given("text")),
  "session.start": given("cwd"),
  "session.receive": stringKey("text"),
  "session.send": chain(namedKey("to"), namedKey("text")),
  "session.compact": inputShape("messages that are not a list", (i) => Array.isArray(i.messages)),
  "turn.start": given("turnId"),
  "turn.step": chain(
    pinned("turnId", STEP_ENVELOPE),
    pinned("index", STEP_ENVELOPE),
    namedKeyReason("model", "no { model } (a non-empty model name)"),
    pinned("messageCount", STEP_ENVELOPE),
  ),
  "turn.complete": given("answer"),
};

export const inputInvalid = (event: string, i: unknown, original?: unknown): string | undefined =>
  INPUT_RULES[event]?.(i, original);
