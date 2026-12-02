import type { Issue } from "./issue.js";
import type { JsonRecord } from "./json-guards.js";
import { isRecord } from "./json-guards.js";
import { mcpToolHooks } from "./mcp-tool-hooks.js";
import type { IssuePath } from "./validate-manifest.js";

export interface HookPlaceholdersResult {
  readonly issues: ReadonlyArray<Issue>;
}

const COMMON: ReadonlyArray<string> = [
  "session_id",
  "prompt_id",
  "transcript_path",
  "cwd",
  "scratchpad_dir",
  "permission_mode",
  "hook_event_name",
  "agent_id",
  "agent_type",
  "effort.*",
];

const TOOL: ReadonlyArray<string> = ["tool_name", "tool_input.*", "mcp_server.*"];

const MODEL_SWITCH: ReadonlyArray<string> = [
  "from_model",
  "to_model",
  "requested_model",
  "source",
  "context_tokens",
  "prompt_cache_warm",
  "cache_ttl",
  "estimated_cache_write_usd",
  "pricing",
];

const TASK: ReadonlyArray<string> = ["task_id", "task_subject", "task_description", "teammate_name", "team_name"];

const EVENT_FIELDS = new Map(Object.entries({
  SessionStart: [
    "source",
    "model",
    "agent_type",
    "session_title",
    "seconds_since_last_response",
    "context_tokens",
    "prompt_cache_likely_expired",
    "estimated_cache_write_usd",
  ],
  Setup: ["trigger"],
  InstructionsLoaded: ["file_path", "memory_type", "load_reason", "globs.*", "trigger_file_path", "parent_file_path"],
  UserPromptSubmit: ["prompt", "session_title"],
  UserPromptExpansion: ["expansion_type", "command_name", "command_args", "command_source", "prompt"],
  PreSkillShellCommand: ["tool_name", "tool_input.*", "tool_use_id", "command_name", "command_source", "invoked_by"],
  MessageDisplay: ["turn_id", "message_id", "index", "final", "delta"],
  PreToolUse: [...TOOL, "tool_use_id"],
  PermissionRequest: [...TOOL, "permission_suggestions.*"],
  PostToolUse: [...TOOL, "tool_use_id", "tool_response.*", "duration_ms"],
  PostToolUseFailure: [...TOOL, "tool_use_id", "error", "is_interrupt", "duration_ms"],
  PostToolBatch: ["tool_calls.*"],
  PermissionDenied: [...TOOL, "tool_use_id", "reason"],
  Notification: ["message", "title", "notification_type"],
  SubagentStart: [],
  SubagentStop: [
    "stop_hook_active",
    "agent_transcript_path",
    "last_assistant_message",
    "background_tasks.*",
    "session_crons.*",
  ],
  TaskCreated: TASK,
  TaskCompleted: TASK,
  Stop: ["stop_hook_active", "last_assistant_message", "background_tasks.*", "session_crons.*"],
  StopFailure: ["error", "error_details", "last_assistant_message"],
  TeammateIdle: ["teammate_name", "team_name"],
  ConfigChange: ["source", "file_path"],
  CwdChanged: ["old_cwd", "new_cwd"],
  DirectoryAdded: ["directory", "source"],
  FileChanged: ["file_path", "event"],
  WorktreeCreate: ["name"],
  WorktreeRemove: ["worktree_path"],
  PreCompact: ["trigger", "custom_instructions"],
  PostCompact: ["trigger", "compact_summary"],
  PreModelSwitch: MODEL_SWITCH,
  PostModelSwitch: MODEL_SWITCH,
  SessionEnd: ["reason"],
  Elicitation: ["mcp_server_name", "message", "mode", "url", "elicitation_id", "requested_schema.*"],
  ElicitationResult: ["mcp_server_name", "action", "mode", "elicitation_id", "content.*"],
}));

const TOOL_EVENTS: ReadonlySet<string> = new Set([
  "PreToolUse",
  "PostToolUse",
  "PostToolUseFailure",
  "PermissionRequest",
  "PermissionDenied",
]);

const NO_MATCHER: ReadonlySet<string> = new Set([
  "UserPromptSubmit",
  "PostToolBatch",
  "Stop",
  "TeammateIdle",
  "TaskCreated",
  "TaskCompleted",
  "WorktreeCreate",
  "WorktreeRemove",
  "MessageDisplay",
  "CwdChanged",
]);

const TOOL_INPUT = new Map(Object.entries({
  Agent: ["description", "prompt", "subagent_type", "model", "effort", "run_in_background", "isolation"],
  Bash: ["command", "timeout", "description", "run_in_background", "dangerouslyDisableSandbox"],
  Edit: ["file_path", "old_string", "new_string", "replace_all"],
  NotebookEdit: ["notebook_path", "cell_id", "new_source", "cell_type", "edit_mode"],
  Read: ["file_path", "offset", "limit", "pages", "allow_large"],
  Skill: ["skill", "args"],
  WebFetch: ["url", "prompt", "offset"],
  WebSearch: ["query", "allowed_domains", "blocked_domains", "mode"],
  Write: ["file_path", "content"],
}));

export type PlaceholderKind = "string" | "number" | "boolean" | "json";

const kinds = (entries: ReadonlyArray<readonly [string, PlaceholderKind]>): ReadonlyMap<string, PlaceholderKind> =>
  new Map(entries);

