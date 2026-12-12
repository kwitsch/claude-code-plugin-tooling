/* oxlint-disable quality/no-known-value-widening -- the table is indexed by event name */
import { isAbsolute } from "node:path";
import type { Data } from "./payload.js";
import { isData } from "./payload.js";

type ArgRule = (args: ReadonlyArray<unknown>, plugin: string, held: boolean) => string | undefined;

const isString = (v: unknown): v is string => typeof v === "string";

const host = (plugin: string, event: string, reason: string): string => `${plugin}: ${event}: ${reason} (host check)`;

const UNDEFINED_NAMES = "undefined is not an object (evaluating 'undefined.names')";
const NULL_NAMES = "null is not an object (evaluating 'null.names')";

const pathRule = (event: string): ArgRule => (args, plugin) =>
  isString(args[0]) ? undefined : host(plugin, event, "takes a path");

const pairRule = (event: string): ArgRule => (args, plugin) =>
  isString(args[0]) && isString(args[1]) ? undefined : host(plugin, event, "takes a path");

const keyRule = (event: string): ArgRule => (args, plugin) =>
  isString(args[0]) ? undefined : `${plugin}: $.${event} takes a non-empty string key`;

const timerRule = (event: string): ArgRule => (args, plugin) => {
  if (typeof args[0] !== "number") {
    return `${plugin}: $.${event} takes a non-negative number of milliseconds`;
  }

  return typeof args[1] === "function" ? undefined : `${plugin}: $.${event} takes a function`;
};

const list: ArgRule = (args, plugin) =>
  args[0] === undefined || isString(args[0]) ? undefined : host(plugin, "fs.list", "takes a path");

const write: ArgRule = (args, plugin) => {
  if (!isString(args[0])) {
    return host(plugin, "fs.write", "takes a path");
  }

  return isString(args[1]) ? undefined : host(plugin, "fs.write", "takes the text to write");
};

const ancestors: ArgRule = (args, plugin) => {
  const [first] = args;

  if (first === undefined) {
    return UNDEFINED_NAMES;
  }

  if (first === null) {
    return NULL_NAMES;
  }

  return isData(first) && Array.isArray(first.names)
    ? undefined
    : host(plugin, "fs.ancestors", "takes names, a list of relative .md file names");
};

const set: ArgRule = (args, plugin) =>
  args[1] === undefined ? `${plugin}: $.store.set: value is not JSON data (undefined)` : undefined;

const fetch: ArgRule = (args, plugin) => (isString(args[0]) ? undefined : `${plugin}: $.http.fetch takes a URL`);

const sleep: ArgRule = (args, plugin) =>
  typeof args[0] === "number" ? undefined : `${plugin}: $.clock.sleep takes a non-negative number of milliseconds`;

const isObject = (v: unknown): v is Data => isData(v) && !Array.isArray(v);

const isArgv = (v: unknown): boolean => Array.isArray(v) && v.every(isString);

const isBlock = (v: unknown): boolean =>
  isObject(v) && (isString(v.text) || (isString(v.role) && Array.isArray(v.content)));

const prompted = (args: ReadonlyArray<unknown>): boolean => {
  const [request] = args;

  if (!isObject(request)) {
    return false;
  }

  const { prompt } = request;

  return isString(prompt) || (Array.isArray(prompt) && prompt.every(isBlock));
};

const hostRule =
  (
    event: string,
    reason: string,
    accepts: (args: ReadonlyArray<unknown>) => boolean,
  ): ArgRule =>
  (args, plugin) => accepts(args) ? undefined : host(plugin, event, reason);

const plainRule = (text: string, accepts: (args: ReadonlyArray<unknown>) => boolean): ArgRule => (args, plugin) =>
  accepts(args) ? undefined : `${plugin}: ${text}`;

const tokenRule = (event: string): ArgRule =>
  hostRule(
    event,
    "takes a token this hooks module holds open",
    (args) => isObject(args[0]) && isString(args[0].token),
  );

