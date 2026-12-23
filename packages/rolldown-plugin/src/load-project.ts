import type {
  BuildEntry,
  FileCopy,
  Issue,
  PackageJson,
  PluginConfig,
  PluginManifest,
} from "@kwitsch/claude-code-plugin-core";
import {
  bundleEntries,
  checkHookTypesPath,
  pluginManifest,
  renderHookInputTypes,
  renderHooksTemplate,
  renderMcpTemplate,
  scriptEntries,
  validateManifest,
} from "@kwitsch/claude-code-plugin-core";
import { access, readdir, readFile, stat } from "node:fs/promises";
import { dirname, join, posix, relative, resolve, sep } from "node:path";

export interface ProjectOptions extends PluginConfig {
  readonly root?: string;
}

export interface ResolvedEntry extends BuildEntry {
  readonly sourcePath: string;
}

export interface LoadedProject {
  readonly manifest: PluginManifest | undefined;
  readonly hooksJson: object | undefined;
  readonly mcpJson: object | undefined;
  readonly entries: ReadonlyArray<ResolvedEntry>;
  readonly root: string;
  readonly assetsDir: string;
  readonly assets: ReadonlyArray<string>;
  /** Single files to copy; source is absolute. */
  readonly files: ReadonlyArray<FileCopy>;
  readonly issues: ReadonlyArray<Issue>;
}

const isErrno = (error: unknown, code: string) => error instanceof Error && "code" in error && error.code === code;

const UNUSABLE_PATH_CODES: ReadonlySet<unknown> = new Set([
  "ENOENT",
  "ENOTDIR",
  "EISDIR",
  "ENAMETOOLONG",
  "ELOOP",
  "ERR_INVALID_ARG_VALUE",
]);

const isUnusablePath = (error: unknown) =>
  error instanceof Error && "code" in error && UNUSABLE_PATH_CODES.has(error.code);

const messageOf = (error: unknown) => (error instanceof Error ? error.message : String(error));

const withFile = (issues: ReadonlyArray<Issue>, file: string) => issues.map((issue) => ({ ...issue, file }));

type TemplateLabel = "hooks template" | "mcp template";

async function parseTemplate(
  file: string,
  path: string,
  label: TemplateLabel,
  issues: Array<Issue>,
) {
  let text: string;

  try {
    text = await readFile(path, "utf8");
  } catch (error) {
    if (!isUnusablePath(error)) {
      throw error;
    }

    const reason = isErrno(error, "ENOENT") ? "not found" : "not found or not a file";

    issues.push({ severity: "error", code: "path-missing", message: `${label} "${file}" ${reason}`, file });

    return undefined;
  }

  try {
    return JSON.parse(text) as unknown;
  } catch (error) {
    issues.push({
      severity: "error",
      code: "template-invalid",
      message: `${label} is not valid JSON: ${messageOf(error)}`,
      file,
    });

    return undefined;
  }
}

async function reportMissing(
  entries: ReadonlyArray<ResolvedEntry>,
  issues: Array<Issue>,
  file?: string,
) {
  const missing = await Promise.all(
    entries.map((entry) => access(entry.sourcePath).then(() => false, () => true)),
  );

  entries.forEach((entry, i) => {
    if (missing[i]) {
      const issue: Issue = {
        severity: "error",
        code: "path-missing",
        message: `${entry.kind} "${entry.source}" not found`,
      };

      issues.push(file === undefined ? issue : { ...issue, file });
    }
  });
}

async function loadTemplate<
  T extends { readonly entries: ReadonlyArray<BuildEntry>; readonly issues: ReadonlyArray<Issue> },
>(
  root: string,
  file: string,
  label: TemplateLabel,
  render: (template: unknown) => T,
  issues: Array<Issue>,
  entries: Array<ResolvedEntry>,
) {
  const templatePath = resolve(root, file);

  const template = await parseTemplate(file, templatePath, label, issues);

  if (template === undefined) {
    return undefined;
  }

  const rendered = render(template);

  issues.push(...withFile(rendered.issues, file));

  const resolved = rendered.entries.map((entry) => ({
    ...entry,
    sourcePath: resolve(dirname(templatePath), entry.source),
  }));

  await reportMissing(resolved, issues, file);

  entries.push(...resolved);

  return { ...rendered, template };
}

