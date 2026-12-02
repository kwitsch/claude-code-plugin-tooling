---
"@kwitsch/claude-code-plugin-core": minor
"@kwitsch/vitest-plugin-claude-code-mod": minor
---

BREAKING: the vitest plugin now checks the mod's modules against the Claude Code sandbox and fails the test run on a violation by default (`strictSandbox`), using new opt-in `globals` and `timers` rules, rule switches and line numbers in core's `checkMod`.
