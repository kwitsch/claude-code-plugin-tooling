---
"@kwitsch/rolldown-plugin-claude-code": minor
"@kwitsch/tsdown-preset-claude-code": minor
"@kwitsch/claude-code-plugin-cli": minor
"@kwitsch/claude-code-plugin-core": patch
---

BREAKING: the mod build check and `claude-code-check-mod` now also reject mods that use `process`, `Buffer`, `fetch` or `require` (the `globals` rule), and every mod issue now names its line and rule.
