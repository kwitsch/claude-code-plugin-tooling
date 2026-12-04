---
"@kwitsch/vitest-plugin-claude-code-mod": minor
---

BREAKING: `mock.clock(on).set(ms)` throws `set(ms): a time in milliseconds at or past now (<now>); the clock does not run backwards` for a time before now (or one that is not a number), as `claude plugin test` does, instead of moving the clock backwards.
