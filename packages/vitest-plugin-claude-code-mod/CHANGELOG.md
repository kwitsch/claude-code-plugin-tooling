# @kwitsch/vitest-plugin-claude-code-mod

## 0.54.1

### Patch Changes

- c0d66c2: Compatibility table names Claude Code 2.1.357, the version of the vendored `claude-code` declaration.
- Updated dependencies [0b68126]
  - @kwitsch/claude-code-plugin-core@0.20.1

## 0.54.0

### Minor Changes

- de60c36: BREAKING: the `globals` and `timers` rules of `checkMod` now also report a `for ... of` head over a wrapped array literal holding `globalThis` (parentheses, a comma expression, `as`, `satisfies`, `!` or a type assertion), so mods using these forms are now rejected.

### Patch Changes

- Updated dependencies [de60c36]
  - @kwitsch/claude-code-plugin-core@0.20.0

## 0.53.15

### Patch Changes

- Updated dependencies [1171aab]
  - @kwitsch/claude-code-plugin-core@0.19.10

## 0.53.14

### Patch Changes

- dd0784a: `read` and `update` now reject with an error that names the address when `$.state.get` does not answer `{ value, version: number }`, and `update` then writes nothing.

## 0.53.13

### Patch Changes

- 8ffeb29: `update` now throws after 1000 missed writes instead of looping forever, and throws on a `$.state.set` answer that is not `{ isSet: boolean, version: number }`.

## 0.53.12

### Patch Changes

- 5cbd5bc: `read` now loads a source shared by several derived values once per call, so a diamond-shaped `derive` graph no longer makes exponentially many `$.state.get` calls.

## 0.53.11

### Patch Changes

- Updated dependencies [bbfbf02]
  - @kwitsch/claude-code-plugin-core@0.19.9

## 0.53.10

### Patch Changes

- Updated dependencies [dea4ef3]
  - @kwitsch/claude-code-plugin-core@0.19.8

## 0.53.9

### Patch Changes

- Updated dependencies [92f2b5e]
  - @kwitsch/claude-code-plugin-core@0.19.7

## 0.53.8

### Patch Changes

- Updated dependencies [120d34d]
  - @kwitsch/claude-code-plugin-core@0.19.6

## 0.53.7

### Patch Changes

- Updated dependencies [00f23b6]
  - @kwitsch/claude-code-plugin-core@0.19.5

## 0.53.6

### Patch Changes

- Updated dependencies [c08b8b8]
  - @kwitsch/claude-code-plugin-core@0.19.4

## 0.53.5

### Patch Changes

- Updated dependencies [85f19ac]
  - @kwitsch/claude-code-plugin-core@0.19.3

## 0.53.4

### Patch Changes

- Updated dependencies [da12def]
  - @kwitsch/claude-code-plugin-core@0.19.2

## 0.53.3

### Patch Changes

- Updated dependencies [4f3c610]
  - @kwitsch/claude-code-plugin-core@0.19.1

## 0.53.2

### Patch Changes

- Updated dependencies [44ea9c5]
  - @kwitsch/claude-code-plugin-core@0.19.0

## 0.53.1

### Patch Changes

- a1aac44: Compatibility table names Claude Code 2.1.346, the version of the vendored `claude-code` declaration.

## 0.53.0

### Minor Changes

- 7fda956: The plugin now aliases the bare `claude-code` import to `atom`, `derive`, `memberOf`, `read` and `update` over the kit's `$.state`, so mods that use atoms run under Vitest.

## 0.52.0

### Minor Changes

- 980b151: BREAKING: a hook's `next()` argument is now checked for the events a mod dispatches with its own `$` call too (for example `session.send`), as `claude plugin test` does; the hook is skipped with `next() passed an argument with <reason>` where it was passed on unchecked before.

## 0.51.0

### Minor Changes

- db7d5ea: BREAKING: a test stub on `process.spawn` is now handled like `claude plugin test` does. A `{ value }` answer reaches the mod as the value and a `{ deny }` answer makes the mod's `$.process.spawn` throw `<plugin>: $.process.spawn: <reason>`, where the mod got the raw answer before. An answer with neither, a missing result, and a chunk that is not `{ stream: "stdout" | "stderr", text: <non-empty string> }` skip the stub with the engine's reason.

## 0.50.0

### Minor Changes

