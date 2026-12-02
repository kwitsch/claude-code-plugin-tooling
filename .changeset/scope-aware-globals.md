---
"@kwitsch/claude-code-plugin-core": minor
"@kwitsch/rolldown-plugin-claude-code": minor
"@kwitsch/tsdown-preset-claude-code": minor
"@kwitsch/claude-code-plugin-cli": minor
"@kwitsch/vitest-plugin-claude-code-mod": minor
---

BREAKING: the `globals` and `timers` mod rules now resolve names per scope, so a binding elsewhere in a file no longer hides a use, and they now report `globalThis.<name>`, `import x = require()` and uses in TS namespace bodies, enum member initializers and `export =` expressions, which can reject mods that passed before; `declare class C extends Buffer {}` and `import type { Buffer }` are no longer reported because they never run.
