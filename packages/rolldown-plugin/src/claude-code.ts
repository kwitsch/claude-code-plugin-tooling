import type { FileCopy, Issue } from "@kwitsch/claude-code-plugin-core";
import { checkModSandbox, isRelativeSpecifier, validateLayout } from "@kwitsch/claude-code-plugin-core";
import { chmod, copyFile, mkdir, stat } from "node:fs/promises";
import { builtinModules } from "node:module";
import { dirname, extname, join, posix, resolve, sep } from "node:path";
import type { OutputChunk, Plugin, PluginContext } from "rolldown";
import type { LoadedProject, ProjectOptions, ResolvedEntry } from "./load-project.js";
import { loadProject } from "./load-project.js";

export interface ClaudeCodeOptions extends ProjectOptions {
  /** Emit plugin.json, hooks.json and .mcp.json, copy assets and validate the layout (default true). */
  readonly emitMetadata?: boolean;
  /** Treat warnings as errors (default false). */
  readonly strict?: boolean;
  /** Output path of the entry this build produces (the preset sets it); without it the entry is derived from the input. */
  readonly output?: string;
  /** Split a mod into chunks of its own folder that each stay below the mod size limit (default false). */
  readonly modSplit?: boolean;
}

const MOD_CHUNK_MAX_SIZE = 60_000;

export function formatProblems(lines: ReadonlyArray<string>): string {
  const count = `${lines.length} ${lines.length === 1 ? "problem" : "problems"}`;

  return `[claude-code] ${count}\n${lines.map((line) => `  ${line}`).join("\n")}`;
}

export const issueLine = (issue: Issue, codeWidth: number): string =>
  `${issue.severity.padEnd(7)}  ${issue.code.padEnd(codeWidth)}  ${
    issue.file ? `${issue.file}: ` : ""
  }${issue.message}`;

function report(ctx: PluginContext, issues: ReadonlyArray<Issue>, strict: boolean) {
  if (!strict) {
    for (const issue of issues) {
      if (issue.severity === "warning") {
        ctx.warn(issueLine(issue, issue.code.length));
      }
    }
  }

  const fatal = strict ? issues : issues.filter((issue) => issue.severity === "error");

  if (fatal.length > 0) {
    const width = Math.max(...fatal.map((issue) => issue.code.length));

    ctx.error(formatProblems(fatal.map((issue) => issueLine(issue, width))));
  }
}

function relativeSpecifier(from: string, to: string) {
  const rel = posix.relative(posix.dirname(from), to);

  return rel.startsWith("../") ? rel : `./${rel}`;
}

function notAllowed(id: string, allowed: string) {
  const hint = builtinModules.includes(id)
    ? `; "${id}" is a Node builtin, import "node:${id}" instead (tsdown option nodeProtocol: true rewrites bundled dependencies)`
    : "";

  return `import "${id}" is not allowed; ${allowed} may stay external${hint}`;
}

function checkBundle(
  chunks: ReadonlyArray<OutputChunk>,
  main: OutputChunk,
  entry: ResolvedEntry,
  format: string,
) {
  const problems: Array<string> = [];

  const line = (fileName: string, text: string) => {
    problems.push(`error  ${fileName}: ${text}`);
  };

  const dir = posix.dirname(entry.output);
  const own = new Set(chunks.flatMap((chunk) => (chunk.fileName.startsWith(`${dir}/`) ? [chunk.fileName] : [])));

  if (main.fileName !== entry.output) {
    line(main.fileName, `file name must be "${entry.output}"`);
  }

  if (format !== "es") {
    line(main.fileName, `output.format must be "es", got "${format}"`);
  }

  for (const chunk of chunks) {
    if (!chunk.fileName.startsWith(`${dir}/`) || !chunk.fileName.endsWith(".mjs")) {
      line(chunk.fileName, `chunk must lie in "${dir}/" and end in ".mjs"`);
    }

    for (const id of [...chunk.imports, ...chunk.dynamicImports]) {
      if (!id.startsWith("node:") && !own.has(id)) {
        line(chunk.fileName, notAllowed(id, "only node:* and chunks of this bundle"));
      }
    }

    if (chunk.code.startsWith("#!")) {
      line(chunk.fileName, "a bundle must not start with a shebang");
    }
  }

  return problems;
}

