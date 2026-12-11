---
"@kwitsch/vitest-plugin-claude-code-mod": minor
---

BREAKING: a `vcs.detect`, `vcs.diff`, `vcs.isolate`, `vcs.list`, `vcs.status` or `vcs.release` stub or hook answering a malformed result is now skipped and fails the test with the engine's reason, as `claude plugin test` 2.1.345 does; `vcs.detect` accepts `null` (no working copy), `vcs.diff` and `vcs.status` accept `{ unknown }`, and the other events accept only the shape their result type documents.
