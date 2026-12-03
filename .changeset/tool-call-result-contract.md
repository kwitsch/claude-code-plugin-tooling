---
"@kwitsch/vitest-plugin-claude-code-mod": minor
---

BREAKING: a `tool.call` stub or hook must now answer `{ result }` or `{ deny }` as Claude Code does, so `{ value: x }` becomes `{ result: x }` and otherwise skips the hook and fails the test, and `$.tool.call` inside a hook now resolves to the whole reply, so the unwrap of `value` and the refuse on `{ deny }` are gone. A `.catch` handler of a `tool.call` hook needs the same shape for its answer.
