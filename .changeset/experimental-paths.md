---
"@kwitsch/claude-code-plugin-core": patch
---

`validateManifest` and `validateLayout` now check the paths in `experimental.themes` and `experimental.monitors`, and the stray-file check accepts the files they name. A `pluginBuild.assets` entry that lists such a path is now reported as `asset-redundant`; remove it.
