import { describe, expect, it } from "vitest";
import { placeholderKind } from "./hook-placeholders.js";
import { checkHookPlaceholders } from "./index.js";

const mcp = (input: unknown, server: unknown = "plugin:server", tool: unknown = "mcp_tool") => ({
  type: "mcp_tool",
  server,
  tool,
  input,
});

const template = (event: string, matcher: unknown, ...hooks: Array<unknown>) => ({
  hookTypes: "hook-types.d.ts",
  hooks: { [event]: [matcher === undefined ? { hooks } : { matcher, hooks }] },
});

const check = (event: string, matcher: unknown, input: unknown) =>
  checkHookPlaceholders(template(event, matcher, mcp(input))).issues;

const unknown = (position: string, name: string, event: string, ...keys: Array<string | number>) => ({
  severity: "warning",
  code: "hook-placeholder-unknown",
  message: `${position} \${${name}}`,
  path: ["hooks", event, 0, "hooks", 0, "input", ...keys],
});

describe("checkHookPlaceholders", () => {
  it("accepts common fields, event fields and open roots", () => {
    const input = {
      a: "${session_id}",
      b: "${duration_ms}",
      c: "${tool_input.file_path}",
      d: "${tool_response}",
      e: "${tool_response.filePath}",
      f: "${mcp_server.name}",
      g: "${effort.level}",
      h: "${tool_input}",
      i: "${tool_response[0]}",
      j: "${cwd}/${tool_name}",
    };

    expect(check("PostToolUse", undefined, input)).toEqual([]);
  });

  it("reports an unknown placeholder with event, matcher, server:tool and path", () => {
    expect(checkHookPlaceholders(template("PostToolUse", "Edit", mcp({ key: "${abc}" })))).toEqual({
      issues: [unknown("PostToolUse->Edit->plugin:server:mcp_tool", "abc", "PostToolUse", "key")],
    });
  });

  it("drops the matcher segment for events without matcher support and empty matchers", () => {
    expect(check("UserPromptSubmit", "x", { key: "${abc}" })).toEqual([
      unknown("UserPromptSubmit->plugin:server:mcp_tool", "abc", "UserPromptSubmit", "key"),
    ]);

    for (const matcher of [undefined, "", 5]) {
      expect(check("PreToolUse", matcher, { key: "${abc}" })).toEqual([
        unknown("PreToolUse->plugin:server:mcp_tool", "abc", "PreToolUse", "key"),
      ]);
    }

    expect(check("PreToolUse", "*", { key: "${abc}" })).toEqual([
      unknown("PreToolUse->*->plugin:server:mcp_tool", "abc", "PreToolUse", "key"),
    ]);
  });

  it("uses the group and hook index in the path", () => {
    const input = { k: "${abc}" };

    const result = checkHookPlaceholders({
      hooks: {
        PreToolUse: [
          { matcher: "Bash", hooks: [{ type: "command", command: "echo" }] },
          { hooks: [{ type: "command", command: "echo" }, mcp(input, "s", "t")] },
        ],
      },
    });

    expect(result).toEqual({
      issues: [{
        severity: "warning",
        code: "hook-placeholder-unknown",
        message: "PreToolUse->s:t ${abc}",
        path: ["hooks", "PreToolUse", 1, "hooks", 1, "input", "k"],
      }],
    });
  });

  it("reports fields of other events", () => {
    expect(check("PreToolUse", undefined, { a: "${tool_response}" })).toEqual([
      unknown("PreToolUse->plugin:server:mcp_tool", "tool_response", "PreToolUse", "a"),
    ]);

    expect(check("PostToolUse", undefined, { a: "${prompt}" })).toEqual([
      unknown("PostToolUse->plugin:server:mcp_tool", "prompt", "PostToolUse", "a"),
    ]);

    expect(check("PostToolBatch", undefined, { a: "${tool_name}", b: "${tool_calls[0].tool_name}" })).toEqual([
      unknown("PostToolBatch->plugin:server:mcp_tool", "tool_name", "PostToolBatch", "a"),
    ]);
  });

  it("limits tool_input to Write and Edit fields for an exact Write/Edit matcher", () => {
    expect(check("PreToolUse", "Write|Edit", { a: "${tool_input}", b: "${tool_input.file_path}" })).toEqual([]);

    expect(check("PreToolUse", "Write|Edit", { a: "${tool_input.command}" })).toEqual([
      unknown("PreToolUse->Write|Edit->plugin:server:mcp_tool", "tool_input.command", "PreToolUse", "a"),
    ]);

    expect(check("PostToolUse", "Edit, Write", { a: "${tool_input.old_string}", b: "${tool_input.content}" }))
      .toEqual([]);

    expect(check("PreToolUse", "Write", { a: "${tool_input.old_string}" })).toEqual([
      unknown("PreToolUse->Write->plugin:server:mcp_tool", "tool_input.old_string", "PreToolUse", "a"),
    ]);
  });

  it("limits tool_input to the fields of the other listed built-in tools", () => {
    expect(check("PreToolUse", "Bash|Read", { a: "${tool_input.command}", b: "${tool_input.pages}" })).toEqual([]);

    expect(check("PostToolUse", "Bash", { a: "${tool_input.file_path}" })).toEqual([
      unknown("PostToolUse->Bash->plugin:server:mcp_tool", "tool_input.file_path", "PostToolUse", "a"),
    ]);
  });

  it.each(["mcp__.*", "^Edit$", "*", undefined, "Write|Foo", "Grep", "Bash|Glob", "constructor"])(
    "keeps tool_input open for the matcher %s",
    (matcher) => {
      expect(check("PreToolUse", matcher, { a: "${tool_input.anything}" })).toEqual([]);
    },
  );

  it("never narrows on events that are not tool events", () => {
    expect(check("PreSkillShellCommand", "Bash", { a: "${tool_input.anything}" })).toEqual([]);
  });

  it("scans nested values in order and ignores non-strings", () => {
    const input = { a: { b: ["${x}"] }, c: "${y}-${z}", n: 1, t: true, z: null };

    expect(check("PreToolUse", undefined, input)).toEqual([
      unknown("PreToolUse->plugin:server:mcp_tool", "x", "PreToolUse", "a", "b", 0),
      unknown("PreToolUse->plugin:server:mcp_tool", "y", "PreToolUse", "c"),
      unknown("PreToolUse->plugin:server:mcp_tool", "z", "PreToolUse", "c"),
    ]);
  });

  it("reports plugin variables and ignores text Claude Code does not substitute", () => {
    const input = {
      a: "${CLAUDE_PLUGIN_ROOT}",
      b: "${user_config.token}",
      c: "$${abc}",
      d: "${${def}}",
      e: "${cwd.}",
      literal: ["${}", "${ tool_name }", "${a-b}", "${.cwd}", "${1}", "${cwd[0]}", "${abc", "${cwd:-x}"],
    };

    expect(check("PreToolUse", undefined, input)).toEqual([
      unknown("PreToolUse->plugin:server:mcp_tool", "CLAUDE_PLUGIN_ROOT", "PreToolUse", "a"),
      unknown("PreToolUse->plugin:server:mcp_tool", "user_config.token", "PreToolUse", "b"),
      unknown("PreToolUse->plugin:server:mcp_tool", "abc", "PreToolUse", "c"),
      unknown("PreToolUse->plugin:server:mcp_tool", "def", "PreToolUse", "d"),
      unknown("PreToolUse->plugin:server:mcp_tool", "cwd.", "PreToolUse", "e"),
    ]);
  });

  it("skips unknown events, other hook types, invalid mcp_tool hooks and malformed shapes", () => {
    const bad = { k: "${abc}" };

    expect(check("NotAnEvent", undefined, bad)).toEqual([]);
    expect(check("constructor", undefined, bad)).toEqual([]);

    expect(checkHookPlaceholders(template("PreToolUse", undefined, { type: "command", command: "${abc}" })))
      .toEqual({ issues: [] });

    expect(checkHookPlaceholders(template("PreToolUse", undefined, mcp(bad, 5)))).toEqual({ issues: [] });
    expect(checkHookPlaceholders(template("PreToolUse", undefined, mcp(bad, "s", "")))).toEqual({ issues: [] });
    expect(checkHookPlaceholders(template("PreToolUse", undefined, mcp("${abc}")))).toEqual({ issues: [] });
    expect(checkHookPlaceholders({ hooks: { PreToolUse: ["x", null, { hooks: "x" }] } })).toEqual({ issues: [] });
    expect(checkHookPlaceholders({ hooks: { PreToolUse: "x" } })).toEqual({ issues: [] });
    expect(checkHookPlaceholders({ hooks: "x" })).toEqual({ issues: [] });

    for (const value of [null, [], "x", 1]) {
      expect(checkHookPlaceholders(value)).toEqual({ issues: [] });
    }
  });
});

