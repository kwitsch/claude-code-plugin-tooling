---
"@kwitsch/vitest-plugin-claude-code-mod": minor
---

BREAKING: a test's own stubs and streaming hooks now run under a budget, `next.to(e, "core")` skips the test's stubs, and a `$.state` write redraws only the sites whose last render read the value.
