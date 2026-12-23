import type { Dirent } from "node:fs";
import { lstat, readdir, stat } from "node:fs/promises";
import { join, posix, relative, resolve, sep } from "node:path";
import type { BuildEntry } from "./build-entry.js";
import { invalid, OUTPUT_DIRS } from "./issue-helpers.js";
import type { Issue, IssueCode } from "./issue.js";
import type { ManifestPath } from "./manifest-paths.js";
import { hasParentSegment, manifestPaths } from "./manifest-paths.js";
import type { PluginManifest } from "./plugin-manifest.js";
import { badPath } from "./source-path.js";
import type { IssuePath } from "./validate-manifest.js";
import { label, show } from "./validate-manifest.js";

export interface LayoutInput {
  readonly outDir: string;
  readonly manifest: PluginManifest;
  readonly entries?: ReadonlyArray<BuildEntry>;
  /** Enables the stray-file check: every file in outDir must be allowed, and test files, TypeScript sources, CLAUDE.md and symlinks are forbidden. `copies` are paths the build copies in (single files, relative to outDir); `allow` is the raw package.json `pluginBuild.assets` value, a list of extra allowed paths where a folder allows its subtree and an exact file entry also lifts the test/source/CLAUDE.md ban for that file. */
  readonly stray?: {
    readonly copies: ReadonlyArray<string>;
    readonly allow?: unknown;
  };
}

type StrayInput = NonNullable<LayoutInput["stray"]>;

const MISSING_PATH_CODES: ReadonlySet<unknown> = new Set([
  "ENOENT",
  "ENOTDIR",
  "ENAMETOOLONG",
  "ELOOP",
  "ERR_INVALID_ARG_VALUE",
]);

async function kindOf(target: string) {
  try {
    return (await stat(target)).isDirectory() ? "directory" : "file";
  } catch (error) {
    if (error instanceof Error && "code" in error && MISSING_PATH_CODES.has(error.code)) {
      return undefined;
    }

    throw error;
  }
}

function expectedKind({ field, path }: ManifestPath) {
  if (field === "skills") {
    return "directory";
  }

  if (field === "commands") {
    return path.length === 3 ? "file" : "either";
  }

  if (field === "outputStyles" || (field === "experimental" && path[1] === "themes")) {
    return "either";
  }

  return "file";
}

const relativeFile = (value: string) => posix.normalize(value.replaceAll("\\", "/")).replace(/(.)\/$/, "$1");

const err = (code: Issue["code"], message: string, file: string, path?: Issue["path"]) => ({
  severity: "error",
  code,
  message,
  ...(path && { path }),
  file,
} satisfies Issue);

const ASSETS_PATH = ["pluginBuild", "assets"] as const;

const assetsIssue = (path: IssuePath, value: unknown, reason: string, code: IssueCode) =>
  ({ ...invalid(path, value, reason, code), file: "package.json" }) satisfies Issue;

const FIXED_FILES = [
  ".claude-plugin/plugin.json",
  "hooks/hooks.json",
  ".mcp.json",
  "README.md",
  "LICENSE.md",
  "LICENSE",
  "LICENSE.txt",
];

function forbidden(rel: string) {
  if (rel.includes(".test.") || /(^|\/)tests\//.test(rel)) {
    return "a test file";
  }

  if (posix.basename(rel) === "CLAUDE.md") {
    return "a CLAUDE.md file";
  }

  if (/\.(?:[cm]?ts|tsx)$/.test(rel) && !/\.d\.[cm]?ts$/.test(rel)) {
    return "a TypeScript source file";
  }

  return undefined;
}

interface AllowRule {
  readonly reason: string;
  readonly test: (file: string) => boolean;
}

const exact = (path: string, reason: string): AllowRule => ({ reason, test: (file) => file === path });

const subtree = (path: string, reason: string): AllowRule => ({
  reason,
  test: (file) => file === path || file.startsWith(`${path}/`),
});

interface ListedAsset {
  readonly index: number;
  readonly entry: string;
  readonly path: string;
}

