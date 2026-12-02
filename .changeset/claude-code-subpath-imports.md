---
"@kwitsch/claude-code-plugin-core": minor
"@kwitsch/claude-code-plugin-cli": minor
"@kwitsch/rolldown-plugin-claude-code": minor
"@kwitsch/tsdown-preset-claude-code": minor
"@kwitsch/vitest-plugin-claude-code-mod": minor
---

A mod may import `claude-code/<subpath>`: the build leaves it external and the sandbox check accepts it. Core exports `isNeverBundled`, and the rejection message now names the subpaths.
