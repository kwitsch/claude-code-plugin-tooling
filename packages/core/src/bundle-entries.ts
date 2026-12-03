import { isBuiltin } from "node:module";
import { posix } from "node:path";
import type { BuildEntry } from "./build-entry.js";
import type { Issue } from "./issue.js";
import { isRecord } from "./json-guards.js";
import { isScriptSource } from "./script-entries.js";
import { isAbsolute } from "./source-path.js";
import { invalid } from "./template/template-command.js";
import { show } from "./validate-manifest.js";

/** Specifiers a mod imports that the build leaves external (not inlined). */
export const MOD_NEVER_BUNDLE: ReadonlyArray<string> = ["claude-code"];

/** Whether `specifier` is `claude-code` or one of its subpaths, which the build leaves external. */
export const isNeverBundled: (specifier: string) => boolean = (specifier) =>
  MOD_NEVER_BUNDLE.some((name) => specifier === name || specifier.startsWith(`${name}/`));

/**
 * Whether the build inlines `specifier` into a built mod. Meant for non-relative specifiers.
 * Only bare package names follow the build: `claude-code` and its subpaths, `#` subpath imports, absolute paths,
 * URLs and Node builtins count as not bundled, so they stay rejected.
 */
export const bundlesModImport: (specifier: string) => boolean = (specifier) =>
  !isNeverBundled(specifier)
  && !/^[./#]|:/.test(specifier) && !isBuiltin(specifier);

export interface FileCopy {
  readonly source: string;
  readonly output: string;
}

export interface BundleEntriesResult {
  readonly entries: ReadonlyArray<BuildEntry>;
  readonly files: ReadonlyArray<FileCopy>;
  readonly issues: ReadonlyArray<Issue>;
}

const badPath = (path: string) =>
  path === "" || isAbsolute(path) || path.includes("\\") || path.split("/").includes("..");

export function bundleEntries(config: { readonly bundles?: unknown; readonly files?: unknown }): BundleEntriesResult {
  const entries: Array<BuildEntry> = [];
  const files: Array<FileCopy> = [];
  const issues: Array<Issue> = [];
  const dirs: Array<string> = [];

  const { bundles, files: copies } = config;

  if (isRecord(bundles)) {
    for (const [folder, source] of Object.entries(bundles)) {
      const path = ["bundles", folder];

      if (typeof source !== "string") {
        issues.push(invalid(path, source, "must be a string", "field-type"));

        continue;
      }

      const dir = posix.normalize(folder).replace(/\/$/, "");

      if (badPath(folder) || dir === ".") {
        issues.push(invalid(path, folder, "must be a relative folder without \"..\"", "path-invalid"));

        continue;
      }

      if (!isScriptSource(source)) {
        issues.push(invalid(path, source, "must be a relative path to a .ts or .mts file", "path-invalid"));

        continue;
      }

      const overlap = dirs.find((other) => other === dir || other.startsWith(`${dir}/`) || dir.startsWith(`${other}/`));

      if (overlap !== undefined) {
        issues.push(invalid(path, source, `${dir} overlaps bundle folder ${show(overlap)}`, "entry-conflict"));

        continue;
      }

      dirs.push(dir);

      entries.push({ kind: "bundle", source: posix.normalize(source), output: `${dir}/index.mjs` });
    }
  } else if (bundles !== undefined) {
    issues.push(invalid(["bundles"], bundles, "must be an object", "field-type"));
  }

  if (isRecord(copies)) {
    for (const [target, source] of Object.entries(copies)) {
      const path = ["files", target];

      if (typeof source !== "string") {
        issues.push(invalid(path, source, "must be a string", "field-type"));

        continue;
      }

      const output = posix.normalize(target);

      if (badPath(target) || output === "." || output.endsWith("/")) {
        issues.push(invalid(path, target, "must be a relative path without \"..\"", "path-invalid"));

        continue;
      }

      const clash = dirs.find((other) => other === output || other.startsWith(`${output}/`));

      if (clash !== undefined) {
        issues.push(invalid(path, source, `${output} collides with bundle folder ${show(clash)}`, "entry-conflict"));

        continue;
      }

      const dir = output.endsWith(".mjs") ? dirs.find((other) => output.startsWith(`${other}/`)) : undefined;

      if (dir !== undefined) {
        issues.push(
          invalid(
            path,
            source,
            `${output} lies in bundle folder ${show(dir)}; chunk names are not known before the build`,
            "entry-conflict",
          ),
        );

        continue;
      }

      files.push({ source, output });
    }
  } else if (copies !== undefined) {
    issues.push(invalid(["files"], copies, "must be an object", "field-type"));
  }

  return { entries, files, issues };
}