function checkSplitMod(chunks: ReadonlyArray<OutputChunk>, entry: ResolvedEntry) {
  const problems: Array<string> = [];

  const line = (fileName: string, text: string) => {
    problems.push(`error  ${fileName}: ${text}`);
  };

  const dir = posix.dirname(entry.output);
  const own = new Set(chunks.map((chunk) => chunk.fileName));
  const entryCount = chunks.filter((chunk) => chunk.isEntry).length;

  if (entryCount !== 1) {
    line(entry.output, `split mod has ${entryCount} entry chunks; expected exactly one`);
  }

  for (const chunk of chunks) {
    if (chunk.isEntry && (chunk.facadeModuleId === null || resolve(chunk.facadeModuleId) !== entry.sourcePath)) {
      line(chunk.fileName, "an extra entry chunk is not allowed; a split mod has exactly one entry");
    }

    if (!chunk.fileName.startsWith(`${dir}/`) || !chunk.fileName.endsWith(".js")) {
      line(chunk.fileName, `chunk must lie in "${dir}/" and end in ".js"`);
    }

    for (const id of [...chunk.imports, ...chunk.dynamicImports]) {
      if (!own.has(id) && isRelativeSpecifier(id)) {
        line(chunk.fileName, `import "${id}" is not allowed; a mod must not import a bundle or another file`);
      }
    }
  }

  return problems;
}

function checkChunk(
  chunks: ReadonlyArray<OutputChunk>,
  entries: ReadonlyArray<ResolvedEntry>,
  format: string,
  modSplit: boolean,
) {
  const problems: Array<string> = [];
  const chunk = chunks.find((candidate) => candidate.isEntry) ?? chunks[0];

  if (chunk === undefined) {
    return { problems: [`error  bundle: bundle has 0 chunks; expected exactly one`], entry: undefined };
  }

  const line = (text: string) => {
    problems.push(`error  ${chunk.fileName}: ${text}`);
  };

  const id = chunk.facadeModuleId && resolve(chunk.facadeModuleId);
  const bySource = entries.filter((candidate) => candidate.sourcePath === id);
  const entry = bySource.find((candidate) => candidate.output === chunk.fileName) ?? bySource[0];

  if (entry?.kind === "bundle") {
    return { problems: checkBundle(chunks, chunk, entry, format), entry };
  }

  if (chunks.length !== 1 && !(modSplit && entry?.kind === "mod")) {
    line(`bundle has ${chunks.length} chunks; expected exactly one`);
  }

  if (entry === undefined) {
    line(`input "${chunk.facadeModuleId}" is not an entry of the hooks template`);

    return { problems, entry };
  }

  if (chunk.fileName !== entry.output) {
    line(`file name must be "${entry.output}"`);
  }

  if (format !== "es") {
    line(`output.format must be "es", got "${format}"`);
  }

  if (modSplit && entry.kind === "mod") {
    problems.push(...checkSplitMod(chunks, entry));

    return { problems, entry };
  }

  const bundleImports = entry.kind === "script"
    ? entries.flatMap((candidate) =>
      candidate.kind === "bundle" ? [relativeSpecifier(entry.output, candidate.output)] : []
    )
    : [];

  const allowed = bundleImports.length > 0 ? "only node:* and bundle entries" : "only node:*";

  for (const id of [...chunk.imports, ...chunk.dynamicImports]) {
    if (entry.kind === "mod") {
      if (isRelativeSpecifier(id)) {
        line(`import "${id}" is not allowed; a mod must not import a bundle or another file`);
      }
    } else if (!id.startsWith("node:") && !bundleImports.includes(id)) {
      line(notAllowed(id, allowed));
    }
  }

  if (entry.kind === "script" && !chunk.code.startsWith("#!")) {
    line("a script must start with a shebang");
  }

  return { problems, entry };
}

function ownEntry(
  loaded: LoadedProject,
  input: ReadonlyArray<string> | Readonly<Record<string, string>>,
) {
  for (const [name, path] of Object.entries(input)) {
    const sourcePath = resolve(loaded.root, path);
    const bySource = loaded.entries.filter((candidate) => candidate.sourcePath === sourcePath);

    const match = bySource.find((candidate) => candidate.output.slice(0, -extname(candidate.output).length) === name)
      ?? bySource[0];

    if (match !== undefined) {
      return match;
    }
  }

  return undefined;
}

async function copyInto(outDir: string, pairs: ReadonlyArray<FileCopy>, mode?: number) {
  await Promise.all(pairs.map(async ({ source, output }) => {
    const target = join(outDir, output);

    await mkdir(dirname(target), { recursive: true });

    await copyFile(source, target);

    await chmod(target, mode ?? (await stat(source)).mode);
  }));
}

