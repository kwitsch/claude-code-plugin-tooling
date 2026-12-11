---
"@kwitsch/vitest-plugin-claude-code-mod": patch
---

Resolve `$.command.run` from a stub answering a plain `CommandRunResult` (`{}`, `{ text }`, `{ exitCode }`) like `claude plugin test`, instead of rejecting with `returned neither { value } nor { deny }`.
