# @kwitsch/vitest-plugin-claude-code-mod

Vitest plugin that runs Claude Code mod tests written for `claude plugin test` under plain Vitest, without the `claude` binary.

## Installation

```sh
pnpm add -D @kwitsch/vitest-plugin-claude-code-mod vitest
```

Requires Node 22.12 or newer, Vitest ^5.0.0 and Vite 6.4 or newer.

## Usage

Add the plugin to the Vitest config and point it at the mod's register module:

```ts
// vitest.config.mts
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

Projects that declare `userConfig` through the `manifest` option of the Rolldown plugin or the tsdown preset pass the values through `claudeCodeMod({ userConfig })` instead. A test's own `options` are merged over them.

For type checking, map `claude-code/testing` to the kit's types when no generated `/plugin-types` declaration covers it:

```json
{
  "compilerOptions": {
    "paths": {
      "claude-code/testing": [
        "./node_modules/@kwitsch/vitest-plugin-claude-code-mod/dist/testing.d.mts"
      ]
    }
  }
}
```

## Options

| Option       | Default               | Meaning                                                                                                                   |
| ------------ | --------------------- | ------------------------------------------------------------------------------------------------------------------------- |
| `mod`        | required              | The mod's register module, relative to the Vite root or absolute. An array loads several modules in order, as one plugin. |
| `userConfig` | `userConfig` defaults | The `options` handed to `register`, merged shallowly over the `package.json` defaults. Must be JSON-serializable.         |
| `alias`      | `true`                | Map the `claude-code/testing` import to this package's kit.                                                               |

Invalid options and an unreadable `package.json`, a missing `name` or a missing mod file stop Vitest with a `claudeCodeMod:` error before any test runs.

## Kit

`claude-code/testing` exports `test`, `mock`, `expect`, `describe` and `tier`:

- `test(name, [{ options, plugins, timeoutMs }], async ($, on) => ...)`: each test loads fresh instances of the mod's modules at its first call on `$` and calls `register(on, options)`. `timeoutMs` defaults to 5000.
- `$.<namespace>.<event>(input)` fires an event as Claude Code through every plugin's hooks, then the test's stubs. `on(event, [matcher], stub)` registers a stub; register every stub before the first call on `$`.
- `mock.clock(on, { now })`, `mock.store(on, entries)`, `mock.env(on, variables)` and `mock.session(on)` answer parts of the mods API through stubs on the test's own `on`. `mock.env` answers `$.env.get` only.
- `tier(name)` sets the tier (`prepend`, `user`, `append`, `builtin`) of the mod under test; call it once, at the top of the test file.
- A hook gets `next.origin`, `next.to(e, tier)`, `next.signal`, `next.budget` (`{ ms, remainingMs }`) and, in a `.catch` handler, `next.error` (`kind` `throw` or `timeout`) and `next.called`. `$.state.get(ref)` and `$.state.set(ref, value, { ifVersion })` keep one state per plugin per test.
- Budgets: 10 s per hook, 50 ms for a `prompt.edit` hook, 1 s for a `.catch` handler, counting only the hook's own execution time. A hook past its budget is skipped like a throwing hook. A `$.store.set` whose value takes more than 4194304 characters as JSON is refused before any hook sees it. A drawn escape sequence fails the render.

## Environment

The package also ships a Vitest environment named `claude-code-mod` that runs tests in the `ssr` Vite environment and keeps the Node globals. Vitest resolves a custom environment by path, so pass the resolved file:

```ts
// vitest.config.mts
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

- Assertions come from Vitest's `expect`, so every Vitest matcher works here; `claude plugin test` documents `toBe`, `toEqual`, `toMatch`, `toMatchObject`, `toContain`, `toBeDefined`, `toBeUndefined` and `toThrow`. Stick to those for tests that must pass under both.
- Not implemented: `$.classic.*` beyond plain event dispatch, `plugin.register` refusals, `engine.create`, `on("!x")` patterns, minting `tool_use_id` and `/clear` (so `$.state` lives exactly as long as a test).
- `$.store` is a mods API call answered by stubs or `mock.store`; it is not machine-wide.
- Budgets apply to the mod's hooks and `.catch` handlers. The test's own stubs and streaming hooks (`turn.step`, `process.spawn`) run without a budget (`next.budget` reports `ms` 0 and `remainingMs` `Infinity` there).
- `next.to` throws `next.to: a <tier> hook cannot skip to <target>` for a skip its tier does not allow; this wording is the kit's own.
- A mods API call that would re-enter a running hook is refused with a thrown error (`next.error.kind` `throw`, message `<event>: re-entry`). The docs do not define this; it applies only while the calling hook is still running, so a timer or unawaited call after the hook returned is not checked.
- A `$.state.set` redraws every mounted site, not only those that read the value.
- The mounted UI handle offers `surface`, `drawn()`, `find`, `findAll`, `press`, `input`, `select` and `unmount`. Not implemented: `keepsBeneath()`, `redraw()` and the client acts (`key`, `pointer`, `post`, `advance`, `setBeneath`, `resize`, `setWindowFocused`, `setMotionReduced`).
- `$.ui.mount` without a `ui.render` stub beneath a hook that returns `next(e)` rejects with `no implementation for ui.render`; Claude Code 2.1.321 and newer let it succeed.
- The escape-sequence message and the engine-report lines (`in <plugin>'s <event> hook: exceeded its <n> ms budget`) are the kit's own wording; Claude Code reports `<plugin>'s <event> hook was skipped: <plugin>: exceeded <n>ms budget`.
- No load-time checks on the mod's modules: Claude Code refuses to load a module that passes `$.env.get` anything but a literal name, or that calls `next.to` from a plugin outside the `prepend` and `append` tiers; the kit loads both.
- No shape checks on event inputs and results: Claude Code rejects, for example, a `prompt.edit` event without `{ text, inputText }` or a `prompt.edit` result without `{ text, cursor }`; the kit passes them through.
- The escape-sequence error names the render event's `plugin` field, or the plugin under test when the event has none.
- A `.catch` handler's result replaces the failing hook's result; its exact semantics in the engine are unverified.
- A redraw is not scoped to the invalidating hook's matcher: every mounted site redraws.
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
