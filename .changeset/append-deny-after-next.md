---
"@kwitsch/vitest-plugin-claude-code-mod": minor
---

BREAKING: a `session.append` hook that answers `{ deny }` after it called `next` is now skipped with `returned a deny after next stored the row (refuse in place of next)`, as under `claude plugin test`, where it was accepted before.
