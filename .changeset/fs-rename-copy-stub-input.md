---
"@kwitsch/vitest-plugin-claude-code-mod": minor
---

BREAKING: a stub or hook on `fs.rename` or `fs.copy` now receives the paths of a mod's `$.fs.rename(from, to)` / `$.fs.copy(from, to)` call as `{ from, to }`, as `claude plugin test` hands them (it resolves them to absolute paths; the vitest plugin passes them as given), where it received `{}` before; `fs.rename` and `fs.copy` are no longer callable on the test's own `$`, as under `claude plugin test`.
