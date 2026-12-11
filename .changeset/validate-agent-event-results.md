---
"@kwitsch/vitest-plugin-claude-code-mod": minor
---

BREAKING: an `agent.offer`, `agent.spawn` or `agent.report` stub or hook answering a malformed result (no boolean `isOffered`; neither `model` nor `deny`; neither `text` nor `consumed`) is now skipped and fails the test with the engine's reason, as `claude plugin test` 2.1.345 does; an `agent.spawn` answer with only `result` or `value` no longer resolves.
