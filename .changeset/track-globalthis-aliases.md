---
"@kwitsch/claude-code-plugin-core": minor
"@kwitsch/rolldown-plugin-claude-code": minor
"@kwitsch/tsdown-preset-claude-code": minor
"@kwitsch/claude-code-plugin-cli": minor
"@kwitsch/vitest-plugin-claude-code-mod": minor
---

BREAKING: the `globals` and `timers` checks of `checkMod` now also report a watched name reached through a name declared from `globalThis`, a rest pattern taken from it, or a `for ... of` head over an array literal holding it, so mods using these forms are now rejected.
