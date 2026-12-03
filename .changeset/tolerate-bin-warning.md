---
"@kwitsch/tsdown-preset-claude-code": patch
---

The final `claude plugin validate --strict` check no longer fails the build on its warning that claude.ai refuses files in `bin/`, (the project ships those files on purpose); it logs the warning instead.
