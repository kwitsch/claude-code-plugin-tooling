---
"@kwitsch/vitest-plugin-claude-code-mod": minor
---

BREAKING: a `ui.tip` stub or hook answering a tip (`text` present) whose text is blank, not a string or over 500 characters, or whose id is not 1 to 64 letters, digits, `.`, `_` or `-` (a `null` id included) is now skipped and fails the test with the engine's reason `a tip that is not { text, id, label? } (a text that is not blank, of at most 500 characters, an id of 1 to 64 letters, digits, ".", "_" or "-")`, as `claude plugin test` 2.1.346 does; it passed before, because only the id was checked.
