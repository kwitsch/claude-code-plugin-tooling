---
"@kwitsch/vitest-plugin-claude-code-mod": minor
---

BREAKING: a mod's own `$.tool.check`, `$.tool.judge`, `$.tool.run`, `$.tool.describe`, `$.tool.offer`, `$.agent.offer`, `$.agent.report`, `$.agent.spawn`, `$.prompt.suggest`, `$.prompt.compose`, `$.prompt.submit`, `$.session.send`, `$.session.compact`, `$.session.load`, `$.config.set`, `$.vcs.detect`, `$.vcs.diff`, `$.vcs.isolate`, `$.vcs.list`, `$.vcs.release` or `$.vcs.status` call now resolves to the stub's reply in the event's own result shape (the whole reply, a `{ deny }` handed on instead of rejecting, `$.config.set` handing on `{ value }` or `{ deny }`), as `claude plugin test` does, where it rejected with "returned neither { value } nor { deny }"; a mod's `$.agent.spawn` no longer falls back to `model: "inherit"` and a `value` key no longer overrides the model.
