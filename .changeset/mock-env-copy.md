---
"@kwitsch/vitest-plugin-claude-code-mod": patch
---

`mock.env` copies its variables when it is called, as `claude plugin test` does, so later changes to the object are not seen.
