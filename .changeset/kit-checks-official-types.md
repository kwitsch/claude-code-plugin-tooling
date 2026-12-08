---
"@kwitsch/vitest-plugin-claude-code-mod": patch
---

The kit's `expect` accepts a read-only array as a `toHaveProperty` path or as the items of `arrayContaining`, as the official `claude-code/testing` types do, and the typecheck now fails when `test`, `mock` or `expect` drift from the official declaration.
