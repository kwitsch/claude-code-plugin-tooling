---
"@kwitsch/claude-code-plugin-core": minor
"@kwitsch/claude-code-plugin-cli": minor
"@kwitsch/rolldown-plugin-claude-code": minor
"@kwitsch/tsdown-preset-claude-code": minor
"@kwitsch/vitest-plugin-claude-code-mod": minor
---

The `globals` mod rule no longer reports a `typeof` guard on `process`, `Buffer`, `fetch` or `require`, and core exports `checkModSandbox`, which applies the rule set and issue formatting that the Rolldown plugin and `claude-code-check-mod` share.
