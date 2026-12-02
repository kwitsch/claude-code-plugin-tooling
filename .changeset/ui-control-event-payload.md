---
"@kwitsch/vitest-plugin-claude-code-mod": minor
---

BREAKING: the kit's `ui.press`, `ui.input` and `ui.select` events now carry the engine's payload (`element` replaces `key`, plus `component` and `surface`; `ui.input` carries `kind` and `value`, the typed text, and `ui.select` carries `value`) and the dispatch acts on the value a hook forwards through `next`, so a hook that reads `e.key` on a control event must read `e.element`.
