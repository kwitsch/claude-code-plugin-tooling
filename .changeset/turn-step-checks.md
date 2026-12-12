---
"@kwitsch/vitest-plugin-claude-code-mod": minor
---

BREAKING: a `turn.step` hook is now checked like `claude plugin test` checks it. A returned value that is not an object, answers another `{ turnId, index }`, lacks `answer` or `toolUses`, or is missing when the hook never read `next`, and a `next()` argument with a changed `turnId`, `index` or `messageCount` or without a `model`, skip the hook with the engine's reason. `process.spawn` is unchanged: the engine validates none of its `next()` arguments.
