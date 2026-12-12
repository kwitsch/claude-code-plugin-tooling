---
"@kwitsch/vitest-plugin-claude-code-mod": minor
---

BREAKING: a test stub on `process.spawn` is now handled like `claude plugin test` does. A `{ value }` answer reaches the mod as the value and a `{ deny }` answer makes the mod's `$.process.spawn` throw `<plugin>: $.process.spawn: <reason>`, where the mod got the raw answer before. An answer with neither, a missing result, and a chunk that is not `{ stream: "stdout" | "stderr", text: <non-empty string> }` skip the stub with the engine's reason.
