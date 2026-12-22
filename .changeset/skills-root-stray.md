---
"@kwitsch/claude-code-plugin-core": patch
---

`validateLayout`'s stray-file check now allows the skills Claude Code loads when a manifest `skills` value is `.` or `./` (a root `SKILL.md`, or without one each direct subfolder with a `SKILL.md`), so a `pluginBuild.assets` entry that repeats such a skill is now reported as `asset-redundant`.
