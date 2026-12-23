# @kwitsch/tsdown-preset-claude-code

## 0.16.1

### Patch Changes

- Updated dependencies [0b68126]
  - @kwitsch/claude-code-plugin-core@0.20.1
  - @kwitsch/rolldown-plugin-claude-code@0.16.1

## 0.16.0

### Minor Changes

- de60c36: BREAKING: the `globals` and `timers` rules of `checkMod` now also report a `for ... of` head over a wrapped array literal holding `globalThis` (parentheses, a comma expression, `as`, `satisfies`, `!` or a type assertion), so mods using these forms are now rejected.

### Patch Changes

- Updated dependencies [de60c36]
  - @kwitsch/claude-code-plugin-core@0.20.0
  - @kwitsch/rolldown-plugin-claude-code@0.16.0

## 0.15.14

### Patch Changes

- f99440e: The README now says that the stray-file check also allows skills that Claude Code loads without a manifest entry.

## 0.15.13

### Patch Changes

- Updated dependencies [1171aab]
  - @kwitsch/claude-code-plugin-core@0.19.10
  - @kwitsch/rolldown-plugin-claude-code@0.15.13

## 0.15.12

### Patch Changes

- 47706e5: `pluginConfig` now keeps `outDir` when the project has an error, and the build reports the errors as before.
- Updated dependencies [27c81b2]
  - @kwitsch/rolldown-plugin-claude-code@0.15.12

## 0.15.11

### Patch Changes

- 82f23f7: `pluginConfig` now refuses an `outDir` that contains the assets folder, the hooks template or the MCP template, or lies inside the assets folder, instead of deleting it.

## 0.15.10

### Patch Changes

- 7af56fd: `pluginConfig` now refuses an `outDir` that holds a configured `files` source even when that source is missing or cannot be read, instead of deleting the folder.
- Updated dependencies [929790b]
  - @kwitsch/rolldown-plugin-claude-code@0.15.11

## 0.15.9

### Patch Changes

- Updated dependencies [bbfbf02]
  - @kwitsch/claude-code-plugin-core@0.19.9
  - @kwitsch/rolldown-plugin-claude-code@0.15.10

## 0.15.8

### Patch Changes

- Updated dependencies [dea4ef3]
  - @kwitsch/claude-code-plugin-core@0.19.8
  - @kwitsch/rolldown-plugin-claude-code@0.15.9

## 0.15.7

### Patch Changes

- Updated dependencies [92f2b5e]
  - @kwitsch/claude-code-plugin-core@0.19.7
  - @kwitsch/rolldown-plugin-claude-code@0.15.8

## 0.15.6

### Patch Changes

- Updated dependencies [120d34d]
  - @kwitsch/claude-code-plugin-core@0.19.6
  - @kwitsch/rolldown-plugin-claude-code@0.15.7

## 0.15.5

### Patch Changes

- Updated dependencies [00f23b6]
  - @kwitsch/claude-code-plugin-core@0.19.5
  - @kwitsch/rolldown-plugin-claude-code@0.15.6

## 0.15.4

### Patch Changes

- Updated dependencies [c08b8b8]
  - @kwitsch/claude-code-plugin-core@0.19.4
  - @kwitsch/rolldown-plugin-claude-code@0.15.5

## 0.15.3

### Patch Changes

- Updated dependencies [85f19ac]
  - @kwitsch/claude-code-plugin-core@0.19.3
  - @kwitsch/rolldown-plugin-claude-code@0.15.4

## 0.15.2

### Patch Changes

- Updated dependencies [da12def]
  - @kwitsch/claude-code-plugin-core@0.19.2
  - @kwitsch/rolldown-plugin-claude-code@0.15.3

## 0.15.1

### Patch Changes

- Updated dependencies [4f3c610]
  - @kwitsch/claude-code-plugin-core@0.19.1
  - @kwitsch/rolldown-plugin-claude-code@0.15.2

## 0.15.0

