---
"@kwitsch/vitest-plugin-claude-code-mod": minor
---

The plugin now aliases the bare `claude-code` import to `atom`, `derive`, `memberOf`, `read` and `update` over the kit's `$.state`, so mods that use atoms run under Vitest.
