---
"@kwitsch/claude-code-plugin-core": patch
---

`validateLayout` now reports a manifest `icon` that does not exist as `path-missing`, and one that is a directory as `path-invalid`. An `https://` icon URL is not checked.
