import { isBuiltin } from "node:module";

/** Specifiers a mod imports that the build leaves external (not inlined). */
export const MOD_NEVER_BUNDLE: ReadonlyArray<string> = ["claude-code"];

/** Whether the build inlines `specifier` into a built mod. Meant for non-relative specifiers. */
export const bundlesModImport: (specifier: string) => boolean = (specifier) =>
  !MOD_NEVER_BUNDLE.includes(specifier) && !/^[./#]|:/.test(specifier) && !isBuiltin(specifier);
