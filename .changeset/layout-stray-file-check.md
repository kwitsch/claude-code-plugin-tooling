---
"@kwitsch/claude-code-plugin-core": minor
"@kwitsch/tsdown-preset-claude-code": minor
---

BREAKING: the final layout check now fails with `file-stray` on any file in the plugin that the manifest, `files`, the assets folder, a build output, README/LICENSE or the `package.json` `pluginBuild.assets` list does not name, and on symlinks, test files, TypeScript sources and `CLAUDE.md` unless `pluginBuild.assets` names the exact file, and warns `asset-redundant` for a `pluginBuild.assets` entry that is already covered.