### Minor Changes

- 44ea9c5: BREAKING: the final layout check now fails with `file-stray` on any file in the plugin that the manifest, `files`, the assets folder, a build output, README/LICENSE or the `package.json` `pluginBuild.assets` list does not name, and on symlinks, test files, TypeScript sources and `CLAUDE.md` unless `pluginBuild.assets` names the exact file, and warns `asset-redundant` for a `pluginBuild.assets` entry that is already covered.

### Patch Changes

- Updated dependencies [44ea9c5]
  - @kwitsch/claude-code-plugin-core@0.19.0
  - @kwitsch/rolldown-plugin-claude-code@0.15.1

## 0.14.0

### Minor Changes

- 0580012: `pluginConfig` accepts `modSplit: true` and forwards it to each mod build, which then splits the mod into `.js` chunks with a 60000-byte target of module source each; a chunk that still renders above the mod size limit fails the build.

### Patch Changes

- Updated dependencies [50aa339]
  - @kwitsch/rolldown-plugin-claude-code@0.15.0

## 0.13.1

### Patch Changes

- 209f375: The final `claude plugin validate --strict` check no longer fails the build on its warning that claude.ai refuses files in `bin/`, (the project ships those files on purpose); it logs the warning instead.

## 0.13.0

### Minor Changes

- f788eb8: BREAKING: the `globals` and `timers` checks of `checkMod` now also report a watched name reached through a name declared from `globalThis`, a rest pattern taken from it, or a `for ... of` head over an array literal holding it, so mods using these forms are now rejected.

### Patch Changes

- Updated dependencies [f788eb8]
  - @kwitsch/claude-code-plugin-core@0.18.0
  - @kwitsch/rolldown-plugin-claude-code@0.14.0

## 0.12.0

### Minor Changes

- cb39c8f: The `globals` mod rule no longer reports a `typeof` guard on `process`, `Buffer`, `fetch` or `require`, and core exports `checkModSandbox`, which applies the rule set and issue formatting that the Rolldown plugin and `claude-code-check-mod` share.

### Patch Changes

- Updated dependencies [cb39c8f]
  - @kwitsch/claude-code-plugin-core@0.17.0
  - @kwitsch/rolldown-plugin-claude-code@0.13.0

## 0.11.1

### Patch Changes

- Updated dependencies [c0b3a02]
  - @kwitsch/claude-code-plugin-core@0.16.0
  - @kwitsch/rolldown-plugin-claude-code@0.12.1

## 0.11.0

### Minor Changes

- 22f4da1: BREAKING: the `globals` and `timers` rules of `checkMod` now also report a watched global reached through a template-literal key, a comma expression, destructuring from `globalThis`, `import x = <name>.…`, a parameter default that a body `var` hides, or a `switch` discriminant that a function declared in a case hides.

### Patch Changes

- Updated dependencies [22f4da1]
  - @kwitsch/claude-code-plugin-core@0.15.0
  - @kwitsch/rolldown-plugin-claude-code@0.12.0

## 0.10.0

### Minor Changes

- f4eb97a: BREAKING: the `globals` and `timers` mod rules now resolve names per scope, so a binding elsewhere in a file no longer hides a use, and they now report `globalThis.<name>`, `import x = require()` and uses in TS namespace bodies, enum member initializers and `export =` expressions, which can reject mods that passed before; `declare class C extends Buffer {}` and `import type { Buffer }` are no longer reported because they never run.

### Patch Changes

- Updated dependencies [f4eb97a]
  - @kwitsch/claude-code-plugin-core@0.14.0
  - @kwitsch/rolldown-plugin-claude-code@0.11.0

## 0.9.0

### Minor Changes

- 18f6ea3: BREAKING: `checkMod` now reports a mod source whose brackets, parens or braces (strings and comments included) nest deeper than 128 levels as a `syntax` issue, so such a source now fails the build, the CLI check and the vitest plugin instead of crashing the parser or passing.