const registerRule = (text: string, fields: ReadonlyArray<string>): ArgRule =>
  plainRule(text, ([spec]) => isObject(spec) && fields.every((field) => isString(spec[field])));

const ARGV_REASON = "takes argv, a non-empty list of strings naming the command first";

const ID_REASON = "id is 1 to 64 of letters, digits, _ or -";

const hasId = (args: ReadonlyArray<unknown>): boolean => isObject(args[0]) && isString(args[0].id);

const BLIT =
  "takes { requestId, key, cells } (strings; the site, the Raster's key, its encoded cells) or { requestId, key, source } (the Image's key, its next ImageSource)";

const THEME_KEYS: ReadonlyArray<string> = ["backdrop", "overrideColorScheme", "colors", "sound", "style"];

const optional = (args: ReadonlyArray<unknown>): boolean => args[0] === undefined || isObject(args[0]);

const theme: ArgRule = (args, plugin) => {
  const [first] = args;

  if (!isObject(first)) {
    return host(
      plugin,
      "theme.set",
      "the argument is an object with any of backdrop, overrideColorScheme, colors, sound, style",
    );
  }

  return THEME_KEYS.every((key) => first[key] === undefined)
    ? host(
      plugin,
      "theme.set",
      "theme.set needs at least one of backdrop, overrideColorScheme, colors, sound, style; $.theme.clear() clears the theme",
    )
    : undefined;
};

type Accepts = (args: ReadonlyArray<unknown>) => boolean;

const isName = (v: unknown): v is string => isString(v) && v !== "";

const isAbs = (v: unknown): v is string => isString(v) && isAbsolute(v);

const isOptionalString = (v: unknown): boolean => v === undefined || isString(v);

const isConfigValue = (v: unknown): boolean =>
  typeof v === "boolean" || typeof v === "number" || isString(v) || isArgv(v);

const isAddress = (v: unknown): boolean => isName(v) || (isObject(v) && (isString(v.sessionId) || isString(v.agentId)));

const CONFIG_SET =
  "$.config.set takes { key, value } (the key as $.config.list names it; the value a boolean, a string, a number or a list of strings)";

const SEND =
  "$.session.send takes { to, text }: to a name, an agent id or an address (a non-empty string), { sessionId } or { agentId }; text a non-empty string";

const TOOL_CHECK = "$.tool.check takes { tool, input }: the tool's name and its arguments, an object";

const VCS_DIFF = "takes { path, vcs, base: \"head\" or \"default\", paths?, isStatOnly? }";

const VCS_ISOLATE =
  "takes { name, from, for, base } (from absolute, for \"agent\" or \"session\", base \"fresh\" or \"head\")";

const VCS_RELEASE =
  "takes { path, name, vcs, isDiscard, reason } (path absolute, isDiscard a boolean, the rest strings)";

const VCS_STATUS = "takes { path, name?, vcs?, since? } (strings, path absolute)";

const suggest: ArgRule = (args, plugin) => {
  const [first] = args;

  if (!isObject(first) || !isString(first.text)) {
    return `${plugin}: $.prompt.suggest takes { text } (a string)`;
  }

  return first.text === "" ? host(plugin, "prompt.suggest", "takes a non-empty suggestion") : undefined;
};

const hasPath: Accepts = ([first]) => isObject(first) && isString(first.path);

const diffs: Accepts = ([first]) =>
  isObject(first)
  && isString(first.path)
  && isString(first.vcs)
  && (first.base === "head" || first.base === "default")
  && (first.paths === undefined || isArgv(first.paths))
  && (first.isStatOnly === undefined || typeof first.isStatOnly === "boolean");

const diffRule = hostRule("vcs.diff", VCS_DIFF, diffs);

const vcsDiff: ArgRule = (args, plugin, held) =>
  hasPath(args) ? diffRule(args, plugin, held) : host(plugin, "vcs.diff", "takes a path");

