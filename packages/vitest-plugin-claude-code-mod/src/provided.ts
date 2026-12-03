/* oxlint-disable quality/no-unsafe-dictionary-type -- `userConfig` values are arbitrary JSON the mod author declares in package.json */
/** The key under which the Vite plugin provides the mod configuration to the test workers. */
export const PROVIDED_KEY = "claudeCodeMod";

/** What the Vite plugin provides to the test workers. */
export interface ProvidedOptions {
  /** The plugin name, npm scope stripped. */
  readonly plugin: string;
  /** The mod's modules as absolute file paths, in load order. */
  readonly mods: ReadonlyArray<string>;
  /** The `options` every `register(on, options)` gets. */
  readonly userConfig: Readonly<Record<string, unknown>>;
  /** The `userConfig` entries `package.json` declares; a test's options are checked against them. */
  readonly declared: Readonly<Record<string, unknown>>;
  /** Whether the kit's expect reports matchers not among the eight the official kit documents (true) or fails on them ("error"). */
  readonly portable: boolean | "error";
}

declare module "vitest" {
  interface ProvidedContext {
    claudeCodeMod: ProvidedOptions;
  }
}
