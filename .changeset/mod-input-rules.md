---
"@kwitsch/vitest-plugin-claude-code-mod": minor
---

BREAKING: the input a test hands to `$.<namespace>.<event>(input)` and the argument a hook hands to `next(...)` or `next.to(...)` are now checked for `ui.render`, `agent.offer`, `agent.report`, `prompt.submit`, `prompt.fill`, `prompt.suggest`, `prompt.edit`, `prompt.section`, `prompt.context`, `prompt.compose`, `prompt.attachment`, `tool.describe`, `command.describe`, `config.set`, `config.describe`, `skill.prompt`, `attribution.text`, `session.start`, `session.receive`, `session.send`, `session.compact`, `turn.start` and `turn.complete`, as `claude plugin test` does: a test's call with a missing or malformed argument rejects `test: next() passed an argument with <reason>`, and a hook that passes one is skipped with `<plugin>: next() passed an argument with <reason>` and fails the test, where both passed before; a `ui.mount` without `props` now draws with `props: {}`.
