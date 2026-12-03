---
"@kwitsch/vitest-plugin-claude-code-mod": minor
---

BREAKING: the kit now follows Claude Code on four engine behaviours: a test's own stubs and streaming hooks run under a budget, `next.to(e, "core")` skips the test's stubs, a `$.state` write redraws only the sites whose last render read the value, and any `$.command.run` made from a `command.run` hook is refused.
