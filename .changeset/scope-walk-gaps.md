---
"@kwitsch/claude-code-plugin-core": minor
"@kwitsch/rolldown-plugin-claude-code": minor
"@kwitsch/tsdown-preset-claude-code": minor
"@kwitsch/claude-code-plugin-cli": minor
"@kwitsch/vitest-plugin-claude-code-mod": minor
---

BREAKING: the `globals` and `timers` rules of `checkMod` now also report a watched global reached through a template-literal key, a comma expression, destructuring from `globalThis`, `import x = <name>.…`, a parameter default that a body `var` hides, or a `switch` discriminant that a function declared in a case hides.
