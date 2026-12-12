---
"@kwitsch/vitest-plugin-claude-code-mod": minor
---

BREAKING: a mod's own call of `$.config.set`, `$.prompt.suggest`, `$.session.send`, `$.session.load`, `$.session.compact`, `$.tool.check`, `$.vcs.detect`, `$.vcs.diff`, `$.vcs.isolate`, `$.vcs.list`, `$.vcs.release` or `$.vcs.status` with an argument `claude plugin test` rejects (a missing, string, number or `null` argument, a `$.config.set` without a non-empty `key` or with a `value` that is not a boolean, a string, a number or a list of strings, an empty `$.prompt.suggest` text, a `$.session.send` without a non-empty `to` and `text`, a `$.tool.check` without a `tool` and an object `input`, a bare string for `$.vcs.detect`, `$.vcs.diff` or `$.vcs.list`, a relative path where `$.vcs.isolate`, `$.vcs.release` or `$.vcs.status` need an absolute one), or of `$.session.load` or `$.session.compact` from a `command.run` hook, now throws `<plugin>: <message>` with the engine's wording, where it resolved with the stub's answer before.
