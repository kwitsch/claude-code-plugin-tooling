---
"@kwitsch/claude-code-plugin-core": minor
---

Add `freeNames(code)`, which lists the names a script reads or writes without binding them itself, for example the variables a function's source closes over; it returns `undefined` when the source does not parse or exceeds `checkMod`'s size or nesting limits.
