---
"@kwitsch/vitest-plugin-claude-code-mod": patch
---

`read` and `update` now reject with an error that names the address when `$.state.get` does not answer `{ value, version: number }`, and `update` then writes nothing.
