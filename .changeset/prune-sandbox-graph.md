---
"@kwitsch/vitest-plugin-claude-code-mod": patch
---

strictSandbox now stops checking a module once the mod no longer imports it, so a test that imports that module directly no longer fails with a sandbox error in watch mode, even when the test imports it before the mod is reloaded.
