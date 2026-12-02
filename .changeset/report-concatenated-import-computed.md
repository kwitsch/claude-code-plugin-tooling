---
"@kwitsch/claude-code-plugin-core": patch
---

`checkMod` now reports a concatenated `import()` argument such as `import("./a/" + n)` as a `computedImport` issue instead of accepting it or printing a garbled `imports` message, and it accepts a template literal without expressions like ``import(`./a/b.js`)`` as a static specifier.
