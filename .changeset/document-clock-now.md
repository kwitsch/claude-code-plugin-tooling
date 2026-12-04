---
"@kwitsch/vitest-plugin-claude-code-mod": patch
---

The README states that `mock.clock` moves only `$.clock`, never a mod's own `Date.now()`, and that a mod reads `await $.clock.now()` to make its time windows testable under both runners; a test pins that `$.clock.now()` follows `mock.clock`.
