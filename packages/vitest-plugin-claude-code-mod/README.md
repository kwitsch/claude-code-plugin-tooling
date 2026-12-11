# @kwitsch/vitest-plugin-claude-code-mod

Vitest plugin that runs Claude Code mod tests written for `claude plugin test` under plain Vitest, without the `claude` binary.

## Installation

```sh
pnpm add -D @kwitsch/vitest-plugin-claude-code-mod vitest
```

Requires Node 26 or newer, Vitest ^5.0.0 and Vite 6.4 or newer.

## Usage

Add the plugin to the Vitest config and point it at the mod's register module:

```ts
// vitest.config.ts
import claudeCodeMod from "@kwitsch/vitest-plugin-claude-code-mod";
import { defineConfig } from "vitest/config";

export default defineConfig({
  plugins: [claudeCodeMod({ mod: "./src/hooks/register.ts" })],
});
```

Tests import the kit from `claude-code/testing`, exactly as under `claude plugin test`:

```ts
import { expect, mock, test } from "claude-code/testing";

test("a command reads an environment variable", async ($, on) => {
  mock.env(on, { GREETING: "hello" });
  expect(await $.command.run({ command: "env", args: "GREETING" })).toEqual({
    text: "hello",
  });
});
```

The plugin name is the `name` in `package.json` (without the npm scope). The `options` every `register(on, options)` gets start from the `default` of each entry under the top-level `userConfig` key of `package.json`:

```json
{
  "name": "my-mod",
  "userConfig": { "greeting": { "type": "string", "default": "hello" } }
}
```

Projects that declare `userConfig` through the `manifest` option of the Rolldown plugin or the tsdown preset pass the entries through `claudeCodeMod({ declared })` (the same shape as the `userConfig` entries of `package.json`) and, if they want to override a default, the values through `claudeCodeMod({ userConfig })`. `declared` is merged over the `package.json` entries per key, and its `default` values start the `options`. A test's own `options` are merged over them.

The options a mod would get are checked against the `userConfig` entries that `package.json` and the `declared` option declare (`type`, `min`, `max`, `required`), and a mismatch fails the test with Claude Code's text, for example `options do not fit plugin.json userConfig: Limit must be a number`.

For type checking, the kit's `claude-code/testing` entry is typed by Claude Code's own declaration: `test`, `mock`, `TestBody`, `Engine` and every other type of the official module come from it. The package ships that declaration as `dist/claude-code.d.ts`. A test file that imports `claude-code/testing` needs it in the TypeScript program, so include it in your `tsconfig.json`. Include only one declaration: the copy that Claude Code writes beside a mod (`.claude-plugin/types/claude-code/index.d.ts`) can replace it, but two copies of different Claude Code versions redeclare the same modules with different shapes:

```json
{
  "compilerOptions": { "skipLibCheck": true },
  "include": [
    "src",
    "node_modules/@kwitsch/vitest-plugin-claude-code-mod/dist/claude-code.d.ts"
  ]
}
```

`skipLibCheck` is needed because the declaration redeclares globals of the DOM library. If you mapped `claude-code/testing` to `dist/testing.d.mts` in `paths` before, delete that entry: the file now imports the official module itself.

## Options

| Option          | Default                | Meaning                                                                                                                                                                                                                                                                                                      |
| --------------- | ---------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `mod`           | required               | The mod's register module, relative to the Vite root or absolute. An array loads several modules in order, as one plugin.                                                                                                                                                                                    |
| `declared`      | `package.json` entries | The `userConfig` entries of a project that declares them elsewhere, such as the `manifest` option; merged over the `package.json` entries per key, checked against a test's `options`, and their `default` values start the `options`. Must be JSON-serializable.                                            |
| `userConfig`    | `userConfig` defaults  | The `options` handed to `register`, merged shallowly over the `package.json` defaults. Must be JSON-serializable.                                                                                                                                                                                            |
| `alias`         | `true`                 | Map the `claude-code/testing` import to this package's kit.                                                                                                                                                                                                                                                  |
| `strictSandbox` | `true`                 | Check the mod's modules against the Claude Code mod sandbox and fail the test that loads a violating module. `false`, or `false` for a single rule (`{ timers: false }`; the rules are `imports`, `computedImport`, `globals`, `timers` and `size`), only warns. See [Sandbox check](#sandbox-check).        |
| `portable`      | `false`                | Warns, with file and line, when a test calls an `expect` matcher that is not among the ones the official kit documents, and when an inline plugin's `register` uses a variable of the test file; `"error"` fails the test instead. The default `false` reports nothing. See [Portable mode](#portable-mode). |

Invalid options and an unreadable `package.json`, a missing `name` or a missing mod file stop Vitest with a `claudeCodeMod:` error before any test runs.

## Sandbox check

Before Vitest runs a module of the mod, the plugin checks its source against what Claude Code's mod sandbox provides. Checked are the `mod` modules and every module they reach by relative imports, including a module a test file imported first. Test files and the kit are not checked. The code of bundled npm dependencies is not checked in tests either: the build-time check catches their imports and globals, but not timers.

| Rule             | Rejects                                                                                                                                                                                                                                                                                                                                                              |
| ---------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `imports`        | Any import the built mod would still contain: `node:*` modules, Node builtins such as `fs`, and other specifiers the build does not bundle. Relative paths, `claude-code`, its subpaths such as `claude-code/testing` and npm packages the build bundles are allowed. Only bare package names follow the build; `#` subpath imports and absolute paths stay rejected |
| `computedImport` | `import()` with a computed specifier                                                                                                                                                                                                                                                                                                                                 |
| `globals`        | The globals `process`, `Buffer`, `fetch` and `require`                                                                                                                                                                                                                                                                                                               |
| `timers`         | `setTimeout` and `setInterval`; use `$.clock` instead                                                                                                                                                                                                                                                                                                                |

