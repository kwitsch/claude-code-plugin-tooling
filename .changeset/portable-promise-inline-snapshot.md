---
"@kwitsch/vitest-plugin-claude-code-mod": patch
---

Fix `portable` mode so `toMatchInlineSnapshot` behind `.resolves` or `.rejects` writes its snapshot into the test file.
