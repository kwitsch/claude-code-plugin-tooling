---
"@kwitsch/claude-code-plugin-core": minor
"@kwitsch/vitest-plugin-claude-code-mod": minor
---

BREAKING: the vitest plugin now checks the mod's modules against the Claude Code sandbox and fails the test run on a violation by default (`strictSandbox`). Core's `checkMod` gains opt-in `globals` and `timers` rules, rule switches and a `rule` and a line number on its issues, and it now ignores type-only imports and exports.
