---
"@kwitsch/vitest-plugin-claude-code-mod": minor
---

BREAKING: a mod's own call of `$.fs.read`, `$.fs.write`, `$.fs.remove`, `$.fs.rename`, `$.fs.copy`, `$.fs.list`, `$.fs.exists`, `$.fs.stat`, `$.fs.ancestors`, `$.store.get`, `$.store.set`, `$.store.delete`, `$.http.fetch`, `$.clock.sleep`, `$.clock.after` or `$.clock.every` with an argument `claude plugin test` rejects (a missing or non-string path, a non-string key, a `store.set` without a value, a non-number delay (also for `$.clock.after` and `$.clock.every`), a non-function callback) now throws `<plugin>: <message>` with the engine's wording (`$.fs.ancestors(undefined)` and `$.fs.ancestors(null)` throw the engine's bare runtime errors without the plugin prefix), where it resolved with the stub's answer before; `$.clock.every` with a non-function callback now throws instead of hanging the worker.
