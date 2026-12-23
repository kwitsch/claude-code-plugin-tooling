---
"@kwitsch/claude-code-plugin-core": minor
"@kwitsch/rolldown-plugin-claude-code": minor
"@kwitsch/tsdown-preset-claude-code": minor
"@kwitsch/claude-code-plugin-cli": minor
"@kwitsch/vitest-plugin-claude-code-mod": minor
---

BREAKING: the `globals` and `timers` rules of `checkMod` now also report a `for ... of` head over a wrapped array literal holding `globalThis` (parentheses, a comma expression, `as`, `satisfies`, `!` or a type assertion), so mods using these forms are now rejected.
