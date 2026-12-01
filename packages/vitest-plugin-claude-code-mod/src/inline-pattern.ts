/**
 * The pattern that makes Vitest inline every module under `dir`.
 *
 * @param dir - A native directory path; a Windows path (drive letter or UNC) may use backslashes.
 * @returns A pattern for Vite module ids, which use `/` on every platform.
 */
export const inlinePattern: (dir: string) => RegExp = (dir) => {
  const windows = /^(?:[a-z]:|\\\\)/i.test(dir);
  const path = windows ? dir.replaceAll("\\", "/") : dir;

  return new RegExp(`^${path.replaceAll(/[.*+?^${}()|[\]\\]/g, String.raw`\$&`)}/`, windows ? "i" : "");
};