- 0ccaf1c: BREAKING: a plugin's hook that is skipped for a malformed result or `next()` argument no longer fails the test; the skip is only listed in the engine report, as under `claude plugin test`, and the chain beneath answers. A hook the test registers itself that breaks a rule still fails the test.

## 0.49.0

### Minor Changes

- dab854e: BREAKING: a `turn.step` hook is now checked like `claude plugin test` checks it. A returned value that is not an object, answers another `{ turnId, index }`, lacks `answer` or `toolUses`, or is missing when the hook never read `next`, and a `next()` argument with a changed `turnId`, `index` or `messageCount` or without a `model`, skip the hook with the engine's reason. `process.spawn` is unchanged: the engine validates none of its `next()` arguments.

## 0.48.0

### Minor Changes

- 7d8b13d: BREAKING: a `next()` argument of `prompt.compose` without `outputStyle` (null, or `{ name, isKeepingCodingInstructions }`) or without the name lists `tools`, `traits` and `surfaces` is now skipped with the engine's reason, as under `claude plugin test`.

## 0.47.0

### Minor Changes

- 7f05777: BREAKING: a `next()` argument that omits a member `claude plugin test` requires is now skipped with the engine's reason: `description` of `agent.offer` and `tool.describe`, `text` of `attribution.text`, `skill.prompt` and `session.send`, `isHidden` of `command.describe` and `config.describe`, `wait` of `prompt.submit`, the offsets of `prompt.edit`, and a changed `source` (`agent.offer`), `agentId`, `status`, `subagentType` (`agent.report`), `command`, `immediate` (`command.describe`), `key` (`config.describe`) or `model` (`prompt.compose`). Omitting `mode` of `prompt.fill`, `isInteractive` of `session.start` or `text` of `turn.start` stays accepted, as the engine accepts it.

## 0.46.2

### Patch Changes

- 9712262: refactor: move the drift test that reads the pinned declaration into a `.contract.test.ts` file; no behavior change.

## 0.46.1

### Patch Changes

- 541da31: Documents and tests that the result and input rules match the declarations of Claude Code 2.1.345, and refreshes the README Compatibility table.

## 0.46.0

### Minor Changes

- d41edab: BREAKING: a `session.append` hook that answers `{ deny }` after it called `next` is now skipped with `returned a deny after next stored the row (refuse in place of next)`, as under `claude plugin test`, where it was accepted before.

## 0.45.1

### Patch Changes

- 2c718f1: refactor: move the hook-chain selection out of the engine core module; no behavior change.

## 0.45.0

### Minor Changes

- f64bd35: BREAKING: a stub or hook on `fs.remove` now receives the call of a mod's `$.fs.remove(path, { ifVersion })` as `{ path, ifVersion? }`, as `claude plugin test` hands it (it resolves the path to an absolute one; the vitest plugin passes it as given), where it received `{}` before; `fs.remove` is no longer callable on the test's own `$`, as under `claude plugin test`.

## 0.44.2

### Patch Changes

- 0686495: refactor: move the engine modules of `src/testing` into `src/testing/engine/`; no behavior change.

## 0.44.1

### Patch Changes

- bb0682c: A hook registered on a wildcard pattern (`"*"`, `"command.*"`) is now held by `command.run` only while it handles `command.run`, as `claude plugin test` decides by the dispatched event; `$.session.compact` and `$.session.load` from such a hook handling another event are no longer refused with the `command.run` message.

## 0.44.0

### Minor Changes

- 5a4aeac: BREAKING: a stub or hook on `fs.rename` or `fs.copy` now receives the paths of a mod's `$.fs.rename(from, to)` / `$.fs.copy(from, to)` call as `{ from, to }`, as `claude plugin test` hands them (it resolves them to absolute paths; the vitest plugin passes them as given), where it received `{}` before; `fs.rename` and `fs.copy` are no longer callable on the test's own `$`, as under `claude plugin test`.

## 0.43.0

### Minor Changes

- d9c8e17: BREAKING: a hook's `next(argument)` or `next.to(argument, tier)` with an argument `claude plugin test` rejects now returns a rejected promise, as the engine does, instead of throwing synchronously, so `next(bad).catch(handler)` reaches its handler; a hook that does not catch it is still skipped and fails the test.

## 0.42.1

### Patch Changes

- 691cb75: Move the hook result and input rules and the module loader out of the engine core into their own modules, with no change in behaviour.

