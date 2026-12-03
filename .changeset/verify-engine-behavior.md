---
"@kwitsch/vitest-plugin-claude-code-mod": minor
---

BREAKING: the kit now matches Claude Code on these behaviours, so a test relying on the old one can fail: a test's own stubs and streaming hooks run under a budget; `next.to(e, "core")` skips the test's stubs; a `$.state` write redraws only the sites that read the value. The README deviation list is trimmed to what `claude plugin test` still does differently, and new conformance rows pin `.catch` replacement, `next.to` to core, re-entry, budgets and the `$.state` redraw scope.
