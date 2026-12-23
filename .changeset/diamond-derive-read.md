---
"@kwitsch/vitest-plugin-claude-code-mod": patch
---

`read` now loads a source shared by several derived values once per call, so a diamond-shaped `derive` graph no longer makes exponentially many `$.state.get` calls.
