---
"@kwitsch/vitest-plugin-claude-code-mod": minor
---

BREAKING: a throwing `ui.render` hook no longer rejects `$.ui.mount` (the mount resolves, the hook is reported as skipped and the test fails, as in Claude Code, and `redraw()` resolves too) and the bottom of the `ui.render` chain no longer throws `no implementation for ui.render` (it returns the engine node, and a second `unmount()` now rejects), and the mounted UI handle gains `keepsBeneath()`, `redraw()` and the client acts `key`, `pointer`, `post`, `advance`, `setBeneath`, `resize`, `setWindowFocused` and `setMotionReduced`, which behave as Claude Code does for a drawing without a Client.
