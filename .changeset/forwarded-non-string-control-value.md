---
"@kwitsch/vitest-plugin-claude-code-mod": patch
---

A value that a hook forwards on a control event now reaches an Input or Select closure only when it is a string; null, undefined, a missing value, a number or an object fall back to the original value, as in Claude Code.