A module that starts with a shebang or cannot be parsed fails too. Type-only imports and exports are ignored, and `.ts` modules are checked as TypeScript source.

`strictSandbox: true` (the default) fails the test that loads a violating module, with every violation of that module as `<file>:<line>: <message>`:

```text
claudeCodeMod: the mod breaks the Claude Code sandbox:
/home/me/my-mod/src/hooks/timer.ts:2: timer "setTimeout" is not documented for a mod and may stop working; use $.clock instead
```

`strictSandbox: false` reports every violation as a warning with the same file and line and lets the test run. An object switches single rules to warnings and keeps the others strict:

```ts
// vitest.config.ts
import claudeCodeMod from "@kwitsch/vitest-plugin-claude-code-mod";
import { defineConfig } from "vitest/config";

export default defineConfig({
  plugins: [
    claudeCodeMod({
      mod: "./src/hooks/register.ts",
      strictSandbox: { timers: false },
    }),
  ],
});
```

`strictSandbox` is stricter than the build: the build and `claude-code-check-mod` enforce only the `globals` rule, while the `timers` rule also fails here. Timers run in a mod on Claude Code 2.1.339, but they are not documented and may stop working, so the message points to `$.clock`.

No setting switches a rule off without a warning.

When a build of the mod exists, the plugin checks what Claude Code loads instead of the source: the modules listed in `plugin/hooks/hooks.json` under the project root, and the sibling `.js` files they import by relative path (the part chunks of a mod built with `modSplit`). It warns once, naming the files it checked, and checks no source file then. Without a build, or when a listed module is missing, the source is checked per module. A stale build is checked as it is, so rebuild before a run that should see your latest change.

The `size` rule is the limit of 65536 UTF-16 code units per checked file: with a build, the built file, so a mod with long doc comments that builds to a small bundle passes; without one, the unbundled source, where such a mod can exceed it. A file above the limit is not parsed, so no other rule checks it. `strictSandbox: { size: false }` reports it as a warning and lets the tests run; the other rules keep their setting.

The `imports` rule follows the build. The tsdown preset inlines every import of a mod except `claude-code`, so bare npm imports pass. `node:*` modules and bare Node builtins such as `fs` fail, because the built mod would still import them. `strictSandbox: { imports: false }` reports only these remaining cases as warnings.

A bare `typeof` guard on `process`, `Buffer`, `fetch` or `require` (`typeof process !== "undefined"`) is not reported; the timers rule has no such exemption, so `typeof setTimeout` and `typeof setInterval` are reported. Under Vitest the guard sees the real Node globals (`typeof process` is `"object"`, `typeof Buffer`, `fetch` and `require` are `"function"`), so a guarded branch can differ from the one `claude plugin test` takes, where all four are `undefined`.

Limits: a name is exempt only where a binding of it is in an enclosing scope of the module; `globalThis` is followed through destructuring (also in a `for ... of` head over an array literal holding it) and through a name declared once from it, but not, for example, through an alias of an alias, a loop variable or a reassignment, and `global`, `self` or `window` are not detected. In warning mode the warnings of the mod entry repeat for each test, because each test loads a fresh instance of it; Vite caches the transforms of its child modules, so their warnings appear once per run.

## Portable mode

Tests that must pass under Vitest and under `claude plugin test` should use only the matchers the official kit documents. `portable` finds the others, with file and line:

```ts
// vitest.config.ts
import claudeCodeMod from "@kwitsch/vitest-plugin-claude-code-mod";
import { defineConfig } from "vitest/config";

export default defineConfig({
  plugins: [claudeCodeMod({ mod: "./src/hooks/register.ts", portable: true })],
});
```

A test that calls `expect(list).toBeOneOf([[1]])` then logs a warning and still runs the matcher:

```text
/home/me/my-mod/src/hooks/register.test.ts:12: portable: toBeOneOf() is not among the matchers the official kit documents (toBe, toEqual, toStrictEqual, toMatchObject, toContain, toContainEqual, toHaveLength, toHaveProperty, toBeUndefined, toBeDefined, toBeNull, toBeTruthy, toBeFalsy, toBeNaN, toBeGreaterThan, toBeGreaterThanOrEqual, toBeLessThan, toBeLessThanOrEqual, toMatch, toStartWith, toEndWith, toBeInstanceOf, toThrow)
```

`portable: "error"` throws the same message instead, so the test fails and CI can gate on it. A call site in a loop warns once per matcher.

`portable` also checks the inline plugins of a test's `plugins` option. `claude plugin test` serializes each `register`, so a variable of the test file is not defined there; a `register` that uses one is reported with the line of its `test(...)` call:

```text
/home/me/my-mod/src/hooks/register.test.ts:8: portable: inline plugin "above" register() uses abandonNext from outside its own source, which claude plugin test does not provide because it serializes register
```

The default (`portable: false`) checks nothing, so a project must turn `portable` on to find these.

Rules:

