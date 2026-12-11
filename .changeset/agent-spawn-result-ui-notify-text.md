---
"@kwitsch/vitest-plugin-claude-code-mod": patch
---

Resolve `$.agent.spawn` from a `{ model, result: { agentId } }` stub like `claude plugin test`, and pass `{ text, ...options }` to a `ui.notify` stub instead of an empty event.
