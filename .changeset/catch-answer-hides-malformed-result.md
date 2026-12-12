---
"@kwitsch/vitest-plugin-claude-code-mod": minor
---

BREAKING: a stub or hook whose answer breaks its event's result rule (for example `{}` for `tool.check`, or a `{ value }` reply for `tool.call`) now fails the test even when its `.catch` handler answers validly, with the engine's `hook failed closed: <plugin>: errorKind=HooksError errorChars=<n> (<event>; its .catch answered)` line; the call still resolves with the catch handler's answer, and the test passed silently before.