- Only calls through the `expect` of `claude-code/testing` are checked. `expect.soft`, `expect.poll` and tests that import `expect` from `"vitest"` are not checked.
- `.not`, `.resolves`, `.rejects`, `expect.any` and `expect.objectContaining` are accepted, as `claude plugin test` accepts them; `.not.toBeOneOf` is still reported.
- The chai property assertions `.to.be.true`, `.ok`, `.empty`, `.null` and `.exist` are reported like a matcher outside the official list, when the property is read, so under `"error"` the read throws. The assertion runs before it is reported, so a failing one throws chai's own error first and the portable error appears only once it passes. The message names the property without `()`, for example `portable: true is not among the matchers the official kit documents (toBe, toEqual, toStrictEqual, toMatchObject, toContain, toContainEqual, toHaveLength, toHaveProperty, toBeUndefined, toBeDefined, toBeNull, toBeTruthy, toBeFalsy, toBeNaN, toBeGreaterThan, toBeGreaterThanOrEqual, toBeLessThan, toBeLessThanOrEqual, toMatch, toStartWith, toEndWith, toBeInstanceOf, toThrow)`. Chain words (`to`, `be`, `have`, `not`, `deep`) are not reported, and a bare read of a chainable method (`.length`) is reported only when it is called.
- `vi.*` is not flagged directly. Its assertions, such as `toHaveBeenCalled`, are, and a test file that imports `vitest` fails to load under `claude plugin test`.
- `toMatchInlineSnapshot` and `toThrowErrorMatchingInlineSnapshot` write their snapshot into the test file as without `portable` (`toMatchInlineSnapshot` is also verified behind `.resolves` and `.rejects`); like every matcher outside the official list they are reported, because the official kit does not document them. These two are reported when the property is accessed, not when the matcher is called, so merely reading `expect(x).toMatchInlineSnapshot` warns (or throws under `"error"`).
- The official list is the 23 matchers of `claude-code/testing`: `toBe`, `toEqual`, `toStrictEqual`, `toMatchObject`, `toContain`, `toContainEqual`, `toHaveLength`, `toHaveProperty`, `toBeUndefined`, `toBeDefined`, `toBeNull`, `toBeTruthy`, `toBeFalsy`, `toBeNaN`, `toBeGreaterThan`, `toBeGreaterThanOrEqual`, `toBeLessThan`, `toBeLessThanOrEqual`, `toMatch`, `toStartWith`, `toEndWith`, `toBeInstanceOf`, `toThrow`. The kit adds `toStartWith` and `toEndWith`, which Vitest lacks, with the official wording and `.not`, `.resolves` and `.rejects` support. A Vitest matcher outside the list, such as `toBeOneOf`, runs here but is not documented for `claude plugin test`.
- Only the `register` functions of the `plugins` option are checked. The reported line is the `test(...)` call, not the `register` itself. Under `"error"` the message fails only that test, before its body runs; `true` warns once per message.
- A name that `register` only writes (`seen = e`, `count++`) is reported like one it reads.
- `typeof x` on a name that Node does not define (`typeof window !== "undefined"`) is reported although the serialized `register` would run; `this` used inside `register` to reach sibling properties of the plugin is not reported although it breaks once only `register` is serialized.
- An imported binding used inside `register` is reported as "an imported binding", because Vitest's transform renames it.
- Globals inside `register` are not checked: names on the test process's `globalThis` are ignored, and `process`, `setTimeout` and the like exist there but not in the engine sandbox.
- A test-file variable named like a global (`fetch`, `crypto`, `name`, `status`, `constructor`, `toString`) is not reported, because names on the test process's `globalThis` are ignored.
- A wrapped `register` (`vi.fn(impl)`, a `once(fn)` helper) is checked as its wrapper, not as the function inside it. `import.meta` and `import()` inside `register` are reported as names generated by Vitest's transform.
- Runner globals (`vi`, `expect`, `describe`, `test`, `it`) used inside `register` are reported as an imported binding when the test file imports them. They are not detected when Vitest's `globals: true` puts them on `globalThis`.
- A `register` whose source cannot be read (a bound or native function, a source the parser rejects, a source over the parser's size or nesting limit) is not checked and gets a "was not checked" warning in both modes; it never fails the test.
- Under `coverage.provider: "istanbul"`, a `register` in an instrumented file carries istanbul's counter calls, which are reported as names from outside its source. Test files are excluded from coverage by default. For such coverage runs, use the v8 provider or leave `portable` off.

## Kit

`claude-code/testing` exports `test`, `mock`, `expect`, `describe` and `tier`:

- `test(name, [{ options, plugins, timeoutMs }], async ($, on) => ...)`: each test loads fresh instances of the mod's modules at its first call on `$` and calls `register(on, options)`. `timeoutMs` defaults to 5000. An inline plugin's `register` must not use variables of the test file, because `claude plugin test` serializes it; see [Portable mode](#portable-mode).
- `$.<namespace>.<event>(input)` fires an event as Claude Code through every plugin's hooks, then the test's stubs (except under `claude plugin test`, which skips a test-level stub for the UI controls; see [Deviations from the official kit](#deviations-from-the-official-kit)). `on(event, [matcher], stub)` registers a stub; register every stub before the first call on `$`. A `tool.call` stub or hook answers `{ result }` or `{ deny }`, as in Claude Code: a reply with neither is a skipped hook, `$.tool.call` rejects with `no implementation for tool.call` when nothing is below it, and the test fails with `test's tool.call hook was skipped: test: returned neither { result } nor { deny }` even if the test caught the rejection. A `.catch` handler's answer needs the same shape: a valid one resolves the call, any other skips the hook and reports the original error. The results of the other events in [Checked results](#checked-results) are held to their shape the same way: a malformed answer skips the hook and fails the test with `<plugin>'s <event> hook was skipped: <plugin>: returned <reason>`. The inputs of the events in [Checked inputs](#checked-inputs) are checked the same way, and a mod's own `$.fs`, `$.store`, `$.http` and `$.clock` calls are checked too, see [Checked mod-side arguments](#checked-mod-side-arguments). Inside a mod hook, `$.tool.call`, `$.tool.check`, `$.tool.judge`, `$.tool.run`, `$.tool.describe`, `$.tool.offer`, `$.agent.offer`, `$.agent.report`, `$.prompt.suggest`, `$.prompt.compose`, `$.prompt.submit`, `$.session.send`, `$.session.compact`, `$.session.load`, `$.config.set`, `$.vcs.detect`, `$.vcs.diff`, `$.vcs.isolate`, `$.vcs.list`, `$.vcs.release` and `$.vcs.status` resolve to the stub's whole reply in the event's own result shape, as in `claude plugin test` (no `value` unwrap; a `{ deny }` reply is handed on, not refused; `$.config.set` hands on `{ value }` or `{ deny }` as is). The other events keep the `{ value }` unwrap and reject on `{ deny }`. A `$.command.run` that a stub or hook refuses with `{ deny }` resolves with `{}` (as in `claude plugin test`) instead of rejecting. A `command.run` stub answers the plain result (`{}`, `{ text }`, `{ exitCode }`) and `$.command.run` resolves with it; a `{ value }` reply still works. An `agent.spawn` stub answers `{ model, result: { agentId } }` as in `claude plugin test`, and `$.agent.spawn` in a mod resolves to `{ model, agentId }`; an answer with neither a `model` key nor a defined `deny` (a lone `{ result }` or `{ value }`) is skipped like any malformed result, see [Checked results](#checked-results). A test cannot fire `$.ui.notify` itself (as with `$.ui.toast` and `$.ui.log`); a mod hook or stub for `ui.notify` still runs.
- `mock.clock(on, { now })`, `mock.store(on, entries)`, `mock.env(on, variables)` and `mock.session(on)` answer parts of the mods API through stubs on the test's own `on`. `mock.env` answers `$.env.get` only. `mock.clock` and `clock.advance(ms)` move only the clock a mod reads through `$.clock` (`$.clock.now()`, `$.clock.sleep`, `$.clock.after`, `$.clock.every`); a mod's own `Date.now()` stays the real wall clock under this plugin and under `claude plugin test`, and a portable test has no way to move it (`vi.setSystemTime` is not available in it). To test a time window (a toast every 15 s, a retry after 30 s) portably, have the mod read the time with `await $.clock.now()`.
- `tier(name)` sets the tier (`prepend`, `user`, `append`, `builtin`) of the mod under test; call it once, at the top of the test file.
- A hook gets `next.origin`, `next.to(e, tier)`, `next.signal`, `next.budget` (`{ ms, remainingMs }`) and, in a `.catch` handler, `next.error` (`kind` `throw` or `timeout`) and `next.called`. `$.state.get(ref)` and `$.state.set(ref, value, { ifVersion })` keep one state per plugin per test. A `.catch` handler's result replaces the failing hook's result, even when the hook had already called `next`; the answer beneath is discarded. A `$.state.set` redraws only the mounted sites whose `ui.render` hook read the value.
- Budgets: 40 s per hook, 50 ms for a `prompt.edit` hook, 15 s for a `.catch` handler (the values `claude plugin test` reports from Claude Code 2.1.339 on; 2.1.337 and earlier gave 10 s and 1 s), counting only the hook's own execution time. A hook past its budget is skipped like a throwing hook, and the budget report reads as in Claude Code: `<plugin>'s <event> hook was skipped: <plugin>: exceeded <n>ms budget`, or, when its `.catch` handler answers, `hook failed closed: <plugin>: errorKind=HooksError errorChars=<n> (<event>; its .catch answered)` followed by `<plugin>'s <event> hook: <plugin>: exceeded <n>ms budget` (`test` is the plugin for the test's own stub; `next.error.message` is undefined for a timeout). A `$.store.set` whose value takes more than 4194304 characters as JSON is refused before any hook sees it. A drawn escape sequence fails the render. A failing `ui.render` hook is skipped, as in Claude Code: the rest of that plugin's `ui.render` hooks for the event do not run, the chain continues with the hooks of other plugins beneath it (such as a test-side stub) and else the drawing becomes the engine node (so `keepsBeneath()` is true); the earlier drawing is not kept, `$.ui.mount` and `redraw()` resolve, and the engine reports `<plugin>'s ui.render hook was skipped: <plugin>: Error: <message>`, which fails the test.
- The top-level `$.ui.press` and the mounted handle's `press`, `input` and `select` dispatch `ui.press`, `ui.input` and `ui.select` with the engine's payload (`plugin`, `element`, `component`, `requestId`, `surface`; plus `kind` and `value`, the typed text, for `ui.input`; plus `value` for `ui.select`) and act on the event the hooks forward through `next`, so a hook may rewrite the `value`; a rewritten `element` or `kind` is ignored, as in Claude Code. A forwarded `value` that is not a string (null, undefined, absent, a number or an object) is ignored and the control acts on the dispatched value, as in Claude Code.
- The mounted handle's `keepsBeneath()` resolves to true when the drawing holds the engine node that `await next(e)` returned at the bottom of the `ui.render` chain (also when no `ui.render` hook handles the mount) and to false otherwise, for example when a hook drew its own tree or called `next(e)` and discarded the result. It rejects `keepsBeneath: this test has its own ui.render hook at this site, so look for what it drew with find` when the test registered its own `ui.render` hook for the site, and `this drawing was unmounted` after `unmount()`; a second `unmount()` rejects `this drawing was unmounted` too.
- The mounted handle's `redraw(props)` draws that one site again and resolves `undefined`; given props replace the mounted props (they are not merged) and persist into a later `redraw()`; a value that is not a record rejects `a mounted drawing: props: expected record` and leaves the drawing unchanged.
- The client acts (`key`, `pointer`, `post`, `advance`, `setBeneath`, `resize`, `setWindowFocused`, `setMotionReduced`) reject an invalid argument with `a mounted drawing: <field>: expected ...` before they check that the drawing is still mounted; after `unmount()` a call with valid arguments rejects `this drawing was unmounted`.

### Checked results

A stub or hook answer of these events must have the shape below, as `claude plugin test` 2.1.345 checks it. A malformed answer skips the hook and fails the test with `<plugin>'s <event> hook was skipped: <plugin>: returned <reason>` (`test` is the plugin for the test's own stub). A `.catch` handler's answer must pass the same check to replace the failure.

| Event                              | Valid answer                                                                                                                                              | Reason after `<plugin>: returned `                                                                                                                                                                                                         |
| ---------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `tool.call`, `tool.run`            | an object holding `result` or `deny`                                                                                                                      | `neither { result } nor { deny }`                                                                                                                                                                                                          |
| `tool.check`, `tool.judge`         | an object with `decision` one of `allow`, `ask`, `deny`                                                                                                   | `no { decision } (one of allow, ask, deny)`; not an object: `a result the site cannot read`                                                                                                                                                |
| `tool.describe`                    | an object with a string `description`                                                                                                                     | `no { description } (a string)`                                                                                                                                                                                                            |
| `tool.offer`                       | an object with a boolean `isOffered`                                                                                                                      | `no { isOffered } (a boolean)`; not an object: `something that is not a result object`                                                                                                                                                     |
| `agent.offer`                      | an object with a boolean `isOffered`                                                                                                                      | `no { isOffered } (a boolean)`; not an object: `something that is not a result object`                                                                                                                                                     |
| `agent.spawn`                      | an object with a `model` key or a defined `deny`                                                                                                          | `neither { model } nor { deny }`; not an object: `something that is not a result object`                                                                                                                                                   |
| `agent.report`                     | an object with a `text` key or a defined `consumed`                                                                                                       | `neither { text } nor { consumed }`; not an object: `something that is not a result object`                                                                                                                                                |
| `ui.render`                        | a tree element: an object with a string `type`, such as the kit's `Box` and `Text` or `next(e)`                                                           | `something that is not a tree element`                                                                                                                                                                                                     |
| `ui.tip`                           | an object whose `id` is a string or `null` (`{ id: null }` for no tip)                                                                                    | `a result the site cannot read`; not an object: `something that is not a result object`                                                                                                                                                    |
| `ui.offer`                         | an object with a boolean `isShown`                                                                                                                        | `no { isShown } (a boolean)`; not an object: `something that is not a result object`                                                                                                                                                       |
| `ui.scroll`, `ui.focus`            | any object (`{}` and `{ deny }` pass)                                                                                                                     | `something that is not a result object` (for `null` and a string)                                                                                                                                                                          |
| `prompt.fill`                      | an object with a boolean `isFilled`                                                                                                                       | `no { isFilled } (true or false)`; not an object: `something that is not a result object`                                                                                                                                                  |
| `prompt.suggest`                   | an object with a boolean `isShown`                                                                                                                        | `no { isShown } (true or false)`; not an object: `something that is not a result object`                                                                                                                                                   |
| `prompt.edit`                      | an object with a string `text` and a whole `cursor` (an integer, 0 or more)                                                                               | `no { text, cursor } (a string and a whole offset)`; not an object: `something that is not a result object`                                                                                                                                |
| `prompt.change`                    | an object with a string `text`                                                                                                                            | `no { text }`; not an object: `something that is not a result object`                                                                                                                                                                      |
| `prompt.autocomplete`              | an object with a list `suggestions`                                                                                                                       | `no { suggestions } (a list)`; `null`: `a result the site cannot read`                                                                                                                                                                     |
| `prompt.section`                   | an object whose `text` is a string, or `null` to leave the section out                                                                                    | `no { text } (a string, or null to leave the section out)`; not an object: `something that is not a result object`                                                                                                                         |
| `prompt.context`                   | an object with a list `blocks` of `{ name, text }`                                                                                                        | `no { blocks } (a list of { name, text })`, also for `null` and a string                                                                                                                                                                   |
| `prompt.compose`                   | an object with a list `sections` of `{ id, text, scope }`                                                                                                 | `no { sections } (a list of { id, text, scope })`; `null`: `a result the site cannot read`                                                                                                                                                 |
| `prompt.attachment`                | an object whose `text` is a string, or `null` to leave the attachment out                                                                                 | `no { text } (a string, or null to leave the attachment out)`; not an object: `something that is not a result object`                                                                                                                      |
| `prompt.mention`                   | an object with a `type` key or a defined `deny`                                                                                                           | `neither { type } nor { deny }`; not an object: `something that is not a result object`                                                                                                                                                    |
| `prompt.submit`                    | an object with a `text` key or a `drop` key                                                                                                               | `neither { text } nor { drop }`; `null`: `a result the site cannot read`; a string: `something that is not a result object`                                                                                                                |
| `command.describe`                 | an object with a string `description`                                                                                                                     | `no { description } (a string)`, also for `null` and a string                                                                                                                                                                              |
| `command.run`                      | anything but `null` (`{}`, `{ text }` and `{ deny }` pass)                                                                                                | `a result the site cannot read` (for `null`)                                                                                                                                                                                               |
| `config.set`                       | an object with a `value` that is a boolean, a string, a number or a list of strings, or a defined `deny`                                                  | `a value that is not a boolean, a string, a number or a list of strings`; not an object: `something that is not a result object`                                                                                                           |
| `config.describe`                  | an object with a non-empty string `label`                                                                                                                 | `no { label } (a non-empty string)`, also for `null` and a string                                                                                                                                                                          |
| `telemetry.log`, `telemetry.mark`  | an object with a `value` key (`{ value: undefined }` passes) or a defined `deny`                                                                          | `neither { value } nor { deny }`; not an object: `something that is not a result object`                                                                                                                                                   |
| `skill.prompt`, `attribution.text` | an object with a string `text`                                                                                                                            | `no { text } (a string)`; not an object: `something that is not a result object`                                                                                                                                                           |
| `vcs.detect`                       | `null` (no working copy), or an object whose `vcs` is a short lowercase slug                                                                              | `no { vcs } (a short lowercase slug)`; not an object: `something that is not a result object`                                                                                                                                              |
| `vcs.diff`                         | an object with a string `base` and a list `files` of `{ path }` objects, each `path` once (as `VcsDiffFile`), or an `unknown` reason (a string or `null`) | `no { base, files } (a label, and each file once, as VcsDiffFile)`; not an object: `something that is not a result object`                                                                                                                 |
| `vcs.isolate`                      | an object with string `path` and `vcs`, or a defined `deny`                                                                                               | `neither { path, vcs } nor { deny }`; not an object: `something that is not a result object`                                                                                                                                               |
| `vcs.list`                         | a list of objects with string `path` and `vcs`                                                                                                            | `something that is not a list of { path, vcs }`, also for `null`, `{}` and a string                                                                                                                                                        |
| `vcs.status`                       | an object whose `changes` is a list of `{ path, state }` (`state` one of `modified`, `added`, `deleted`, `untracked`, `conflict`), or a string `unknown`  | `changes that are not a list of { path, state } (modified, added, deleted, untracked, conflict)`; not an object: `something that is not a result object`                                                                                   |
| `vcs.release`                      | an object with `isReleased: true` or a defined `kept`                                                                                                     | `neither { isReleased: true } nor { kept }`; not an object: `something that is not a result object`                                                                                                                                        |
| `session.start`                    | an object with a string `cwd`                                                                                                                             | `no { cwd }`; not an object: `something that is not a result object`                                                                                                                                                                       |
| `session.receive`                  | an object with a `text` key or a defined `consumed`                                                                                                       | `neither { text } nor { consumed }`; not an object: `something that is not a result object`                                                                                                                                                |
| `session.append`                   | a hook that calls `next` (its answer is relayed); `{ deny }` without `next` only for a plugin's own append                                                | `an answer without next (the row is kept; next(e) keeps it)`; `{ deny }` on a row the engine appends: `a deny of a row the engine appends (only a plugin's own append is refused)`; not an object: `something that is not a result object` |
| `session.send`                     | an object with a boolean `isDelivered`                                                                                                                    | `no { isDelivered } (true or false)`; not an object: `something that is not a result object`                                                                                                                                               |
| `session.compact`                  | an object with a `messages` key or a defined `skip`                                                                                                       | `neither { messages } nor { skip }`; not an object: `something that is not a result object`                                                                                                                                                |
| `session.load`                     | an object with a defined `skip`, or a string `id` after the hook called `next`                                                                            | `neither { skip } nor the { id } next() answered`; not an object: `something that is not a result object`                                                                                                                                  |
| `session.attach`, `session.detach` | an object with a string `clientId`                                                                                                                        | `no { clientId }`; not an object: `something that is not a result object`                                                                                                                                                                  |
| `session.measure`                  | an object with a list `changed`                                                                                                                           | `no { changed }`; not an object: `something that is not a result object`                                                                                                                                                                   |
| `session.stop`                     | an object with a boolean `isTurnRunning`                                                                                                                  | `no { isTurnRunning }`; not an object: `something that is not a result object`                                                                                                                                                             |
| `session.state`                    | an object with a string `status`                                                                                                                          | `no { status }`; not an object: `something that is not a result object`                                                                                                                                                                    |
| `session.end`                      | an object with a string `sessionId`                                                                                                                       | `no { sessionId }`; not an object: `something that is not a result object`                                                                                                                                                                 |
| `turn.start`                       | an object with a string `turnId`                                                                                                                          | `no { turnId }`; not an object: `something that is not a result object`                                                                                                                                                                    |
| `turn.complete`                    | an object with a string `text`                                                                                                                            | `no { text }`; not an object: `something that is not a result object`                                                                                                                                                                      |

### Checked inputs

The input of these events must have the shape below, as `claude plugin test` 2.1.345 checks it. A test's own `$.<namespace>.<event>(input)` with a bad input rejects `test: next() passed an argument with <reason>` before any hook runs; a hook that calls `next(e)` or `next.to(e, tier)` with a bad argument is skipped and fails the test with `<plugin>'s <event> hook was skipped: <plugin>: next() passed an argument with <reason>` (`test` is the plugin for the test's own stub). A key counts as given when its value is not `undefined`; an input that is not an object (`null`, a string) gets the same reason as a missing key. A `ui.mount` without `props` is drawn with `props: {}`.

