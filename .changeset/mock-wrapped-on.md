---
"@kwitsch/vitest-plugin-claude-code-mod": patch
---

`mock.clock` accepts a function that wraps the test's `on`, as `claude plugin test` does, instead of throwing `mock: pass the test's own on`.
