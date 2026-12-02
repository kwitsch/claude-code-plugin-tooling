import { expect, it } from "vitest";
import { mcpToolHooks } from "./mcp-tool-hooks.js";

const valid = { type: "mcp_tool", server: "s", tool: "t", input: { a: 1 } };
const broken = { type: "mcp_tool", server: "s" };
const group = { matcher: "Bash", hooks: [{ type: "command", command: "echo" }, valid, broken, "x"] };

it("lists mcp_tool hooks with event, group, hook, path and a call only when valid", () => {
  expect(mcpToolHooks({ hooks: { PreToolUse: [group, "x"], Stop: "x" } })).toEqual([
    {
      event: "PreToolUse",
      group,
      hook: valid,
      path: ["hooks", "PreToolUse", 0, "hooks", 1],
      call: { server: "s", tool: "t", input: { a: 1 } },
    },
    { event: "PreToolUse", group, hook: broken, path: ["hooks", "PreToolUse", 0, "hooks", 2], call: undefined },
  ]);
});

it("returns nothing without hooks", () => {
  expect(mcpToolHooks({})).toEqual([]);
  expect(mcpToolHooks({ hooks: "x" })).toEqual([]);
});
