---
"@kwitsch/vitest-plugin-claude-code-mod": minor
---

BREAKING: a `next()` argument that omits a member `claude plugin test` requires is now skipped with the engine's reason: `description` of `agent.offer` and `tool.describe`, `text` of `attribution.text`, `skill.prompt` and `session.send`, `isHidden` of `command.describe` and `config.describe`, `wait` of `prompt.submit`, the offsets of `prompt.edit`, and a changed `source` (`agent.offer`), `agentId`, `status`, `subagentType` (`agent.report`), `command`, `immediate` (`command.describe`), `key` (`config.describe`) or `model` (`prompt.compose`). Omitting `mode` of `prompt.fill`, `isInteractive` of `session.start` or `text` of `turn.start` stays accepted, as the engine accepts it.
