---
"@kwitsch/vitest-plugin-claude-code-mod": minor
---

`claudeCodeMod` accepts a `declared` option with the `userConfig` entries of a project that declares them outside package.json (for example through the `manifest` option); a test's `options` are checked against them as against the package.json entries.
