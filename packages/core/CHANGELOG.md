# @kwitsch/claude-code-plugin-core

## 0.20.1

### Patch Changes

- 0b68126: Document the `./` prefix rule (with its `icon` and `skills: "."` exceptions) and the `.md` ending rule for `agents` paths in the `path-invalid` row of the core README.

## 0.20.0

### Minor Changes

- de60c36: BREAKING: the `globals` and `timers` rules of `checkMod` now also report a `for ... of` head over a wrapped array literal holding `globalThis` (parentheses, a comma expression, `as`, `satisfies`, `!` or a type assertion), so mods using these forms are now rejected.

## 0.19.10

### Patch Changes

- 1171aab: The `validateLayout` stray-file check no longer reports skills that Claude Code loads without a manifest entry (the default `skills/` folder and an un-named root `SKILL.md`), so a `pluginBuild.assets` entry that lists such a skill is now reported as `asset-redundant`: remove the entry, because the warning fails a tsdown preset build under its default `strict`.

## 0.19.9

### Patch Changes

- bbfbf02: `validateLayout`'s stray-file check now allows the skills Claude Code loads when a manifest `skills` value is `.` or `./` (a root `SKILL.md`, or without one each direct subfolder with a `SKILL.md`), so a `pluginBuild.assets` entry that repeats such a skill is now reported as `asset-redundant`.

## 0.19.8

### Patch Changes

- dea4ef3: `validateManifest` now reports a wrong value type of `experimental.themes` or `experimental.monitors` as `field-type`, and an `experimental.monitors` path that does not end with `.json` as `path-invalid`.

## 0.19.7

### Patch Changes

- 92f2b5e: `validateLayout` now reports a path that runs into a symbolic link loop as `path-missing` instead of rejecting with `ELOOP`.

## 0.19.6

### Patch Changes

- 120d34d: `validateManifest` and `validateLayout` now check the paths in `experimental.themes` and `experimental.monitors`, and the stray-file check accepts the files they name. A `pluginBuild.assets` entry that lists such a path is now reported as `asset-redundant`; remove it.

## 0.19.5

### Patch Changes

- 00f23b6: `validateLayout` now reports a manifest path, `outDir` or build output that is too long or contains a null byte as `path-missing` instead of rejecting.

## 0.19.4

### Patch Changes

- c08b8b8: `validateManifest` now reports a manifest path that uses a backslash as separator as `path-invalid`.

## 0.19.3

### Patch Changes

- 85f19ac: `validateManifest` now reports a `..` segment written with a backslash in a manifest path as `path-invalid`.

## 0.19.2

### Patch Changes

- da12def: `validateManifest` now reports a manifest `icon` path that contains a `..` segment as `path-invalid`.

## 0.19.1

### Patch Changes

- 4f3c610: `validateLayout` now reports a manifest `icon` that does not exist as `path-missing`, and one that is a directory as `path-invalid`. An `https://` icon URL is not checked.

## 0.19.0

### Minor Changes

- 44ea9c5: BREAKING: the final layout check now fails with `file-stray` on any file in the plugin that the manifest, `files`, the assets folder, a build output, README/LICENSE or the `package.json` `pluginBuild.assets` list does not name, and on symlinks, test files, TypeScript sources and `CLAUDE.md` unless `pluginBuild.assets` names the exact file, and warns `asset-redundant` for a `pluginBuild.assets` entry that is already covered.

## 0.18.0

### Minor Changes

- f788eb8: BREAKING: the `globals` and `timers` checks of `checkMod` now also report a watched name reached through a name declared from `globalThis`, a rest pattern taken from it, or a `for ... of` head over an array literal holding it, so mods using these forms are now rejected.

## 0.17.0

### Minor Changes

- cb39c8f: The `globals` mod rule no longer reports a `typeof` guard on `process`, `Buffer`, `fetch` or `require`, and core exports `checkModSandbox`, which applies the rule set and issue formatting that the Rolldown plugin and `claude-code-check-mod` share.

## 0.16.0

### Minor Changes

- c0b3a02: Add `freeNames(code)`, which lists the names a script reads or writes without binding them itself, for example the variables a function's source closes over; it returns `undefined` when the source does not parse or exceeds `checkMod`'s size or nesting limits.

## 0.15.0

### Minor Changes

- 22f4da1: BREAKING: the `globals` and `timers` rules of `checkMod` now also report a watched global reached through a template-literal key, a comma expression, destructuring from `globalThis`, `import x = <name>.…`, a parameter default that a body `var` hides, or a `switch` discriminant that a function declared in a case hides.

## 0.14.0

### Minor Changes

- f4eb97a: BREAKING: the `globals` and `timers` mod rules now resolve names per scope, so a binding elsewhere in a file no longer hides a use, and they now report `globalThis.<name>`, `import x = require()` and uses in TS namespace bodies, enum member initializers and `export =` expressions, which can reject mods that passed before; `declare class C extends Buffer {}` and `import type { Buffer }` are no longer reported because they never run.

## 0.13.0

### Minor Changes

