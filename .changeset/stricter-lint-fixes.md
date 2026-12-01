---
"@kwitsch/claude-code-plugin-core": patch
"@kwitsch/claude-code-plugin-cli": patch
"@kwitsch/tsdown-preset-claude-code": patch
"@kwitsch/rolldown-plugin-claude-code": patch
"@kwitsch/vitest-plugin-claude-code-mod": patch
---

Internal cleanups from a stricter lint config. A `package.json` that is not a JSON object now fails with a "cannot read" error, a RegExp leaf in a mod test matcher matches only primitives, and `test()` throws at registration when its body is missing.
