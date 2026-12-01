# @kwitsch/vitest-plugin-claude-code-mod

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
