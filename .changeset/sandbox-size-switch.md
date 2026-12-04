---
"@kwitsch/vitest-plugin-claude-code-mod": minor
---

`strictSandbox: { size: false }` reports a mod source above 65536 UTF-16 code units as a warning, so a mod with long doc comments that builds small can run its tests without switching the whole sandbox check off.