function readAllowList(allow: unknown) {
  const issues: Array<Issue> = [];
  const listed: Array<ListedAsset> = [];

  if (allow === undefined) {
    return { issues, listed };
  }

  if (!Array.isArray(allow)) {
    issues.push(assetsIssue([...ASSETS_PATH], allow, "must be an array of strings", "field-type"));

    return { issues, listed };
  }

  const list: ReadonlyArray<unknown> = allow;

  for (const [index, entry] of list.entries()) {
    const path = [...ASSETS_PATH, index];

    if (typeof entry !== "string") {
      issues.push(assetsIssue(path, entry, "must be a string", "field-type"));

      continue;
    }

    const rel = relativeFile(entry);

    if (badPath(entry) || rel === ".") {
      issues.push(assetsIssue(path, entry, "must be a relative path without \"..\"", "path-invalid"));

      continue;
    }

    listed.push({ index, entry, path: rel });
  }

  return { issues, listed };
}

function derivedRules(manifest: PluginManifest, entries: ReadonlyArray<BuildEntry>, copies: ReadonlyArray<string>) {
  const rules: Array<AllowRule> = FIXED_FILES.map((file) => exact(file, "always allowed"));

  for (const { path, value } of manifestPaths(new Map(Object.entries(manifest)))) {
    if (!hasParentSegment(value)) {
      rules.push(subtree(relativeFile(value), label(path)));
    }
  }

  for (const entry of entries) {
    rules.push(exact(entry.output, "a build output"));

    if (entry.kind === "bundle") {
      rules.push(subtree(posix.dirname(entry.output), "a build output"));
    }
  }

  const modDirs = new Set(entries.flatMap((entry) => entry.kind === "mod" ? [posix.dirname(entry.output)] : []));

  rules.push({
    reason: "a build output",
    test: (file) => file.endsWith(".js") && modDirs.has(posix.dirname(file)),
  });

  for (const copy of copies) {
    rules.push(exact(relativeFile(copy), "a copied file"));
  }

  return rules;
}

const holdsSkill = (dirents: ReadonlyArray<Dirent>) =>
  dirents.some((dirent) => dirent.isFile() && dirent.name === "SKILL.md");

async function folderSkillRules(root: string, folder: string, reason: string): Promise<ReadonlyArray<AllowRule>> {
  const dirents = await readdir(join(root, folder), { withFileTypes: true });

  if (holdsSkill(dirents)) {
    return [exact(posix.join(folder, "SKILL.md"), reason)];
  }

  const folders = await Promise.all(
    dirents.filter((dirent) => dirent.isDirectory()).map(async ({ name }) =>
      holdsSkill(await readdir(join(root, folder, name), { withFileTypes: true }))
        ? [subtree(posix.join(folder, name), reason)]
        : []
    ),
  );

  return folders.flat();
}

async function skillRules(root: string, manifest: PluginManifest): Promise<ReadonlyArray<AllowRule>> {
  const named = manifestPaths(new Map(Object.entries(manifest))).find(({ field, value }) =>
    field === "skills" && !hasParentSegment(value) && relativeFile(value) === "."
  );
  const dirents = await readdir(root, { withFileTypes: true });
  const skills = dirents.find((dirent) => dirent.name === "skills");
  const rules: Array<AllowRule> = [];

  if (named !== undefined) {
    rules.push(...await folderSkillRules(root, "", label(named.path)));
  }

  if (skills?.isDirectory()) {
    rules.push(...await folderSkillRules(root, "skills", "the default skills folder"));
  }

  if (manifest.skills === undefined && skills === undefined && holdsSkill(dirents)) {
    rules.push(exact("SKILL.md", "the default root skill"));
  }

  return rules;
}

const byFile = (a: Issue, b: Issue) => {
  const left = a.file ?? "";
  const right = b.file ?? "";

  if (left < right) {
    return -1;
  }

  return left > right ? 1 : 0;
};

const notNamed = (rel: string) =>
  err(
    "file-stray",
    `${show(rel)} is not named by the manifest, a copied file, a build output or pluginBuild.assets`,
    rel,
  );

