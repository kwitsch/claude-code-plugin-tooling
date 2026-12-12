---
"@kwitsch/vitest-plugin-claude-code-mod": patch
---

A hook registered on a wildcard pattern (`"*"`, `"command.*"`) is now held by `command.run` only while it handles `command.run`, as `claude plugin test` decides by the dispatched event; `$.session.compact` and `$.session.load` from such a hook handling another event are no longer refused with the `command.run` message.
