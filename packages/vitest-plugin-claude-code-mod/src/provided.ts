/** The key under which the Vite plugin provides the mod configuration to the test workers. */
export const PROVIDED_KEY = "claudeCodeMod";

/** What the Vite plugin provides to the test workers. */
export interface ProvidedOptions {
  /** The plugin name, npm scope stripped. */
  readonly plugin: string;
  /** The mod's modules as absolute file paths, in load order. */
  readonly mods: readonly string[];
  /** The `options` every `register(on, options)` gets. */
  readonly userConfig: Readonly<Record<string, unknown>>;
}

declare module "vitest" {
  interface ProvidedContext {
    claudeCodeMod: ProvidedOptions;
  }
}