const isolates: Accepts = ([first]) =>
  isObject(first)
  && isString(first.name)
  && isAbs(first.from)
  && (first.for === "agent" || first.for === "session")
  && (first.base === "fresh" || first.base === "head");

const releases: Accepts = ([first]) =>
  isObject(first)
  && isAbs(first.path)
  && isString(first.name)
  && isString(first.vcs)
  && isString(first.reason)
  && typeof first.isDiscard === "boolean";

const statuses: Accepts = ([first]) =>
  isObject(first)
  && isAbs(first.path)
  && isOptionalString(first.name)
  && isOptionalString(first.vcs)
  && isOptionalString(first.since);

const LOAD_TAKES = "takes { id }, { messages } or both (a session id, a list of rows)";

const LOAD_HELD =
  "called from a command.run hook, it would swap the conversation that hook is holding; call it from a later event (turn.complete)";

const COMPACT_TAKES = "$.session.compact takes { instructions } (a string) or nothing";

const COMPACT_HELD =
  "called from a command.run hook, it would compact under the turn this hook is holding; call it from a later event (turn.complete)";

const loadTakes: ArgRule = hostRule(
  "session.load",
  LOAD_TAKES,
  ([first]) => isObject(first) && (isName(first.id) || Array.isArray(first.messages)),
);

const compactTakes: ArgRule = plainRule(
  COMPACT_TAKES,
  ([first]) =>
    first === undefined || (isObject(first) && (first.instructions === undefined || isString(first.instructions))),
);

const load: ArgRule = (args, plugin, held) =>
  held ? host(plugin, "session.load", LOAD_HELD) : loadTakes(args, plugin, held);

const compact: ArgRule = (args, plugin, held) =>
  compactTakes(args, plugin, held) ?? (held ? host(plugin, "session.compact", COMPACT_HELD) : undefined);

