---
"@kwitsch/vitest-plugin-claude-code-mod": patch
---

`update` now throws after 1000 missed writes instead of looping forever, and throws on a `$.state.set` answer that is not `{ isSet: boolean, version: number }`.