| Event                           | Valid input                               | Reason after `next() passed an argument with ` |
| ------------------------------- | ----------------------------------------- | ---------------------------------------------- |
| `ui.render`                     | an object `props`                         | `no { props } (an object)`                     |
| `agent.offer`                   | an `agent`                                | `no { agent }`                                 |
| `agent.report`                  | a string `text`                           | `no { text } (a string)`                       |
| `prompt.submit`                 | a `text`                                  | `no { text }`                                  |
| `prompt.fill`, `prompt.suggest` | a string `text`                           | `no { text } (a string)`                       |
| `prompt.edit`                   | string `text` and string `inputText`      | `no { text, inputText } (strings)`             |
| `prompt.section`                | a `name`                                  | `no { name }`                                  |
| `prompt.context`                | a list `blocks` of `{ name, text }`       | `no { blocks } (a list of { name, text })`     |
| `prompt.compose`                | a non-empty string `promptModel`          | `no { promptModel } (a model id)`              |
| `prompt.attachment`             | a string `text`                           | `no { text } (a string)`                       |
| `tool.describe`                 | a `tool`                                  | `no { tool }`                                  |
| `command.describe`              | a string `description`                    | `no { description } (a string)`                |
| `config.set`                    | a `value` (`false`, `0` and `null` count) | `no { value }`                                 |
| `config.describe`               | a non-empty string `label`                | `no { label } (a non-empty string)`            |
| `skill.prompt`                  | a `skill`                                 | `no { skill }`                                 |
| `attribution.text`              | a `kind`                                  | `no { kind }`                                  |
| `session.start`                 | a `cwd`                                   | `no { cwd }`                                   |
| `session.receive`               | a string `text`                           | `no { text } (a string)`                       |
| `session.send`                  | a non-empty string `to`                   | `no { to } (a non-empty string)`               |
| `session.compact`               | a list `messages`                         | `messages that are not a list`                 |
| `turn.start`                    | a `turnId`                                | `no { turnId }`                                |
| `turn.complete`                 | an `answer`                               | `no { answer }`                                |

