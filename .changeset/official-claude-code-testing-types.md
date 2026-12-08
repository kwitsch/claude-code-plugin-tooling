---
"@kwitsch/vitest-plugin-claude-code-mod": minor
---

BREAKING: the types of the `testing` entry now come from Claude Code's own `claude-code` and `claude-code/testing` declarations (include the `.claude-plugin/types/claude-code/index.d.ts` that Claude Code writes in your `tsconfig.json`, see the README): `test` and `mock` take the official types, `Mock`, `Mounted`, `FoundElement`, `TestOptions`, `On`, `Hook`, `Next`, `NextBudget` and `Tier` are the official ones, and the kit's own `Body`, `Clock`, `TestApi` and `TestFn` types are removed. `HookApi` is now the official `EngineInterface`, `TargetTier` no longer includes `prepend`, and `tier` rejects `core`. A `paths` entry that maps `claude-code/testing` to `dist/testing.d.mts` must be deleted.
