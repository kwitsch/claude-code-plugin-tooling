---
"@kwitsch/rolldown-plugin-claude-code": minor
"@kwitsch/tsdown-preset-claude-code": minor
"@kwitsch/claude-code-plugin-cli": minor
---

BREAKING: the mod build check and `claude-code-check-mod` now also reject mods that use `process`, `Buffer`, `fetch` or `require` (the `globals` rule), and each mod issue now names its rule and, where known, its line.
