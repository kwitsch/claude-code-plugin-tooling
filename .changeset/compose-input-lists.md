---
"@kwitsch/vitest-plugin-claude-code-mod": minor
---

BREAKING: a `next()` argument of `prompt.compose` without `outputStyle` (null, or `{ name, isKeepingCodingInstructions }`) or without the name lists `tools`, `traits` and `surfaces` is now skipped with the engine's reason, as under `claude plugin test`.