- 18f6ea3: BREAKING: `checkMod` now reports a mod source whose brackets, parens or braces (strings and comments included) nest deeper than 128 levels as a `syntax` issue, so such a source now fails the build, the CLI check and the vitest plugin instead of crashing the parser or passing.

## 0.12.0

### Minor Changes

- 14bff4f: BREAKING: `checkMod` now reports a mod source longer than 65536 characters as a `syntax` issue instead of crashing the process in the parser, so a built mod over that size now fails the build, the CLI check and the vitest plugin.

## 0.11.0

### Minor Changes

- 076b706: A mod may import `claude-code/<subpath>`: the build leaves it external and the sandbox check accepts it. Core exports `isNeverBundled`, and the rejection message now names the subpaths.

## 0.10.1

### Patch Changes

- e64d4b8: The timers sandbox message now says timers are not documented for a mod and may stop working, instead of claiming they are not available.

## 0.10.0

### Minor Changes

- d66ab20: Add `checkHookTypesPath`, the shared check that a `hookTypes` path stays inside the template directory; a file name starting with two dots, such as `..types.d.ts`, is inside.

## 0.9.0

### Minor Changes

- 57dc8b4: Add `allowImport` to the `checkMod` options and export `MOD_NEVER_BUNDLE` and `bundlesModImport`.

## 0.8.3

### Patch Changes

- aae337d: Document the `globals` mod rule in the core README.

## 0.8.2

### Patch Changes

- 59a8995: Fix checkMod throwing a stack overflow on very deep expressions when the globals or timers rule is on.

## 0.8.1

### Patch Changes

- cc6fc24: `checkMod` now reports a concatenated `import()` argument such as `import("./a/" + n)` as a `computedImport` issue instead of accepting it or printing a garbled `imports` message, and it accepts a template literal without expressions like ``import(`./a/b.js`)`` as a static specifier.

## 0.8.0

### Minor Changes

- f1b7de5: BREAKING: the vitest plugin now checks the mod's modules against the Claude Code sandbox and fails the test run on a violation by default (`strictSandbox`). Core's `checkMod` gains opt-in `globals` and `timers` rules, rule switches and a `rule` and a line number on its issues, and it now ignores type-only imports and exports.

## 0.7.1

### Patch Changes

- 084f060: Internal cleanups from a stricter lint config. A `package.json` that is not a JSON object now fails with a "cannot read" error, a RegExp leaf in a mod test matcher matches only primitives, and `test()` throws at registration when its body is missing.

## 0.7.0

### Minor Changes

- 4640fc2: Removed the dependency on `es-module-lexer` and replaced it with `oxc-parser` for parsing JavaScript modules. The `init()` function from `es-module-lexer` is no longer needed, and the code has been updated to use `parseSync` from `oxc-parser` instead.

### Patch Changes

- 5fcde68: Restored the `.js` extension in the error message for invalid mod filenames.

## 0.6.1

### Patch Changes

- 5c0caab: Update the repository links in the package metadata after the repository was renamed.

## 0.6.0

### Minor Changes

- e927d8a: Add `checkMod(code, file)`, which checks a built hooks module against the Claude Code mod rules (including the required `register` export) and reports violations with the new issue code `mod-invalid`; core now depends on `es-module-lexer`.

## 0.5.0

### Minor Changes

- 2b514c3: `claude-code-hook-types` warns about `${...}` placeholders in `mcp_tool` hook `input` that are not fields of the event's hook input, and the new `--strict` option fails on them; core exports the check as `checkHookPlaceholders` with the new issue code `hook-placeholder-unknown`.

## 0.4.1

### Patch Changes

- 1175c60: The package README now documents installation, usage and options with examples, instead of pointing to the repository README.

## 0.4.0

### Minor Changes

- d654012: Add `renderHookInputTypes`, which generates TypeScript types for the `input` of `mcp_tool` hooks, the hooks template field `hookTypes`, and the issue codes `hook-input-invalid` and `hook-types-stale`.

## 0.3.0

No changes in this release.

## 0.2.0

### Minor Changes

- 36cc936: Add the `bundles` option for shared multi-chunk bundles imported by several scripts, and the `files` option for copying single files to fixed output paths.

## 0.1.2

### Patch Changes

- 056ceb6: Releases are published through npm trusted publishing with provenance; the package READMEs now say so. No code changes.

## 0.1.1

### Patch Changes

- 0cb951e: Publish to npmjs instead of GitHub Packages: install with `pnpm add -D @kwitsch/tsdown-preset-claude-code tsdown`, without a token or an `.npmrc`. If you installed 0.1.0 from GitHub Packages, remove the `@kwitsch:registry` line from your `.npmrc`. No code changes.

## 0.1.0

### Minor Changes

- 2aee7d6: Breaking: the top-level `bin` and `skillScripts` options are replaced by one `scripts` option with optional `bin` and `skills` entries, for example `scripts: { bin: ["src/bin/doctor.ts"], skills: { dprint: ["src/skills/dprint/run-dprint.ts"] } }`. The old keys are removed without aliases. Build outputs are unchanged.