## 0.42.0

### Minor Changes

- 72c8052: BREAKING: a `ui.tip` stub or hook answering a tip (`text` present) whose text is blank, not a string or over 500 characters, or whose id is not 1 to 64 letters, digits, `.`, `_` or `-` (a `null` id included) is now skipped and fails the test with the engine's reason `a tip that is not { text, id, label? } (a text that is not blank, of at most 500 characters, an id of 1 to 64 letters, digits, ".", "_" or "-")`, as `claude plugin test` 2.1.346 does; it passed before, because only the id was checked.

## 0.41.0

### Minor Changes

- 37a4b17: BREAKING: a stub or hook whose answer breaks its event's result rule (for example `{}` for `tool.check`, or a `{ value }` reply for `tool.call`) now fails the test even when its `.catch` handler answers validly, with the engine's `hook failed closed: <plugin>: errorKind=HooksError errorChars=<n> (<event>; its .catch answered)` line; the call still resolves with the catch handler's answer, and the test passed silently before.

## 0.40.0

### Minor Changes

- 2155dbf: BREAKING: a mod's own call of `$.config.set`, `$.prompt.suggest`, `$.session.send`, `$.session.load`, `$.session.compact`, `$.tool.check`, `$.vcs.detect`, `$.vcs.diff`, `$.vcs.isolate`, `$.vcs.list`, `$.vcs.release` or `$.vcs.status` with an argument `claude plugin test` rejects (a missing, string, number or `null` argument, a `$.config.set` without a non-empty `key` or with a `value` that is not a boolean, a string, a number or a list of strings, an empty `$.prompt.suggest` text, a `$.session.send` without a non-empty `to` and `text`, a `$.tool.check` without a `tool` and an object `input`, a bare string for `$.vcs.detect`, `$.vcs.diff` or `$.vcs.list`, a relative path where `$.vcs.isolate`, `$.vcs.release` or `$.vcs.status` need an absolute one), or of `$.session.load` or `$.session.compact` from a `command.run` hook, now throws `<plugin>: <message>` with the engine's wording, where it resolved with the stub's answer before.

## 0.39.0

### Minor Changes

- 5759a66: BREAKING: a mod's own call of `$.ui.open`, `$.ui.close`, `$.ui.place`, `$.ui.copy`, `$.ui.view`, `$.ui.notify`, `$.ui.cancelNotify`, `$.ui.blit`, `$.theme.set`, `$.prompt.paint`, `$.turn.abort`, `$.session.messages`, `$.session.usage` or `$.session.redact` with an argument `claude plugin test` rejects (a missing or non-object argument, an id, text, key or turn id that is not a string, an empty `$.theme.set`, a `$.prompt.paint` without a list of decorations, a string, a number or `null` for `$.session.messages` or `$.session.usage`, a `$.ui.blit` object with neither `cells` nor `source`) now throws `<plugin>: <message>` with the engine's wording, where it resolved with the stub's answer before.

## 0.38.0

### Minor Changes

- 3506d0e: BREAKING: a mod's own call of `$.model.complete`, `$.model.classify`, `$.model.fork`, `$.mcp.call`, `$.mcp.connect`, `$.process.run`, `$.process.open`, `$.process.send`, `$.process.end`, `$.process.read`, `$.process.signal`, `$.process.close`, `$.agent.call`, `$.agent.register`, `$.tool.register` or `$.command.register` with an argument `claude plugin test` rejects (a missing, non-object or wrongly shaped request, a non-string server, a non-list argv, a missing token, a register spec without a name and description) now throws `<plugin>: <message>` with the engine's wording, where it resolved with the stub's answer before.

## 0.37.0

### Minor Changes