async function checkStray(
  outDir: string,
  manifest: PluginManifest,
  entries: ReadonlyArray<BuildEntry>,
  stray: StrayInput,
) {
  const { issues: listIssues, listed } = readAllowList(stray.allow);

  const root = resolve(outDir);

  const linkedRoot = (await lstat(root)).isSymbolicLink();

  const derived = [
    ...derivedRules(manifest, entries, stray.copies),
    ...(linkedRoot ? [] : await skillRules(root, manifest)),
  ];

  const redundant: Array<Issue> = [];

  for (const { index, entry, path } of listed) {
    if (forbidden(path) !== undefined) {
      continue;
    }

    const covering = derived.find((rule) => rule.test(path));

    if (covering !== undefined) {
      redundant.push({
        ...assetsIssue([...ASSETS_PATH, index], entry, `already allowed by ${covering.reason}`, "asset-redundant"),
        severity: "warning",
      });
    }
  }

  const head: Array<Issue> = [...listIssues, ...redundant];

  if (linkedRoot) {
    return [
      ...head,
      err("path-invalid", `outDir ${show(outDir)} is a symlink; the plugin output must be a real directory`, outDir),
    ];
  }

  const rules: Array<AllowRule> = [...derived, ...listed.map(({ path }) => subtree(path, "pluginBuild.assets"))];

  const found: Array<Issue> = [];

  const walk = async (dir: string): Promise<void> => {
    for (const dirent of await readdir(dir, { withFileTypes: true })) {
      const rel = relative(root, join(dir, dirent.name)).split(sep).join("/");

      if (dirent.isSymbolicLink()) {
        found.push(err("file-stray", `${show(rel)} is a symlink; symlinks are not allowed in the plugin`, rel));

        continue;
      }

      if (dirent.isDirectory()) {
        await walk(join(dir, dirent.name));

        continue;
      }

      if (!dirent.isFile()) {
        found.push(notNamed(rel));

        continue;
      }

      const reason = forbidden(rel);

      if (reason !== undefined) {
        if (!listed.some(({ path }) => path === rel)) {
          found.push(
            err(
              "file-stray",
              `${show(rel)} is ${reason}; the plugin may not ship it unless pluginBuild.assets names this exact file`,
              rel,
            ),
          );
        }

        continue;
      }

      if (!rules.some((rule) => rule.test(rel))) {
        found.push(notNamed(rel));
      }
    }
  };

  await walk(root);

  return [...head, ...found.toSorted(byFile)];
}

export async function validateLayout(input: LayoutInput): Promise<ReadonlyArray<Issue>> {
  const { outDir, manifest, entries = [], stray } = input;

  const root = await kindOf(outDir);

  if (root === undefined) {
    return [err("path-missing", `outDir ${show(outDir)} does not exist`, outDir)];
  }

  if (root === "file") {
    return [err("path-invalid", `outDir ${show(outDir)} must be a directory, found a file`, outDir)];
  }

  const requireFile = async (
    file: string,
    message = `${show(file)} is missing or not a file`,
  ) => (await kindOf(join(outDir, file))) === "file" ? undefined : err("path-missing", message, file);

  const checkPath = async (item: ManifestPath) => {
    const { path, value } = item;

    if (hasParentSegment(value)) {
      return undefined;
    }

    const file = relativeFile(value);

    const actual = await kindOf(join(outDir, file));

    const expected = expectedKind(item);

    if (actual === undefined) {
      return err("path-missing", `${label(path)} ${show(value)} does not exist`, file, path);
    }

    if (expected !== "either" && actual !== expected) {
      return err("path-invalid", `${label(path)} ${show(value)} must be a ${expected}, found a ${actual}`, file, path);
    }

    return undefined;
  };

  const built = entries.filter((entry) => entry.kind !== "bundle");
  const builds = (dir: string) => built.some((entry) => entry.output.startsWith(`${dir}/`));

  const checks = [
    requireFile(".claude-plugin/plugin.json"),
    ...manifestPaths(new Map(Object.entries(manifest))).map(checkPath),
    ...(builds(OUTPUT_DIRS.hooks) ? [requireFile("hooks/hooks.json")] : []),
    ...(builds(OUTPUT_DIRS.mcp) ? [requireFile(".mcp.json")] : []),
    ...entries.map((entry) =>
      requireFile(entry.output, `${show(entry.output)} built from ${show(entry.source)} is missing or not a file`)
    ),
  ];

  const issues = (await Promise.all(checks)).filter((issue) => issue !== undefined);

  if (stray === undefined) {
    return issues;
  }

  return [...issues, ...(await checkStray(outDir, manifest, entries, stray))];
}
