---
"@kwitsch/vitest-plugin-claude-code-mod": minor
---

BREAKING: a `session.start`, `session.receive`, `session.append`, `session.send`, `session.compact`, `session.load`, `session.attach`, `session.detach`, `session.measure`, `session.stop`, `session.state`, `session.end`, `turn.start` or `turn.complete` stub or hook answering a malformed result is now skipped and fails the test with the engine's reason, as `claude plugin test` 2.1.345 does; a `session.append` hook must call `next` (only a plugin's own append may be refused with `{ deny }`), a `session.load` hook answers `{ skip }` or the `{ id }` after calling `next`, and the other events accept only the shape their result type documents.
