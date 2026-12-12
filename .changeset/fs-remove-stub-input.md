---
"@kwitsch/vitest-plugin-claude-code-mod": minor
---

BREAKING: a stub or hook on `fs.remove` now receives the call of a mod's `$.fs.remove(path, { ifVersion })` as `{ path, ifVersion? }`, as `claude plugin test` hands it (it resolves the path to an absolute one; the vitest plugin passes it as given), where it received `{}` before; `fs.remove` is no longer callable on the test's own `$`, as under `claude plugin test`.
