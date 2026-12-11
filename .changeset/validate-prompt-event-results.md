---
"@kwitsch/vitest-plugin-claude-code-mod": minor
---

BREAKING: a `prompt.fill`, `prompt.suggest`, `prompt.edit`, `prompt.change`, `prompt.autocomplete`, `prompt.section`, `prompt.context`, `prompt.compose`, `prompt.attachment`, `prompt.mention` or `prompt.submit` stub or hook answering a malformed result is now skipped and fails the test with the engine's reason, as `claude plugin test` 2.1.345 does; a `prompt.edit` answer needs a whole `cursor` next to `text`, and a `prompt.submit` answer needs `text` or `drop`.