### Patch Changes

- Updated dependencies [18f6ea3]
  - @kwitsch/claude-code-plugin-core@0.13.0
  - @kwitsch/rolldown-plugin-claude-code@0.10.0

## 0.8.1

### Patch Changes

- Updated dependencies [14bff4f]
  - @kwitsch/claude-code-plugin-core@0.12.0
  - @kwitsch/rolldown-plugin-claude-code@0.9.0

## 0.8.0

### Minor Changes

- 076b706: A mod may import `claude-code/<subpath>`: the build leaves it external and the sandbox check accepts it. Core exports `isNeverBundled`, and the rejection message now names the subpaths.

### Patch Changes

- Updated dependencies [076b706]
  - @kwitsch/claude-code-plugin-core@0.11.0
  - @kwitsch/rolldown-plugin-claude-code@0.8.0

## 0.7.4

### Patch Changes

- Updated dependencies [e64d4b8]
  - @kwitsch/claude-code-plugin-core@0.10.1
  - @kwitsch/rolldown-plugin-claude-code@0.7.4

## 0.7.3

### Patch Changes

- Updated dependencies [95c33e5]
- Updated dependencies [d66ab20]
  - @kwitsch/rolldown-plugin-claude-code@0.7.3
  - @kwitsch/claude-code-plugin-core@0.10.0

## 0.7.2

### Patch Changes

- Updated dependencies [41a80ba]
  - @kwitsch/rolldown-plugin-claude-code@0.7.2

## 0.7.1

### Patch Changes

- 5cb41c7: Build the mod `neverBundle` list from the core constant `MOD_NEVER_BUNDLE`; the build output does not change.
- Updated dependencies [57dc8b4]
  - @kwitsch/claude-code-plugin-core@0.9.0
  - @kwitsch/rolldown-plugin-claude-code@0.7.1

## 0.7.0

### Minor Changes

- dc357f5: BREAKING: the mod build check and `claude-code-check-mod` now also reject mods that use `process`, `Buffer`, `fetch` or `require` (the `globals` rule), and each mod issue now names its rule and, where known, its line.

### Patch Changes

- Updated dependencies [aae337d]
- Updated dependencies [dc357f5]
  - @kwitsch/claude-code-plugin-core@0.8.3
  - @kwitsch/rolldown-plugin-claude-code@0.7.0

## 0.6.4

### Patch Changes

- Updated dependencies [59a8995]
  - @kwitsch/claude-code-plugin-core@0.8.2
  - @kwitsch/rolldown-plugin-claude-code@0.6.4

## 0.6.3

### Patch Changes

- Updated dependencies [cc6fc24]
  - @kwitsch/claude-code-plugin-core@0.8.1
  - @kwitsch/rolldown-plugin-claude-code@0.6.3

## 0.6.2

### Patch Changes

- Updated dependencies [f1b7de5]
  - @kwitsch/claude-code-plugin-core@0.8.0
  - @kwitsch/rolldown-plugin-claude-code@0.6.2

## 0.6.1

### Patch Changes

- 084f060: Internal cleanups from a stricter lint config. A `package.json` that is not a JSON object now fails with a "cannot read" error, a RegExp leaf in a mod test matcher matches only primitives, and `test()` throws at registration when its body is missing.
- Updated dependencies [084f060]
  - @kwitsch/claude-code-plugin-core@0.7.1
  - @kwitsch/rolldown-plugin-claude-code@0.6.1

## 0.6.0

### Minor Changes

- 4640fc2: Removed the dependency on `es-module-lexer` and replaced it with `oxc-parser` for parsing JavaScript modules. The `init()` function from `es-module-lexer` is no longer needed, and the code has been updated to use `parseSync` from `oxc-parser` instead.

### Patch Changes

- Updated dependencies [4640fc2]
- Updated dependencies [5fcde68]
  - @kwitsch/claude-code-plugin-core@0.7.0
  - @kwitsch/rolldown-plugin-claude-code@0.6.0

