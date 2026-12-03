---
"@kwitsch/vitest-plugin-claude-code-mod": minor
---

BREAKING: a mod's own `$.prompt.submit` is answered with the event's result (`{ text }` or `{ drop }`) as under `claude plugin test`, no longer with `{ value }` or `{ deny }`.