### Checked mod-side arguments

A mod's own `$.<namespace>.<event>(...)` call with an argument that `claude plugin test` 2.1.345 rejects throws `<plugin>: <message>` (`<plugin>` is the calling plugin) before any hook or stub runs. The call rejects, except `$.clock.after` and `$.clock.every`, which throw synchronously because they return a `{ cancel }` handle; a non-function callback of `$.clock.every` throws instead of hanging. The engine rejects every argument that is not of the expected type (a path, key, URL or text that is not a string, a delay that is not a number, a callback that is not a function), not only the classes the table lists; the table lists the probed ones.

| Event          | Valid call                                       | Rejected with                                                                                                                                                                                                                                                                                                                 |
| -------------- | ------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `fs.read`      | a string path                                    | `<plugin>: fs.read: takes a path (host check)` for `undefined`, `{}`, a number and `null`                                                                                                                                                                                                                                     |
| `fs.write`     | a string path and a string text                  | `<plugin>: fs.write: takes a path (host check)` for a path that is `undefined`, `{}`, a number or `null`; `<plugin>: fs.write: takes the text to write (host check)` for a string path without a string text                                                                                                                  |
| `fs.remove`    | a string path (a second argument is not checked) | `<plugin>: fs.remove: takes a path (host check)` for `undefined`, `{}`, a number and `null`                                                                                                                                                                                                                                   |
| `fs.rename`    | two string paths                                 | `<plugin>: fs.rename: takes a path (host check)` when either path is not a string                                                                                                                                                                                                                                             |
| `fs.copy`      | two string paths                                 | `<plugin>: fs.copy: takes a path (host check)` when either path is not a string                                                                                                                                                                                                                                               |
| `fs.list`      | a string path, or no argument                    | `<plugin>: fs.list: takes a path (host check)` for `{}`, a number and `null`                                                                                                                                                                                                                                                  |
| `fs.exists`    | a string path                                    | `<plugin>: fs.exists: takes a path (host check)` for `undefined`, `{}`, a number and `null`                                                                                                                                                                                                                                   |
| `fs.stat`      | a string path                                    | `<plugin>: fs.stat: takes a path (host check)` for `undefined`, `{}`, a number and `null`                                                                                                                                                                                                                                     |
| `fs.ancestors` | an object with a list `names`                    | `<plugin>: fs.ancestors: takes names, a list of relative .md file names (host check)` for `{}`, a number and a string; the engine's own runtime errors, copied without a prefix: `undefined is not an object (evaluating 'undefined.names')` for `undefined` and `null is not an object (evaluating 'null.names')` for `null` |
| `store.get`    | a string key                                     | `<plugin>: $.store.get takes a non-empty string key` for `undefined`, `{}`, a number and `null`                                                                                                                                                                                                                               |
| `store.set`    | a key and a value that is not `undefined`        | `<plugin>: $.store.set: value is not JSON data (undefined)` when the value is missing                                                                                                                                                                                                                                         |
| `store.delete` | a string key                                     | `<plugin>: $.store.delete takes a non-empty string key` for `undefined`, `{}`, a number and `null`                                                                                                                                                                                                                            |
| `http.fetch`   | a string URL                                     | `<plugin>: $.http.fetch takes a URL` for `undefined`, `{}`, a number and `null`                                                                                                                                                                                                                                               |
| `clock.sleep`  | a number of milliseconds                         | `<plugin>: $.clock.sleep takes a non-negative number of milliseconds` for `undefined`, `{}`, a string and `null`                                                                                                                                                                                                              |
| `clock.after`  | a delay and a function                           | `<plugin>: $.clock.after takes a function` when the second argument is not a function                                                                                                                                                                                                                                         |
| `clock.every`  | a delay and a function                           | `<plugin>: $.clock.every takes a function` when the second argument is not a function                                                                                                                                                                                                                                         |

