/**
 * The pattern that makes Vitest inline every module under `dir`.
 *
 * @param dir - A native directory path; Windows separators are accepted.
 * @returns A pattern for Vite module ids, which use `/` on every platform.
 */
export const inlinePattern: (dir: string) => RegExp = (dir) =>
  new RegExp(
    `^${dir.replaceAll("\\", "/").replaceAll(/[.*+?^${}()|[\]\\]/g, String.raw`\$&`)}/`,
    /^[a-z]:/i.test(dir) ? "i" : "",
  );
