---
"@kwitsch/vitest-plugin-claude-code-mod": minor
---

BREAKING: a `command.describe`, `command.run`, `config.set`, `config.describe`, `telemetry.log`, `telemetry.mark`, `skill.prompt` or `attribution.text` stub or hook answering a malformed result is now skipped and fails the test with the engine's reason, as `claude plugin test` 2.1.345 does; a `command.run` answer of `null`, a `command.describe` answer without `description`, a `config.describe` answer without `label`, a `skill.prompt` or `attribution.text` answer without `text`, and a `telemetry.log` or `telemetry.mark` answer that is neither `{ value }` nor `{ deny }` are no longer passed through.