## 0.5.1

### Patch Changes

- 5c0caab: Update the repository links in the package metadata after the repository was renamed.
- Updated dependencies [5c0caab]
  - @kwitsch/claude-code-plugin-core@0.6.1
  - @kwitsch/rolldown-plugin-claude-code@0.5.1

## 0.5.0

### Minor Changes

- 6bde3b4: BREAKING: every mod build now runs the Claude Code mod check (`checkMod`), so a mod that imports `node:*`, a bare package or anything other than a relative path or `claude-code`, or that has no `register` export, fails the build with a `mod-invalid` problem; Claude Code itself rejects such mods at load time.

### Patch Changes

- Updated dependencies [e927d8a]
- Updated dependencies [6bde3b4]
  - @kwitsch/claude-code-plugin-core@0.6.0
  - @kwitsch/rolldown-plugin-claude-code@0.5.0

## 0.4.2

### Patch Changes

- Updated dependencies [2b514c3]
  - @kwitsch/claude-code-plugin-core@0.5.0
  - @kwitsch/rolldown-plugin-claude-code@0.4.2

## 0.4.1

### Patch Changes

- 1175c60: The package README now documents installation, usage and options with examples, instead of pointing to the repository README.
- Updated dependencies [1175c60]
  - @kwitsch/claude-code-plugin-core@0.4.1
  - @kwitsch/rolldown-plugin-claude-code@0.4.1

## 0.4.0

### Minor Changes

- d654012: The build fails with `hook-types-stale` when the hooks template sets `hookTypes` and that file is missing or differs from the generated hook input types.

### Patch Changes

- Updated dependencies [d654012]
- Updated dependencies [d654012]
  - @kwitsch/claude-code-plugin-core@0.4.0
  - @kwitsch/rolldown-plugin-claude-code@0.4.0

## 0.3.0

### Minor Changes

- 2c4d932: BREAKING: copy every `files` entry with mode 0644 whatever the source mode (an executable source no longer stays executable), set tsdown's `nodeProtocol: true` by default so bundled dependencies that import Node builtins without `node:` pass the layout check, and make the layout check name the `node:` import and the `nodeProtocol` option when it rejects a bare builtin.

### Patch Changes

- Updated dependencies [2c4d932]
  - @kwitsch/rolldown-plugin-claude-code@0.3.0
  - @kwitsch/claude-code-plugin-core@0.3.0

## 0.2.0

### Minor Changes

- 36cc936: Add the `bundles` option for shared multi-chunk bundles imported by several scripts, and the `files` option for copying single files to fixed output paths.

### Patch Changes

- Updated dependencies [36cc936]
  - @kwitsch/claude-code-plugin-core@0.2.0
  - @kwitsch/rolldown-plugin-claude-code@0.2.0

## 0.1.2

### Patch Changes

- 056ceb6: Releases are published through npm trusted publishing with provenance; the package READMEs now say so. No code changes.
- Updated dependencies [056ceb6]
  - @kwitsch/claude-code-plugin-core@0.1.2
  - @kwitsch/rolldown-plugin-claude-code@0.1.2

## 0.1.1

### Patch Changes

- 0cb951e: Publish to npmjs instead of GitHub Packages: install with `pnpm add -D @kwitsch/tsdown-preset-claude-code tsdown`, without a token or an `.npmrc`. If you installed 0.1.0 from GitHub Packages, remove the `@kwitsch:registry` line from your `.npmrc`. No code changes.
- Updated dependencies [0cb951e]
  - @kwitsch/claude-code-plugin-core@0.1.1
  - @kwitsch/rolldown-plugin-claude-code@0.1.1

## 0.1.0

### Patch Changes

- Updated dependencies [2aee7d6]
  - @kwitsch/claude-code-plugin-core@0.1.0
  - @kwitsch/rolldown-plugin-claude-code@0.1.0
