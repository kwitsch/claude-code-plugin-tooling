---
"@kwitsch/vitest-plugin-claude-code-mod": minor
---

BREAKING: the kit follows `claude plugin test` of Claude Code 2.1.339: a hook's budget is 40 s and a `.catch` handler's grace 15 s (2.1.337 and earlier gave 10 s and 1 s), `expect` gains the official `toStartWith` and `toEndWith`, `portable` mode treats all 23 official matchers as documented instead of eight, and the package ships the official `claude-code/testing` declaration as `dist/claude-code.d.ts`, referenced by the types of the `testing` entry.
