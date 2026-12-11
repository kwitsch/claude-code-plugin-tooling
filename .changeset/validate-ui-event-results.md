---
"@kwitsch/vitest-plugin-claude-code-mod": minor
---

BREAKING: a `ui.render`, `ui.tip`, `ui.offer`, `ui.scroll` or `ui.focus` stub or hook answering a malformed result is now skipped and fails the test with the engine's reason, as `claude plugin test` 2.1.345 does.
