---
"@kwitsch/vitest-plugin-claude-code-mod": minor
---

BREAKING: `$.turn.complete`, `$.session.start` and `$.session.end` are no longer functions on a mod's `$`, as under `claude plugin test`, where a mod cannot call them (`$.turn.complete is not a function`); only a test dispatches these events.