const EVENT_KINDS = kinds([
  ["duration_ms", "number"],
  ["context_tokens", "number"],
  ["seconds_since_last_response", "number"],
  ["estimated_cache_write_usd", "number"],
  ["index", "number"],
  ["is_interrupt", "boolean"],
  ["stop_hook_active", "boolean"],
  ["prompt_cache_warm", "boolean"],
  ["prompt_cache_likely_expired", "boolean"],
  ["final", "boolean"],
]);

const TOOL_INPUT_KINDS = new Map<string, ReadonlyMap<string, PlaceholderKind>>([
  ["Agent", kinds([["run_in_background", "boolean"]])],
  ["Bash", kinds([["timeout", "number"], ["run_in_background", "boolean"], ["dangerouslyDisableSandbox", "boolean"]])],
  ["Edit", kinds([["replace_all", "boolean"]])],
  ["Read", kinds([["offset", "number"], ["limit", "number"], ["allow_large", "boolean"]])],
  ["WebFetch", kinds([["offset", "number"]])],
  ["WebSearch", kinds([["allowed_domains", "json"], ["blocked_domains", "json"]])],
]);

const TOOL_INPUT_FIELD = /^tool_input\.([^.]+)$/;

const EXACT_LIST = /^[A-Za-z0-9_\- ,|]+$/;
const PLACEHOLDER = /\$\{([A-Za-z_][\w.]*)\}/g;

const allowed = (name: string, fields: ReadonlyArray<string>) =>
  fields.some((field) => {
    if (!field.endsWith(".*")) {
      return name === field;
    }

    const root = field.slice(0, -2);

    return name === root || name.startsWith(`${root}.`);
  });

function matcherOf(event: string, group: JsonRecord): string | undefined {
  const raw = group["matcher"];

  return !NO_MATCHER.has(event) && typeof raw === "string" && raw !== "" ? raw : undefined;
}

function toolNames(event: string, matcher: string | undefined): ReadonlyArray<string> | undefined {
  if (!TOOL_EVENTS.has(event) || matcher === undefined || !EXACT_LIST.test(matcher)) {
    return undefined;
  }

  const names = matcher.split(/[|,]/).map((name) => name.trim()).filter((name) => name !== "");

  return names.length === 0 || !names.every((name) => TOOL_INPUT.has(name)) ? undefined : names;
}

function narrow(event: string, matcher: string | undefined, fields: ReadonlyArray<string>) {
  const names = toolNames(event, matcher);

  if (names === undefined) {
    return fields;
  }

  const toolFields = names.flatMap((name) => (TOOL_INPUT.get(name) ?? []).map((field) => `tool_input.${field}.*`));

  return [...fields.filter((field) => field !== "tool_input.*"), "tool_input", ...toolFields];
}

export function placeholderKind(event: string, group: JsonRecord, name: string): PlaceholderKind {
  const own = EVENT_FIELDS.get(event);

  if (own === undefined) {
    return "string";
  }

  const matcher = matcherOf(event, group);
  const base = [...COMMON, ...own];

  if (!allowed(name, narrow(event, matcher, base))) {
    return "string";
  }

  if (base.includes(`${name}.*`)) {
    return "json";
  }

  const eventKind = EVENT_KINDS.get(name);

  if (eventKind !== undefined) {
    return eventKind;
  }

  const field = TOOL_INPUT_FIELD.exec(name)?.[1];
  const names = field === undefined ? undefined : toolNames(event, matcher);

  if (field === undefined || names === undefined) {
    return "string";
  }

  const found = names
    .filter((tool) => TOOL_INPUT.get(tool)?.includes(field))
    .map((tool) => TOOL_INPUT_KINDS.get(tool)?.get(field) ?? "string");

  const [first] = found;

  return first !== undefined && found.every((kind) => kind === first) ? first : "string";
}

function* placeholders(value: unknown, path: IssuePath): Generator<readonly [string, IssuePath]> {
  if (typeof value === "string") {
    for (const [, name = ""] of value.matchAll(PLACEHOLDER)) {
      yield [name, path];
    }
  } else if (Array.isArray(value)) {
    for (const [index, item] of value.entries()) {
      yield* placeholders(item, [...path, index]);
    }
  } else if (isRecord(value)) {
    for (const [key, item] of Object.entries(value)) {
      yield* placeholders(item, [...path, key]);
    }
  }
}

export function checkHookPlaceholders(template: unknown): HookPlaceholdersResult {
  if (!isRecord(template)) {
    return { issues: [] };
  }

  const issues: Array<Issue> = [];

  for (const { event, group, path, call } of mcpToolHooks(template)) {
    const own = EVENT_FIELDS.get(event);

    if (own === undefined || call === undefined) {
      continue;
    }

    const matcher = matcherOf(event, group);
    const fields = narrow(event, matcher, [...COMMON, ...own]);
    const position = [event, matcher, `${call.server}:${call.tool}`].filter((part) => part !== undefined).join("->");

    for (const [name, at] of placeholders(call.input, [...path, "input"])) {
      if (allowed(name, fields)) {
        continue;
      }

      issues.push({
        severity: "warning",
        code: "hook-placeholder-unknown",
        message: `${position} \${${name}}`,
        path: at,
      });
    }
  }

  return { issues };
}
