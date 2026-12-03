---
"@kwitsch/vitest-plugin-claude-code-mod": minor
---

BREAKING: a test's second `on(...)` without a matcher for the same event, also after a `mock.*` helper registered it, now fails with the engine's `hooks module did not load: on("<event>") registered twice`.
