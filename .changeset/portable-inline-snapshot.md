---
"@kwitsch/vitest-plugin-claude-code-mod": patch
---

Fix `portable` mode so `toMatchInlineSnapshot` and `toThrowErrorMatchingInlineSnapshot` write their snapshot into the test file again (not verified behind `.resolves` or `.rejects`).
