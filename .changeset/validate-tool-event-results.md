---
"@kwitsch/vitest-plugin-claude-code-mod": minor
---

BREAKING: a `tool.check`, `tool.judge`, `tool.run`, `tool.describe` or `tool.offer` stub or hook answering a malformed result is now skipped and fails the test with the engine's reason, as `claude plugin test` 2.1.345 does.
