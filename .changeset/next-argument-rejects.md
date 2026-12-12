---
"@kwitsch/vitest-plugin-claude-code-mod": minor
---

BREAKING: a hook's `next(argument)` or `next.to(argument, tier)` with an argument `claude plugin test` rejects now returns a rejected promise, as the engine does, instead of throwing synchronously, so `next(bad).catch(handler)` reaches its handler; a hook that does not catch it is still skipped and fails the test.