async function checkHookTypes(
  templatePath: string,
  file: string,
  hookTypes: string,
  source: string,
  issues: Array<Issue>,
) {
  const dir = dirname(templatePath);
  const target = resolve(dir, hookTypes);
  const [invalid] = checkHookTypesPath(dir, hookTypes).issues;

  if (invalid) {
    issues.push({ ...invalid, file });

    return;
  }

  let text: string;

  try {
    text = await readFile(target, "utf8");
  } catch (error) {
    if (!isUnusablePath(error)) {
      throw error;
    }

    issues.push({
      severity: "error",
      code: "hook-types-stale",
      message: `hook types file "${hookTypes}" not found; run claude-code-hook-types`,
      path: ["hookTypes"],
      file,
    });

    return;
  }

  if (text.replaceAll("\r\n", "\n") !== source) {
    issues.push({
      severity: "error",
      code: "hook-types-stale",
      message: `hook types file "${hookTypes}" is stale; run claude-code-hook-types`,
      path: ["hookTypes"],
      file,
    });
  }
}

const isPackageJson = (value: unknown): value is PackageJson =>
  typeof value === "object" && value !== null && !Array.isArray(value);

export async function loadProject(options: ProjectOptions = {}): Promise<LoadedProject> {
  const root = resolve(options.root ?? process.cwd());

  const packagePath = join(root, "package.json");
  let pkg: PackageJson;

  try {
    const parsed: unknown = JSON.parse(await readFile(packagePath, "utf8"));

    if (!isPackageJson(parsed)) {
      throw new TypeError("not a JSON object");
    }

    pkg = parsed;
  } catch (error) {
    throw new Error(`cannot read ${packagePath}: ${messageOf(error)}`, { cause: error });
  }

  const mapped = pluginManifest(pkg, options.manifest);
  const manifest = mapped.manifest;

  const issues: Array<Issue> = withFile(
    [...mapped.issues, ...(manifest === undefined ? [] : validateManifest(manifest))],
    "package.json",
  );

  const entries: Array<ResolvedEntry> = [];
  let hooksJson: object | undefined;

  if (options.hooksTemplate !== undefined) {
    const rendered = await loadTemplate(
      root,
      options.hooksTemplate,
      "hooks template",
      renderHooksTemplate,
      issues,
      entries,
    );

    hooksJson = rendered?.hooksJson;

    if (rendered?.hookTypes !== undefined) {
      const types = renderHookInputTypes(rendered.template);

      issues.push(...withFile(types.issues, options.hooksTemplate));

      if (!types.issues.some((issue) => issue.severity === "error")) {
        await checkHookTypes(
          resolve(root, options.hooksTemplate),
          options.hooksTemplate,
          rendered.hookTypes,
          types.source,
          issues,
        );
      }
    }
  }

  let mcpJson: object | undefined;

  if (options.mcpTemplate !== undefined) {
    mcpJson = (await loadTemplate(root, options.mcpTemplate, "mcp template", renderMcpTemplate, issues, entries))
      ?.mcpJson;
  }

  const scripts = scriptEntries(options);

  issues.push(...scripts.issues);

  const modPath = entries.find((entry) => entry.kind === "mod")?.sourcePath;

  const scriptResolved = scripts.entries
    .map((entry) => ({ ...entry, sourcePath: resolve(root, entry.source) }))
    .filter((entry) => {
      if (entry.sourcePath !== modPath) {
        return true;
      }

      issues.push({
        severity: "error",
        code: "entry-conflict",
        message: `${entry.kind} "${entry.source}" is already the mod`,
      });

      return false;
    });

  await reportMissing(scriptResolved, issues);

  entries.push(...scriptResolved);

  const bundles = bundleEntries(options);

  issues.push(...bundles.issues);

  const bundleResolved = bundles.entries
    .map((entry) => ({ ...entry, sourcePath: resolve(root, entry.source) }))
    .filter((entry) => {
      const other = entries.find((candidate) => candidate.sourcePath === entry.sourcePath);

      if (other === undefined) {
        return true;
      }

      issues.push({
        severity: "error",
        code: "entry-conflict",
        message: `bundle "${entry.source}" is already the ${other.kind} "${other.source}"`,
      });

      return false;
    });

  await reportMissing(bundleResolved, issues);

  const bundleDirs = bundleResolved.map((entry) => posix.dirname(entry.output));
  const inBundle = (rel: string) => bundleDirs.find((dir) => rel.startsWith(`${dir}/`));

  for (const entry of entries) {
    const dir = inBundle(entry.output);

    if (dir !== undefined) {
      issues.push({
        severity: "error",
        code: "entry-conflict",
        message: `${entry.kind} output "${entry.output}" lies in bundle folder "${dir}"`,
      });
    }
  }

  entries.push(...bundleResolved);

  const assetsLabel = options.assets ?? "assets";
  const assetsDir = resolve(root, assetsLabel);

  const assetsState = await stat(assetsDir).then(
    (info) => (info.isDirectory() ? "folder" : "unusable"),
    (error: unknown) => {
      if (!isUnusablePath(error)) {
        throw error;
      }

      return isErrno(error, "ENOENT") ? "missing" : "unusable";
    },
  );

  if (assetsState === "unusable" || (assetsState === "missing" && options.assets !== undefined)) {
    issues.push({
      severity: "error",
      code: "path-missing",
      message: `assets folder "${assetsLabel}" not found${assetsState === "missing" ? "" : " or not a folder"}`,
      file: assetsLabel,
    });
  }

  const dirents = assetsState === "folder" ? await readdir(assetsDir, { recursive: true, withFileTypes: true }) : [];

  const assets: Array<string> = [];

  for (const dirent of dirents) {
    const rel = relative(assetsDir, join(dirent.parentPath, dirent.name)).split(sep).join("/");

    if (dirent.isSymbolicLink()) {
      issues.push({
        severity: "warning",
        code: "path-invalid",
        message: `symlink "${rel}" is not copied`,
        file: `${assetsLabel}/${rel}`,
      });
    } else if (dirent.isFile()) {
      assets.push(rel);
    }
  }

  assets.sort();

  const skillFiles = new Map<string, Array<string>>();

  for (const entry of scripts.entries) {
    const [dir, skill, file] = entry.output.split("/");

    if (dir === "skills" && skill !== undefined && file !== undefined) {
      skillFiles.set(skill, [...(skillFiles.get(skill) ?? []), file]);
    }
  }

  for (const [skill, files] of skillFiles) {
    const rel = `skills/${skill}/SKILL.md`;
    const file = `${assetsLabel}/${rel}`;

    if (!assets.includes(rel)) {
      issues.push({ severity: "error", code: "path-missing", message: `SKILL.md of skill "${skill}" not found`, file });

      continue;
    }

    const text = await readFile(join(assetsDir, rel), "utf8");

    for (const name of files) {
      if (!text.includes(name)) {
        issues.push({ severity: "warning", code: "entry-unused", message: `"${name}" is not named in SKILL.md`, file });
      }
    }
  }

  const generated = new Set([
    ".claude-plugin/plugin.json",
    ...(hooksJson === undefined ? [] : ["hooks/hooks.json"]),
    ...(mcpJson === undefined ? [] : [".mcp.json"]),
    ...entries.map((entry) => entry.output),
  ]);

  const files: Array<FileCopy> = [];

  for (const copy of bundles.files) {
    const source = resolve(root, copy.source);

    const isFile = await stat(source).then(
      (info) => info.isFile(),
      (error: unknown) => {
        if (isUnusablePath(error)) {
          return false;
        }

        throw error;
      },
    );

    if (!isFile) {
      issues.push({
        severity: "error",
        code: "path-missing",
        message: `file "${copy.source}" for "${copy.output}" not found or not a file`,
      });
    } else if (generated.has(copy.output)) {
      issues.push({
        severity: "error",
        code: "entry-conflict",
        message: `file "${copy.output}" collides with a generated file`,
      });
    } else {
      files.push({ source, output: copy.output });

      generated.add(copy.output);
    }
  }

  for (const rel of assets) {
    const dir = inBundle(rel);

    if (generated.has(rel) || dir !== undefined) {
      issues.push({
        severity: "error",
        code: "entry-conflict",
        message: dir === undefined
          ? `asset "${rel}" collides with a generated file`
          : `asset "${rel}" lies in bundle folder "${dir}"`,
        file: `${assetsLabel}/${rel}`,
      });
    }
  }

  return { manifest, hooksJson, mcpJson, entries, root, assetsDir, assets, files, issues };
}
