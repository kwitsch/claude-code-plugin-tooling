---
"@kwitsch/claude-code-plugin-core": minor
"@kwitsch/claude-code-plugin-cli": minor
---

Add an opt-in `hookTypes` object form (`{ "file": ..., "converter": true }`) that generates `McpToolHookTypedInputs` and a self-contained `typedHookInput` converter turning the string placeholder values of `mcp_tool` hook inputs back into numbers, booleans and parsed JSON, with field types verified against Claude Code 2.1.332.