describe("placeholderKind", () => {
  it.each([
    ["PostToolUse", undefined, "duration_ms", "number"],
    ["PostToolUseFailure", "Bash", "duration_ms", "number"],
    ["PostToolUseFailure", undefined, "is_interrupt", "boolean"],
    ["SessionStart", undefined, "seconds_since_last_response", "number"],
    ["SessionStart", undefined, "context_tokens", "number"],
    ["SessionStart", undefined, "estimated_cache_write_usd", "number"],
    ["SessionStart", undefined, "prompt_cache_likely_expired", "boolean"],
    ["PreModelSwitch", undefined, "prompt_cache_warm", "boolean"],
    ["MessageDisplay", undefined, "index", "number"],
    ["MessageDisplay", undefined, "final", "boolean"],
    ["Stop", undefined, "stop_hook_active", "boolean"],
    ["SubagentStop", undefined, "stop_hook_active", "boolean"],
    ["PostToolUse", undefined, "tool_name", "string"],
    ["PostToolUse", undefined, "session_id", "string"],
    ["SessionStart", undefined, "model", "string"],
    ["PostToolUse", undefined, "tool_input", "json"],
    ["PostToolUse", "Bash", "tool_input", "json"],
    ["PostToolUse", undefined, "tool_response", "json"],
    ["PreToolUse", undefined, "mcp_server", "json"],
    ["PostToolBatch", undefined, "tool_calls", "json"],
    ["InstructionsLoaded", undefined, "globs", "json"],
    ["Stop", undefined, "effort", "json"],
    ["Stop", undefined, "background_tasks", "json"],
    ["PostToolUse", undefined, "tool_response.filePath", "string"],
    ["Stop", undefined, "effort.level", "string"],
    ["PostToolUse", undefined, "tool_input.timeout", "string"],
    ["PostToolUse", "*", "tool_input.timeout", "string"],
    ["PostToolUse", "Bash|mcp__x__y", "tool_input.timeout", "string"],
    ["PostToolUse", "Glob", "tool_input.timeout", "string"],
    ["PostToolUse", "Bash", "tool_input.timeout", "number"],
    ["PostToolUse", "Bash", "tool_input.run_in_background", "boolean"],
    ["PostToolUse", "Bash", "tool_input.dangerouslyDisableSandbox", "boolean"],
    ["PostToolUse", "Bash", "tool_input.command", "string"],
    ["PostToolUse", "Bash", "tool_input.timeout.x", "string"],
    ["PostToolUse", "Edit", "tool_input.replace_all", "boolean"],
    ["PostToolUse", "Edit", "tool_input.timeout", "string"],
    ["PostToolUse", "Edit|Bash", "tool_input.timeout", "number"],
    ["PostToolUse", "Edit|Bash", "tool_input.replace_all", "boolean"],
    ["PostToolUse", "Agent|Bash", "tool_input.run_in_background", "boolean"],
    ["PostToolUse", "Read", "tool_input.offset", "number"],
    ["PostToolUse", "Read", "tool_input.limit", "number"],
    ["PostToolUse", "Read", "tool_input.allow_large", "boolean"],
    ["PostToolUse", "Read|WebFetch", "tool_input.offset", "number"],
    ["PostToolUse", "WebSearch", "tool_input.allowed_domains", "json"],
    ["PostToolUse", "WebSearch", "tool_input.blocked_domains", "json"],
    ["PostToolUse", "Bash", "abc", "string"],
    ["Unknown", undefined, "duration_ms", "string"],
    ["SessionStart", undefined, "duration_ms", "string"],
    ["UserPromptSubmit", "Bash", "duration_ms", "string"],
  ])("types %s (matcher %j) field %s as %s", (event, matcher, name, expected) => {
    expect(placeholderKind(event, { matcher }, name)).toBe(expected);
  });
});
