---
"@kwitsch/vitest-plugin-claude-code-mod": patch
---

Resolve `$.agent.spawn` from a `{ model, result: { agentId } }` stub like `claude plugin test`, and pass `{ text, ...options }` to a `ui.notify` stub instead of an empty event. A test cannot fire `$.ui.notify` itself, as with `$.ui.toast` and `$.ui.log`.

The conformance pin and the shipped `claude-code/testing` declaration move to Claude Code 2.1.345.