- 3311bd4: BREAKING: a mod's own call of `$.fs.read`, `$.fs.write`, `$.fs.remove`, `$.fs.rename`, `$.fs.copy`, `$.fs.list`, `$.fs.exists`, `$.fs.stat`, `$.fs.ancestors`, `$.store.get`, `$.store.set`, `$.store.delete`, `$.http.fetch`, `$.clock.sleep`, `$.clock.after` or `$.clock.every` with an argument `claude plugin test` rejects (a missing or non-string path, a non-string key, a `store.set` without a value, a non-number delay (also for `$.clock.after` and `$.clock.every`), a non-function callback) now throws `<plugin>: <message>` with the engine's wording (`$.fs.ancestors(undefined)` and `$.fs.ancestors(null)` throw the engine's bare runtime errors without the plugin prefix), where it resolved with the stub's answer before; `$.clock.every` with a non-function callback now throws instead of hanging the worker.

## 0.36.0

### Minor Changes

- 01df15a: BREAKING: the input a test hands to `$.<namespace>.<event>(input)` and the argument a hook hands to `next(...)` or `next.to(...)` are now checked for `ui.render`, `agent.offer`, `agent.report`, `prompt.submit`, `prompt.fill`, `prompt.suggest`, `prompt.edit`, `prompt.section`, `prompt.context`, `prompt.compose`, `prompt.attachment`, `tool.describe`, `command.describe`, `config.set`, `config.describe`, `skill.prompt`, `attribution.text`, `session.start`, `session.receive`, `session.send`, `session.compact`, `turn.start` and `turn.complete`, as `claude plugin test` does: a test's call with a missing or malformed argument rejects `test: next() passed an argument with <reason>`, and a hook that passes one is skipped with `<plugin>: next() passed an argument with <reason>` and fails the test, where both passed before; a `ui.mount` without `props` now draws with `props: {}`.

## 0.35.0

### Minor Changes

- be6b630: BREAKING: a mod's own `$.tool.check`, `$.tool.judge`, `$.tool.run`, `$.tool.describe`, `$.tool.offer`, `$.agent.offer`, `$.agent.report`, `$.prompt.suggest`, `$.prompt.compose`, `$.prompt.submit`, `$.session.send`, `$.session.compact`, `$.session.load`, `$.config.set`, `$.vcs.detect`, `$.vcs.diff`, `$.vcs.isolate`, `$.vcs.list`, `$.vcs.release` or `$.vcs.status` call now resolves to the stub's reply in the event's own result shape (the whole reply, a `{ deny }` handed on instead of rejecting, `$.config.set` handing on `{ value }` or `{ deny }`), as `claude plugin test` does, where it rejected with "returned neither { value } nor { deny }"; a mod's `$.agent.spawn` no longer falls back to `model: "inherit"` and a `value` key no longer overrides the model.

## 0.34.0

### Minor Changes

- 8bd4976: BREAKING: a `session.start`, `session.receive`, `session.append`, `session.send`, `session.compact`, `session.load`, `session.attach`, `session.detach`, `session.measure`, `session.stop`, `session.state`, `session.end`, `turn.start` or `turn.complete` stub or hook answering a malformed result is now skipped and fails the test with the engine's reason, as `claude plugin test` 2.1.345 does; a `session.append` hook must call `next` (only a plugin's own append may be refused with `{ deny }`), a `session.load` hook answers `{ skip }` or the `{ id }` after calling `next`, and the other events accept only the shape their result type documents.

## 0.33.0

### Minor Changes

- 38a8cde: BREAKING: a `vcs.detect`, `vcs.diff`, `vcs.isolate`, `vcs.list`, `vcs.status` or `vcs.release` stub or hook answering a malformed result is now skipped and fails the test with the engine's reason, as `claude plugin test` 2.1.345 does; `vcs.detect` accepts `null` (no working copy), `vcs.diff` and `vcs.status` accept `{ unknown }`, and the other events accept only the shape their result type documents.

## 0.32.0

### Minor Changes

- 0369628: BREAKING: a `command.describe`, `command.run`, `config.set`, `config.describe`, `telemetry.log`, `telemetry.mark`, `skill.prompt` or `attribution.text` stub or hook answering a malformed result is now skipped and fails the test with the engine's reason, as `claude plugin test` 2.1.345 does; a `command.run` answer of `null`, a `command.describe` answer without `description`, a `config.describe` answer without `label`, a `skill.prompt` or `attribution.text` answer without `text`, and a `telemetry.log` or `telemetry.mark` answer that is neither `{ value }` nor `{ deny }` are no longer passed through.

## 0.31.0

### Minor Changes

- 21d016a: BREAKING: a `prompt.fill`, `prompt.suggest`, `prompt.edit`, `prompt.change`, `prompt.autocomplete`, `prompt.section`, `prompt.context`, `prompt.compose`, `prompt.attachment`, `prompt.mention` or `prompt.submit` stub or hook answering a malformed result is now skipped and fails the test with the engine's reason, as `claude plugin test` 2.1.345 does; a `prompt.edit` answer needs a whole `cursor` next to `text`, and a `prompt.submit` answer needs `text` or `drop`.

