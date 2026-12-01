---
"@kwitsch/vitest-plugin-claude-code-mod": patch
---

Inline the testing kit on Windows, where the inline pattern never matched because it kept backslashes while Vite module ids use forward slashes.
