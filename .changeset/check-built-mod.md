---
"@kwitsch/vitest-plugin-claude-code-mod": minor
---

The sandbox check runs on the built hook modules (`plugin/hooks/hooks.json` and the sibling chunks they import) when they exist, as Claude Code loads them, instead of on the unbundled source, so a source above the size limit that builds small needs no `size` switch; without a build the source is checked as before.