## 0.30.0

### Minor Changes

- 39d37bf: BREAKING: an `agent.offer`, `agent.spawn` or `agent.report` stub or hook answering a malformed result (no boolean `isOffered`; neither `model` nor `deny`; neither `text` nor `consumed`) is now skipped and fails the test with the engine's reason, as `claude plugin test` 2.1.345 does; an `agent.spawn` answer with only `result` or `value` no longer resolves.

## 0.29.0

### Minor Changes

- 3a683fc: BREAKING: a `ui.render`, `ui.tip`, `ui.offer`, `ui.scroll` or `ui.focus` stub or hook answering a malformed result is now skipped and fails the test with the engine's reason, as `claude plugin test` 2.1.345 does.

## 0.28.0

### Minor Changes

- 4a39fdc: BREAKING: a `tool.check`, `tool.judge`, `tool.run`, `tool.describe` or `tool.offer` stub or hook answering a malformed result is now skipped and fails the test with the engine's reason, as `claude plugin test` 2.1.345 does.

## 0.27.3

### Patch Changes

- c1d3904: Resolve `$.command.run` from a stub answering a plain `CommandRunResult` (`{}`, `{ text }`, `{ exitCode }`) like `claude plugin test`, instead of rejecting with `returned neither { value } nor { deny }`.

## 0.27.2

### Patch Changes

- 0aba654: Resolve `$.agent.spawn` from a `{ model, result: { agentId } }` stub like `claude plugin test`, and pass `{ text, ...options }` to a `ui.notify` stub instead of an empty event. A test cannot fire `$.ui.notify` itself, as with `$.ui.toast` and `$.ui.log`.

  The conformance pin and the shipped `claude-code/testing` declaration move to Claude Code 2.1.345.

## 0.27.1

### Patch Changes

- 3fc1837: A `$.command.run` that a stub or hook refuses with `{ deny }` resolves with `{}` in the kit, as in `claude plugin test`, instead of rejecting.

## 0.27.0

### Minor Changes

- 873fd22: BREAKING: the kit follows `claude plugin test` of Claude Code 2.1.339: a hook's budget is 40 s and a `.catch` handler's grace 15 s (2.1.337 and earlier gave 10 s and 1 s), `expect` gains the official `toStartWith` and `toEndWith`, `portable` mode treats all 23 official matchers as documented instead of eight, and the package ships the official `claude-code/testing` declaration as `dist/claude-code.d.ts`, referenced by the types of the `testing` entry.
- c11e82c: BREAKING: the types of the `testing` entry now come from Claude Code's own `claude-code` and `claude-code/testing` declarations (include the `.claude-plugin/types/claude-code/index.d.ts` that Claude Code writes in your `tsconfig.json`, see the README): `test` and `mock` take the official types, `Mock`, `Mounted`, `FoundElement`, `TestOptions`, `On`, `Hook`, `Next`, `NextBudget` and `Tier` are the official ones, and the kit's own `Body`, `Clock`, `TestApi` and `TestFn` types are removed. `HookApi` is now the official `EngineInterface`, `TargetTier` no longer includes `prepend`, and `tier` rejects `core`. A `paths` entry that maps `claude-code/testing` to `dist/testing.d.mts` must be deleted.

### Patch Changes

- 51c2749: The kit's `expect` accepts a read-only array as a `toHaveProperty` path or as the items of `arrayContaining`, as the official `claude-code/testing` types do, and the typecheck now fails when `test`, `mock` or `expect` drift from the official declaration.

## 0.26.1

### Patch Changes

- 8322400: `mock.clock` registers its `clock.sleep`, `clock.after` and `clock.every` stubs through the `on` it is given, like `clock.now`, so a function that wraps the test's `on` sees all four, as under `claude plugin test`.

## 0.26.0

### Minor Changes

- 0838a92: The sandbox check runs on the built hook modules (`plugin/hooks/hooks.json` and the sibling chunks they import) when they exist, as Claude Code loads them, instead of on the unbundled source, so a source above the size limit that builds small needs no `size` switch; without a build the source is checked as before.

## 0.25.0

### Minor Changes

