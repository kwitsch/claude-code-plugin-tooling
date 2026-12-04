---
"@kwitsch/vitest-plugin-claude-code-mod": patch
---

`mock.clock` registers its `clock.sleep`, `clock.after` and `clock.every` stubs through the `on` it is given, like `clock.now`, so a function that wraps the test's `on` sees all four, as under `claude plugin test`.
