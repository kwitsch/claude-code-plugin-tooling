---
"@kwitsch/vitest-plugin-claude-code-mod": patch
---

Fix `portable` mode on Windows, where the kit failed to recognise its own stack frames because of backslash paths.
