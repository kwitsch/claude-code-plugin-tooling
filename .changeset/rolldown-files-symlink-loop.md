---
"@kwitsch/rolldown-plugin-claude-code": patch
---

`loadProject` now reports a `files` source that runs into a symbolic link loop or has a too long file name as `path-missing` instead of rejecting.
