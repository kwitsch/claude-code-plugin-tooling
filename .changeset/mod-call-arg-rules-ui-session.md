---
"@kwitsch/vitest-plugin-claude-code-mod": minor
---

BREAKING: a mod's own call of `$.ui.open`, `$.ui.close`, `$.ui.place`, `$.ui.copy`, `$.ui.view`, `$.ui.notify`, `$.ui.cancelNotify`, `$.ui.blit`, `$.theme.set`, `$.prompt.paint`, `$.turn.abort`, `$.session.messages`, `$.session.usage` or `$.session.redact` with an argument `claude plugin test` rejects (a missing or non-object argument, an id, text, key or turn id that is not a string, an empty `$.theme.set`, a `$.prompt.paint` without a list of decorations, a string, a number or `null` for `$.session.messages` or `$.session.usage`, a `$.ui.blit` object with neither `cells` nor `source`) now throws `<plugin>: <message>` with the engine's wording, where it resolved with the stub's answer before.