const ARG_RULES: Record<string, ArgRule | undefined> = {
  "fs.read": pathRule("fs.read"),
  "fs.remove": pathRule("fs.remove"),
  "fs.exists": pathRule("fs.exists"),
  "fs.stat": pathRule("fs.stat"),
  "fs.list": list,
  "fs.write": write,
  "fs.rename": pairRule("fs.rename"),
  "fs.copy": pairRule("fs.copy"),
  "fs.ancestors": ancestors,
  "store.get": keyRule("store.get"),
  "store.set": set,
  "store.delete": keyRule("store.delete"),
  "http.fetch": fetch,
  "clock.sleep": sleep,
  "clock.after": timerRule("clock.after"),
  "clock.every": timerRule("clock.every"),
  "model.complete": hostRule(
    "model.complete",
    "takes { model, prompt }, the prompt a string or a list of blocks, each { text } and at most `cache: true`",
    prompted,
  ),
  "model.classify": hostRule(
    "model.classify",
    "takes { text, labels }",
    (args) => isString(args[0]) && Array.isArray(args[1]),
  ),
  "model.fork": hostRule(
    "model.fork",
    "takes { prompt, effort? } (a non-empty prompt)",
    (args) => isObject(args[0]) && isString(args[0].prompt),
  ),
  "mcp.call": hostRule(
    "mcp.call",
    "takes { server, tool, args? }",
    (args) => isString(args[0]) && isString(args[1]),
  ),
  "mcp.connect": hostRule(
    "mcp.connect",
    "takes { server } (a non-empty string)",
    (args) => isString(args[0]),
  ),
  "process.run": hostRule("process.run", ARGV_REASON, (args) => isArgv(args[0])),
  "process.open": hostRule(
    "process.open",
    ARGV_REASON,
    (args) => isObject(args[0]) && isArgv(args[0].argv),
  ),
  "process.send": tokenRule("process.send"),
  "process.end": tokenRule("process.end"),
  "process.read": tokenRule("process.read"),
  "process.signal": tokenRule("process.signal"),
  "process.close": tokenRule("process.close"),
  "agent.call": hostRule(
    "agent.call",
    "takes { tool, input, agentId? } (the tool's name, its arguments, an object, and the id of the agent whose call it is)",
    (args) => isObject(args[0]) && isString(args[0].tool) && isObject(args[0].input),
  ),
  "agent.register": registerRule(
    "$.agent.register takes { name, description, prompt, ... }; name is letters, digits, _ or - (up to 64)",
    ["name", "description", "prompt"],
  ),
  "tool.register": registerRule(
    "$.tool.register: takes { name, description, inputSchema?, isDeferred? }; name is letters, digits, _ or - (up to 64)",
    ["name", "description"],
  ),
  "command.register": registerRule(
    "$.command.register takes { name, description, argumentHint?, immediate?, aliases?, isHidden?, isTerminalOnly?, isWorkspaceFree? }; name is letters, digits, _ or -",
    ["name", "description"],
  ),
  "ui.open": hostRule("ui.open", ID_REASON, hasId),
  "ui.close": hostRule("ui.close", ID_REASON, hasId),
  "ui.place": hostRule("ui.place", ID_REASON, hasId),
  "ui.copy": hostRule(
    "ui.copy",
    "takes { text, surface? } (a string text)",
    (args) => isObject(args[0]) && isString(args[0].text),
  ),
  "ui.view": hostRule(
    "ui.view",
    "takes { agentId } (whose transcript the main view shows, by its id in $.agent.list()) or {} for the main conversation",
    (args) => isObject(args[0]),
  ),
  "ui.notify": hostRule("ui.notify", "takes a string text", (args) => isString(args[0])),
  "ui.cancelNotify": hostRule(
    "ui.cancelNotify",
    "key is a string of 1 to 64 characters, with no hidden characters or stray spaces, and not a name every object has, such as constructor",
    (args) => isString(args[0]),
  ),
  "ui.blit": hostRule(
    "ui.blit",
    BLIT,
    (args) =>
      isObject(args[0])
      && isString(args[0].requestId)
      && isString(args[0].key)
      && (isString(args[0].cells) || isObject(args[0].source)),
  ),
  "theme.set": theme,
  "prompt.paint": plainRule(
    "$.prompt.paint takes { decorations } (an array of { start, end } runs)",
    (args) => isObject(args[0]) && Array.isArray(args[0].decorations),
  ),
  "turn.abort": registerRule("$.turn.abort takes { turnId } (the id turn.start carried)", ["turnId"]),
  "session.messages": plainRule(
    "$.session.messages takes { id }, { agentId, as, last, after, name } or nothing",
    optional,
  ),
  "session.usage": plainRule("$.session.usage takes { breakdown, columns } or nothing", optional),
  "session.redact": hostRule(
    "session.redact",
    "takes { text } (a string)",
    (args) => isString(args[0]) || (isObject(args[0]) && isString(args[0].text)),
  ),
  "config.set": plainRule(
    CONFIG_SET,
    ([first]) => isObject(first) && isName(first.key) && isConfigValue(first.value),
  ),
  "prompt.suggest": suggest,
  "session.send": plainRule(
    SEND,
    ([first]) => isObject(first) && isName(first.text) && isAddress(first.to),
  ),
  "session.load": load,
  "session.compact": compact,
  "tool.check": plainRule(
    TOOL_CHECK,
    ([first]) => isObject(first) && isName(first.tool) && isObject(first.input),
  ),
  "vcs.detect": hostRule("vcs.detect", "takes a path", hasPath),
  "vcs.diff": vcsDiff,
  "vcs.isolate": hostRule("vcs.isolate", VCS_ISOLATE, isolates),
  "vcs.list": hostRule("vcs.list", "takes a path", hasPath),
  "vcs.release": hostRule("vcs.release", VCS_RELEASE, releases),
  "vcs.status": hostRule("vcs.status", VCS_STATUS, statuses),
};

export const argError = (
  event: string,
  args: ReadonlyArray<unknown>,
  plugin: string,
  held: boolean,
): string | undefined => ARG_RULES[event]?.(args, plugin, held);
