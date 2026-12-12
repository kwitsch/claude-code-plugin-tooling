---
"@kwitsch/vitest-plugin-claude-code-mod": minor
---

BREAKING: a hook's `next()` argument is now checked for the events a mod dispatches with its own `$` call too (for example `session.send`), as `claude plugin test` does; the hook is skipped with `next() passed an argument with <reason>` where it was passed on unchecked before.