export function claudeCode(options: ClaudeCodeOptions = {}): Plugin {
  const emitMetadata = options.emitMetadata ?? true;
  const strict = options.strict ?? false;
  let project: LoadedProject | undefined;
  let entry: ResolvedEntry | undefined;
  let own: ResolvedEntry | undefined;
  let bundles: ReadonlyArray<ResolvedEntry> = [];

  const mod = () => (own?.kind === "mod" ? own : undefined);

  return {
    name: "claude-code",

    outputOptions(outputOptions) {
      if (!options.modSplit) {
        return null;
      }

      const fallback = outputOptions.chunkFileNames;

      return {
        ...outputOptions,
        strictExecutionOrder: outputOptions.strictExecutionOrder ?? true,
        codeSplitting: {
          groups: [{
            debugName: "mod-part",
            name: () => {
              const from = mod();

              return from === undefined ? null : `${posix.basename(from.output, ".js")}-part`;
            },
            test: (id) => {
              const from = mod();

              return from !== undefined && resolve(id) !== from.sourcePath;
            },
            maxSize: MOD_CHUNK_MAX_SIZE,
          }],
        },
        chunkFileNames: (chunk) => {
          const from = mod();

          if (from !== undefined) {
            return `${posix.dirname(from.output)}/[name]-[hash].js`;
          }

          return typeof fallback === "function" ? fallback(chunk) : fallback ?? "[name]-[hash].js";
        },
      };
    },

    async buildStart(inputOptions) {
      const loaded = await loadProject(options);

      project = loaded;

      entry = undefined;

      own = options.output === undefined
        ? ownEntry(loaded, inputOptions.input)
        : loaded.entries.find((candidate) => candidate.output === options.output);

      bundles = loaded.entries.filter((candidate) => candidate.kind === "bundle");

      this.addWatchFile(join(loaded.root, "package.json"));

      this.addWatchFile(loaded.assetsDir);

      if (options.hooksTemplate !== undefined) {
        this.addWatchFile(resolve(loaded.root, options.hooksTemplate));
      }

      if (options.mcpTemplate !== undefined) {
        this.addWatchFile(resolve(loaded.root, options.mcpTemplate));
      }

      for (const asset of loaded.assets) {
        this.addWatchFile(join(loaded.assetsDir, asset));
      }

      for (const file of loaded.files) {
        this.addWatchFile(file.source);
      }

      report(this, loaded.issues, strict);
    },

    async resolveId(source, importer) {
      const from = own;

      if (importer === undefined || from === undefined || from.kind === "bundle" || bundles.length === 0) {
        return null;
      }

      const resolved = await this.resolve(source, importer, { skipSelf: true });

      if (!resolved || resolved.external) {
        return null;
      }

      const id = resolve(resolved.id);
      const bundle = bundles.find((candidate) => candidate.sourcePath === id);

      if (bundle !== undefined) {
        return { id: relativeSpecifier(from.output, bundle.output), external: true };
      }

      const inside = id.includes(`${sep}node_modules${sep}`) ? undefined : bundles.find((candidate) => {
        const folder = dirname(candidate.sourcePath);

        return folder !== project?.root && id.startsWith(folder + sep)
          && !project?.entries.some((other) => other.kind !== "bundle" && other.sourcePath.startsWith(folder + sep));
      });

      if (inside !== undefined) {
        this.error(formatProblems([
          `error  ${importer}: import "${source}" points into bundle folder of "${inside.source}"; import "${inside.source}" instead`,
        ]));
      }

      return null;
    },

    generateBundle(outputOptions, bundle) {
      const loaded = project;

      if (loaded === undefined) {
        return;
      }

      if (!outputOptions.dir) {
        this.error(formatProblems(["error  output.dir is required (output.file is not supported)"]));
      }

      if (loaded.entries.length > 0) {
        const chunks = Object.values(bundle).filter((output): output is OutputChunk => output.type === "chunk");
        const split = options.modSplit ?? false;
        const result = checkChunk(chunks, loaded.entries, outputOptions.format, split);
        const problems = [...result.problems];

        if (result.entry?.kind === "mod") {
          const issues = chunks.flatMap((chunk) =>
            checkModSandbox(chunk.code, chunk.fileName).filter(
              (issue) => !(split && !chunk.isEntry && issue.rule === "register"),
            )
          );

          const width = Math.max(0, ...issues.map((issue) => issue.code.length));

          problems.push(...issues.map((issue) => issueLine(issue, width)));
        }

        if (problems.length > 0) {
          this.error(formatProblems(problems));
        }

        entry = result.entry;
      }

      if (!emitMetadata) {
        return;
      }

      const files: Array<[string, object | undefined]> = [
        [".claude-plugin/plugin.json", loaded.manifest],
        ["hooks/hooks.json", loaded.hooksJson],
        [".mcp.json", loaded.mcpJson],
      ];

      for (const [fileName, value] of files) {
        if (value !== undefined) {
          this.emitFile({ type: "asset", fileName, source: `${JSON.stringify(value, null, 2)}\n` });
        }
      }
    },

    async writeBundle(outputOptions) {
      const loaded = project;

      if (!emitMetadata || loaded === undefined || !outputOptions.dir) {
        return;
      }

      const outDir = resolve(outputOptions.dir);

      await Promise.all([
        copyInto(outDir, loaded.assets.map((asset) => ({ source: join(loaded.assetsDir, asset), output: asset }))),
        copyInto(outDir, loaded.files, 0o644),
      ]);

      if (loaded.manifest === undefined) {
        return;
      }

      const issues = await validateLayout({ outDir, manifest: loaded.manifest, entries: entry ? [entry] : [] });

      report(this, issues, strict);
    },
  };
}