The other `$` events are not checked, and neither are input classes the probe did not cover: an empty string as a key or path, a negative or non-finite delay, a key of `$.store.set`, the type of a `$.fs.write` text beyond a missing one, the entries of `names`, and the syntax of a URL.

## Environment

The package also ships a Vitest environment named `claude-code-mod` that runs tests in the `ssr` Vite environment and keeps the Node globals. Vitest resolves a custom environment by path, so pass the resolved file:

```ts
// vitest.config.ts
import claudeCodeMod from "@kwitsch/vitest-plugin-claude-code-mod";
import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

export default defineConfig({
  plugins: [claudeCodeMod({ mod: "./src/hooks/register.ts" })],
  test: {
    environment: fileURLToPath(
      import.meta.resolve("@kwitsch/vitest-plugin-claude-code-mod/environment"),
    ),
  },
});
```

## Deviations from the official kit

- Assertions come from Vitest's `expect`, so every Vitest matcher works here; `claude plugin test` documents the 23 matchers listed under [Portable mode](#portable-mode). Stick to those for tests that must pass under both, and set `portable` to find the others (see [Portable mode](#portable-mode)).
- An inline plugin's `register` is an ordinary closure here, so it can use variables of the test file. `claude plugin test` (Claude Code 2.1.339) serializes `register`: such a variable is not defined there, and the hook is skipped with `<plugin>'s <event> hook was skipped: <plugin>: <name> is not defined`. Set `portable` to find these (see [Portable mode](#portable-mode)); the default reports nothing.
- Not implemented: `$.classic.*` beyond plain event dispatch, `plugin.register` refusals, `engine.create`, `on("!x")` patterns, minting `tool_use_id` and `/clear` (so `$.state` lives exactly as long as a test).
- `$.store` is a mods API call answered by stubs or `mock.store`; it is not machine-wide.
- A streaming hook (`turn.step`, `process.spawn`) reports its budget in `next.budget`, but the kit neither counts it down nor enforces it.
- A hook that throws is reported as `in <plugin>'s <event> hook: <message>` (`in the test's <event> hook: <message>` for the test's own stub); this wording is the kit's own. The `hook failed closed` line is printed only for a timed-out hook whose `.catch` answered, not for a caught throw. A test's own `prompt.edit` stub that overruns is reported as `test's prompt.edit hook was skipped: test: exceeded 50ms budget`.
- `next.to` throws `next.to: a <tier> hook cannot skip to <target>` for a skip its tier does not allow; this wording is the kit's own. The test's stubs sit beneath `core`: `next.to(e, "core")` skips them, while a plain `next` still reaches them.
- A mods API `command.run` call made while a `command.run` hook is running is refused with a thrown error (`next.error.kind` `throw`, message `<plugin>: command.run: called from a command.run hook, ...`), as in Claude Code 2.1.335; a hook's call of its own `command.run` is refused too, so the hook is skipped and the test's stub answers, and so is a call of another command, whatever lies beneath it. Other events are not probed: the kit refuses their re-entry with `<event>: re-entry`, a deliberate safety deviation that keeps a looping test finite. The check applies only while the calling hook is still running, so a timer or unawaited call after the hook returned is not checked.
- The mounted UI handle offers all 18 members of Claude Code's handle: `surface`, `drawn()`, `find`, `findAll`, `press`, `input`, `select`, `keepsBeneath()`, `redraw()`, `unmount` and the client acts `key`, `pointer`, `post`, `advance`, `setBeneath`, `resize`, `setWindowFocused` and `setMotionReduced`. A Client drawing cannot be made in the kit (its `$.ui.resolve` has no Client constructor), so `key`, `pointer`, `post`, `setBeneath` and `resize` check their arguments and then throw `<act>: the drawing holds no Client` exactly as Claude Code does for a drawing without a Client, while `advance`, `setWindowFocused` and `setMotionReduced` check their arguments and resolve; test Client paths under `claude plugin test`.
- A test's own stub for `ui.press`, `ui.input` or `ui.select` runs in the kit, for the top-level `$.ui.press` and for the mounted handle's `press`, `input` and `select`. Under `claude plugin test` (Claude Code 2.1.334) such a stub never fires: a stub that logs and returns `next(e)` logs nothing, while the control still runs the mounted closure; the mod's own hooks on these events do fire in both, and a test-level `store.set` stub fires in both (other events are unprobed). A test that must pass under both should put the logic in a mod hook, not in a test-level stub for these three events.
- A `ui.render` hook that returns `next(e)` with nothing beneath it mounts: the bottom of the `ui.render` chain is an engine node, as in Claude Code 2.1.321 and newer.
- A drawn escape sequence is the kit's own wording: `$.ui.mount` rejects `<plugin>'s ui.render hook drew an escape sequence` and the hook is not skipped. Claude Code validates the tree instead: the hook is skipped, `$.ui.mount` rejects `$.ui.mount: <plugin> drew nothing on the terminal surface: <plugin>'s ui.render hook was skipped: <plugin>: returned a tree Pane refuses: a text child holds a control character (an escape sequence)`, and the engine reports `ui.render (Pane): a hook returned a tree that does not validate (a text child holds a control character (an escape sequence))`. A test that must pass under both matches `escape sequence` only.
- A failing or timed-out `ui.render` hook is skipped instead of rejecting the mount, so the kit reports `<plugin>'s ui.render hook was skipped: <plugin>: Error: ...` for it. A malformed answer is reported without the `Error:` text: `<plugin>'s ui.render hook was skipped: <plugin>: returned something that is not a tree element`.
- Load-time checks cover the sandbox rules (see [Sandbox check](#sandbox-check)) but not two more: Claude Code refuses to load a module that passes `$.env.get` anything but a literal name, or that calls `next.to` from a plugin outside the `prepend` and `append` tiers; the kit loads both.
- Result shapes are checked only for the events in [Checked results](#checked-results), inputs only for the events in [Checked inputs](#checked-inputs), and the arguments of a mod's own calls only for `$.fs.*`, `$.store.get`, `$.store.set`, `$.store.delete`, `$.http.fetch`, `$.clock.sleep`, `$.clock.after` and `$.clock.every` ([Checked mod-side arguments](#checked-mod-side-arguments)); the inputs and results of other events pass through unchecked.
- The escape-sequence error names the render event's `plugin` field, or the plugin under test when the event has none.
- A redraw is not scoped to the invalidating hook's matcher: every mounted site redraws; the handle's `redraw` is scoped to its own site.
- `mock.clock`'s `settle` waits until a full event-loop turn passes with no dispatch, render or clock activity. Work that never yields to the event loop is not awaited.
- The `userConfig` defaults are read only from the top-level `userConfig` key of `package.json`, never from `.claude-plugin/plugin.json`.

## Porting a claude-engine-vitest test

1. Replace `import { expect } from "vitest"`, `import { createKit } from "claude-engine-vitest"` and `const { test, mock } = createKit({ module, plugin })` with `import { expect, mock, test } from "claude-code/testing"`.
2. Move the module and its `options` into `claudeCodeMod({ mod, userConfig })` in the Vitest config; the plugin name comes from `package.json`.
3. Replace a `tier` passed to `createKit` with a `tier(name)` call at the top of the test file.

## Compatibility

| Package | Claude Code           | Vitest   |
| ------- | --------------------- | -------- |
| 0.1.0   | 2.1.332 (Claude Code) | `^5.0.0` |

Releases are published from GitHub Actions with npm provenance: the package page on npmjs links the commit and the workflow run that built each version.
