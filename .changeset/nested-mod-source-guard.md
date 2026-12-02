---
"@kwitsch/claude-code-plugin-core": minor
"@kwitsch/rolldown-plugin-claude-code": minor
"@kwitsch/tsdown-preset-claude-code": minor
"@kwitsch/claude-code-plugin-cli": minor
"@kwitsch/vitest-plugin-claude-code-mod": minor
---

BREAKING: `checkMod` now reports a mod source whose brackets, parens or braces (strings and comments included) nest deeper than 128 levels as a `syntax` issue, so such a source now fails the build, the CLI check and the vitest plugin instead of crashing the parser or passing.
