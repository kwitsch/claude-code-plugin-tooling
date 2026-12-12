---
"@kwitsch/vitest-plugin-claude-code-mod": minor
---

BREAKING: a plugin's hook that is skipped for a malformed result or `next()` argument no longer fails the test; the skip is only listed in the engine report, as under `claude plugin test`, and the chain beneath answers. A hook the test registers itself that breaks a rule still fails the test.