- 315ebfa: `claudeCodeMod` accepts a `declared` option with the `userConfig` entries of a project that declares them outside package.json (for example through the `manifest` option); a test's `options` are checked against them as against the package.json entries.

## 0.24.0

### Minor Changes

- dc2cb1b: BREAKING: `$.turn.complete`, `$.session.start` and `$.session.end` are no longer functions on a mod's `$`, as under `claude plugin test`, where a mod cannot call them (`$.turn.complete is not a function`); only a test dispatches these events.

## 0.23.1

### Patch Changes

- 59c33cc: The README states that `mock.clock` moves only `$.clock`, never a mod's own `Date.now()`, and that a mod reads `await $.clock.now()` to make its time windows testable under both runners; a test pins that `$.clock.now()` follows `mock.clock`.

## 0.23.0

### Minor Changes

- ef7d285: BREAKING: `mock.clock(on).set(ms)` throws `set(ms): a time in milliseconds at or past now (<now>); the clock does not run backwards` for a time before now (or one that is not a number), as `claude plugin test` does, instead of moving the clock backwards.

### Patch Changes

- 2a23f53: `mock.clock` accepts a function that wraps the test's `on`, as `claude plugin test` does, instead of throwing `mock: pass the test's own on`.

## 0.22.0

### Minor Changes

- 8384c15: `strictSandbox: { size: false }` reports a mod source above 65536 UTF-16 code units as a warning, so a mod with long doc comments that builds small can run its tests without switching the whole sandbox check off.

## 0.21.1

### Patch Changes

- 00ed296: `mock.env` copies its variables when it is called, as `claude plugin test` does, so later changes to the object are not seen.

## 0.21.0

### Minor Changes

- 307991c: BREAKING: a test's `options` are checked against the `userConfig` declared in `package.json` (type, `min`, `max`, `required`) and fail the test with Claude Code's `options do not fit plugin.json userConfig: <Title> must be ...` text instead of reaching the mod.

## 0.20.0

### Minor Changes

- 88f1a55: BREAKING: a test's second `on(...)` without a matcher for the same event, also after a `mock.*` helper registered it, now fails with the engine's `hooks module did not load: on("<event>") registered twice`.

## 0.19.0

### Minor Changes

- 39a6aaf: BREAKING: a mod's own `$.prompt.submit` is answered with the event's result (`{ text }` or `{ drop }`) as under `claude plugin test`, no longer with `{ value }` or `{ deny }`.

## 0.18.0

### Minor Changes

- f788eb8: BREAKING: the `globals` and `timers` checks of `checkMod` now also report a watched name reached through a name declared from `globalThis`, a rest pattern taken from it, or a `for ... of` head over an array literal holding it, so mods using these forms are now rejected.

### Patch Changes

- Updated dependencies [f788eb8]
  - @kwitsch/claude-code-plugin-core@0.18.0

## 0.17.1

### Patch Changes

- 4545f29: The kit words a hook past its budget as Claude Code does, both when it is skipped and when its `.catch` handler answers, and the README lists the escape-sequence wording as a deviation.

## 0.17.0

### Minor Changes

- dae892b: BREAKING: the kit now follows Claude Code on four engine behaviours: a test's own stubs and streaming hooks run under a budget, `next.to(e, "core")` skips the test's stubs, a `$.state` write redraws only the sites whose last render read the value, and any `$.command.run` made from a `command.run` hook is refused.

## 0.16.0

### Minor Changes

- aafe857: BREAKING: a throwing `ui.render` hook no longer rejects `$.ui.mount` (the mount resolves, the hook is reported as skipped and the test fails, as in Claude Code, and `redraw()` resolves too) and the bottom of the `ui.render` chain no longer throws `no implementation for ui.render` (it returns the engine node, and a second `unmount()` now rejects), and the mounted UI handle gains `keepsBeneath()`, `redraw()` and the client acts `key`, `pointer`, `post`, `advance`, `setBeneath`, `resize`, `setWindowFocused` and `setMotionReduced`, which behave as Claude Code does for a drawing without a Client.

## 0.15.0

### Minor Changes

- cb39c8f: The `globals` mod rule no longer reports a `typeof` guard on `process`, `Buffer`, `fetch` or `require`, and core exports `checkModSandbox`, which applies the rule set and issue formatting that the Rolldown plugin and `claude-code-check-mod` share.

### Patch Changes

- Updated dependencies [cb39c8f]
  - @kwitsch/claude-code-plugin-core@0.17.0

## 0.14.0

### Minor Changes

- 545b2b4: BREAKING: `portable` mode now also reports a chai property assertion such as `expect(x).to.be.true`, `.ok`, `.empty`, `.null` or `.exist` with the file and line of the read, so `portable: "error"` now fails a test that used one and `portable: true` logs a warning, while the default `portable: false` stays silent.

## 0.13.0

### Minor Changes

- b2b02c9: BREAKING: a `tool.call` stub or hook must now answer `{ result }` or `{ deny }` as Claude Code does, so `{ value: x }` becomes `{ result: x }` and otherwise skips the hook and fails the test, and `$.tool.call` inside a hook now resolves to the whole reply, so the unwrap of `value` and the refuse on `{ deny }` are gone. A `.catch` handler of a `tool.call` hook needs the same shape for its answer.

## 0.12.0

### Minor Changes

- db38647: BREAKING: `portable` mode now also reports, with the file and line of the `test(...)` call, an inline plugin whose `register` uses a variable of the test file, because `claude plugin test` serializes `register`; `portable: "error"` fails such a test, a `register` whose source cannot be read gets a "was not checked" warning, and the default `portable: false` stays silent.

### Patch Changes

- Updated dependencies [c0b3a02]
  - @kwitsch/claude-code-plugin-core@0.16.0

## 0.11.0

### Minor Changes

- 22f4da1: BREAKING: the `globals` and `timers` rules of `checkMod` now also report a watched global reached through a template-literal key, a comma expression, destructuring from `globalThis`, `import x = <name>.…`, a parameter default that a body `var` hides, or a `switch` discriminant that a function declared in a case hides.

### Patch Changes

- Updated dependencies [22f4da1]
  - @kwitsch/claude-code-plugin-core@0.15.0

## 0.10.0

### Minor Changes

- f4eb97a: BREAKING: the `globals` and `timers` mod rules now resolve names per scope, so a binding elsewhere in a file no longer hides a use, and they now report `globalThis.<name>`, `import x = require()` and uses in TS namespace bodies, enum member initializers and `export =` expressions, which can reject mods that passed before; `declare class C extends Buffer {}` and `import type { Buffer }` are no longer reported because they never run.

### Patch Changes

- Updated dependencies [f4eb97a]
  - @kwitsch/claude-code-plugin-core@0.14.0

## 0.9.0

### Minor Changes

- 18f6ea3: BREAKING: `checkMod` now reports a mod source whose brackets, parens or braces (strings and comments included) nest deeper than 128 levels as a `syntax` issue, so such a source now fails the build, the CLI check and the vitest plugin instead of crashing the parser or passing.

### Patch Changes

- Updated dependencies [18f6ea3]
  - @kwitsch/claude-code-plugin-core@0.13.0

## 0.8.0

### Minor Changes

- 14bff4f: BREAKING: `checkMod` now reports a mod source longer than 65536 characters as a `syntax` issue instead of crashing the process in the parser, so a built mod over that size now fails the build, the CLI check and the vitest plugin.

### Patch Changes

- Updated dependencies [14bff4f]
  - @kwitsch/claude-code-plugin-core@0.12.0

## 0.7.0

### Minor Changes

- 076b706: A mod may import `claude-code/<subpath>`: the build leaves it external and the sandbox check accepts it. Core exports `isNeverBundled`, and the rejection message now names the subpaths.

### Patch Changes

- 89b8b8d: Internal refactor: the testing kit is split into smaller modules; the `claude-code/testing` exports and behavior are unchanged.
- Updated dependencies [076b706]
  - @kwitsch/claude-code-plugin-core@0.11.0

## 0.6.2

### Patch Changes

- e64d4b8: The timers sandbox message now says timers are not documented for a mod and may stop working, instead of claiming they are not available.
- Updated dependencies [e64d4b8]
  - @kwitsch/claude-code-plugin-core@0.10.1

## 0.6.1

### Patch Changes

- Updated dependencies [d66ab20]
  - @kwitsch/claude-code-plugin-core@0.10.0

## 0.6.0

### Minor Changes

- 0e90f99: BREAKING: the `imports` sandbox rule now accepts bare imports the build bundles, so a mod that imports an npm package no longer needs `strictSandbox: { imports: false }`; `node:*` modules and Node builtins are still rejected.

### Patch Changes

- Updated dependencies [57dc8b4]
  - @kwitsch/claude-code-plugin-core@0.9.0

## 0.5.6

### Patch Changes

- Updated dependencies [aae337d]
  - @kwitsch/claude-code-plugin-core@0.8.3

## 0.5.5

### Patch Changes

- 9fd954a: Fix `portable` mode on Windows, where the kit failed to recognise its own stack frames because of backslash paths.

## 0.5.4

### Patch Changes

- 2e30721: Fix `portable` mode so `toMatchInlineSnapshot` behind `.resolves` or `.rejects` writes its snapshot into the test file.

## 0.5.3

### Patch Changes

- 310f2c0: Fix `portable` mode so `toMatchInlineSnapshot` and `toThrowErrorMatchingInlineSnapshot` write their snapshot into the test file again (not verified behind `.resolves` or `.rejects`).

## 0.5.2

### Patch Changes

- d77e6de: Document that a test-level stub for ui.press, ui.input or ui.select runs in the kit but never fires under claude plugin test (2.1.334).

## 0.5.1

### Patch Changes

- bff4915: A value that a hook forwards on a control event now reaches an Input or Select closure only when it is a string; null, undefined, a missing value, a number or an object fall back to the original value, as in Claude Code.

## 0.5.0

### Minor Changes

- 5083b8e: Add the `portable` option, which warns with file and line when a test uses an expect matcher that is not among the eight the official kit documents (`"error"` fails the test).

## 0.4.0

### Minor Changes

- 6f5ab17: BREAKING: the kit's `ui.press`, `ui.input` and `ui.select` events now carry the engine's payload (`element` replaces `key`, plus `component` and `surface`; `ui.input` carries `kind` and `value`, the typed text, and `ui.select` carries `value`) and the dispatch acts on the value a hook forwards through `next`, so a hook that reads `e.key` on a control event must read `e.element`.

## 0.3.3

### Patch Changes

- Updated dependencies [59a8995]
  - @kwitsch/claude-code-plugin-core@0.8.2

## 0.3.2

### Patch Changes

- 8baa8cf: strictSandbox now stops checking a module once the mod no longer imports it, so a test that imports that module directly no longer fails with a sandbox error in watch mode, even when the test imports it before the mod is reloaded.

## 0.3.1

### Patch Changes

- Updated dependencies [cc6fc24]
  - @kwitsch/claude-code-plugin-core@0.8.1

## 0.3.0

### Minor Changes

- f1b7de5: BREAKING: the vitest plugin now checks the mod's modules against the Claude Code sandbox and fails the test run on a violation by default (`strictSandbox`). Core's `checkMod` gains opt-in `globals` and `timers` rules, rule switches and a `rule` and a line number on its issues, and it now ignores type-only imports and exports.

### Patch Changes

- Updated dependencies [f1b7de5]
  - @kwitsch/claude-code-plugin-core@0.8.0

## 0.2.2

### Patch Changes

- 923d3f6: Inline the testing kit on Windows, where the inline pattern never matched because it kept backslashes while Vite module ids use forward slashes.

## 0.2.1

### Patch Changes

- 084f060: Internal cleanups from a stricter lint config. A `package.json` that is not a JSON object now fails with a "cannot read" error, a RegExp leaf in a mod test matcher matches only primitives, and `test()` throws at registration when its body is missing.
- Updated dependencies [084f060]
  - @kwitsch/claude-code-plugin-core@0.7.1

## 0.2.0

### Minor Changes

- 4640fc2: Removed the dependency on `es-module-lexer` and replaced it with `oxc-parser` for parsing JavaScript modules. The `init()` function from `es-module-lexer` is no longer needed, and the code has been updated to use `parseSync` from `oxc-parser` instead.

### Patch Changes

- Updated dependencies [4640fc2]
- Updated dependencies [5fcde68]
  - @kwitsch/claude-code-plugin-core@0.7.0

## 0.1.1

### Patch Changes

- 5c0caab: Update the repository links in the package metadata after the repository was renamed.
- Updated dependencies [5c0caab]
  - @kwitsch/claude-code-plugin-core@0.6.1

## 0.1.0

### Minor Changes

- ab95899: Add the Vitest plugin and claude-code/testing kit for testing Claude Code mods under Vitest.
