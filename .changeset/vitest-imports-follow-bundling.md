---
"@kwitsch/vitest-plugin-claude-code-mod": minor
---

BREAKING: the `imports` sandbox rule now accepts bare imports the build bundles, so a mod that imports an npm package no longer needs `strictSandbox: { imports: false }`; `node:*` modules and Node builtins are still rejected.
