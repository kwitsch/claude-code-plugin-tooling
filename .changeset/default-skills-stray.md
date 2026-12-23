---
"@kwitsch/claude-code-plugin-core": patch
---

The `validateLayout` stray-file check no longer reports skills that Claude Code loads without a manifest entry (the default `skills/` folder and an un-named root `SKILL.md`), so a `pluginBuild.assets` entry that lists such a skill is now reported as `asset-redundant`: remove the entry, because the warning fails a tsdown preset build under its default `strict`.
