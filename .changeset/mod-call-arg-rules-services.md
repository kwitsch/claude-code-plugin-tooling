---
"@kwitsch/vitest-plugin-claude-code-mod": minor
---

BREAKING: a mod's own call of `$.model.complete`, `$.model.classify`, `$.model.fork`, `$.mcp.call`, `$.mcp.connect`, `$.process.run`, `$.process.open`, `$.process.send`, `$.process.end`, `$.process.read`, `$.process.signal`, `$.process.close`, `$.agent.call`, `$.agent.register`, `$.tool.register` or `$.command.register` with an argument `claude plugin test` rejects (a missing, non-object or wrongly shaped request, a non-string server, a non-list argv, a missing token, a register spec without a name and description) now throws `<plugin>: <message>` with the engine's wording, where it resolved with the stub's answer before.
