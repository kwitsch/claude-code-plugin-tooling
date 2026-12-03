---
"@kwitsch/vitest-plugin-claude-code-mod": minor
---

BREAKING: a test's `options` are checked against the `userConfig` declared in `package.json` (type, `min`, `max`, `required`) and fail the test with Claude Code's `options do not fit plugin.json userConfig: <Title> must be ...` text instead of reaching the mod.
