import type { PluginConfig } from "@kwitsch/claude-code-plugin-core";
import { MOD_NEVER_BUNDLE } from "@kwitsch/claude-code-plugin-core";
import { claudeCode, formatProblems, loadProject } from "@kwitsch/rolldown-plugin-claude-code";
import { readFile, rm } from "node:fs/promises";
import { extname, isAbsolute, posix, relative, resolve, sep } from "node:path";
import type { TsdownHooks, UserConfig } from "tsdown";
import { finalCheck } from "./final-check.js";

export interface PresetOptions extends PluginConfig {
  /** Project root containing package.json (default process.cwd()). */
  readonly root?: string;
  /** Plugin output root, relative to root (default "plugin"). Removed before the build. */
  readonly outDir?: string;
  /** Treat warnings as errors (default true). */
  readonly strict?: boolean;
  /** Run `claude plugin validate --strict` after the build (default "auto": only when claude is on PATH). */
  readonly validate?: boolean | "auto";
  /** Extra tsdown options applied to every config before the generated fields. */
  readonly overrides?: Partial<UserConfig>;
  /** Split each mod into chunks of its own folder that each stay below the mod size limit (default false). */
  readonly modSplit?: boolean;
}

const SHEBANG = "#!/usr/bin/env node";

export async function pluginConfig(options: PresetOptions = {}): Promise<Array<UserConfig>> {
  const { outDir = "plugin", strict = true, validate = "auto", overrides = {}, modSplit = false, ...projectOptions } =
    options;

  const project = await loadProject(projectOptions);

  if (project.entries.length === 0) {
    throw new Error(
      formatProblems([
        "error  the project defines no mod, command scripts, MCP servers, bin scripts, skill scripts or bundles; nothing to build",
      ]),
    );
  }

  const out = resolve(project.root, outDir);

  // WARNING: do not use `project.files`, it omits missing or unreadable sources and `rm` would delete their folder.
  const fileSources = Object.values(projectOptions.files ?? {}).filter((source) => typeof source === "string");

  const protectedPaths = [
    project.root,
    ...project.entries.map((entry) => entry.sourcePath),
    ...fileSources.map((source) => resolve(project.root, source)),
  ];

  const contains = (path: string) => {
    const rel = relative(out, path);

    return !(rel === ".." || rel.startsWith(`..${sep}`) || isAbsolute(rel));
  };

  if (protectedPaths.some(contains)) {
    throw new Error(formatProblems([`error  outDir "${outDir}" must not contain the project root or its sources`]));
  }

  await rm(out, { recursive: true, force: true });

  const banners = await Promise.all(project.entries.map(async (entry) => {
    if (entry.kind !== "script") {
      return undefined;
    }

    const source = await readFile(entry.sourcePath, "utf8").catch(() => "");

    return source.startsWith("#!") ? undefined : SHEBANG;
  }));

  let done = 0;

  const hooks: Partial<TsdownHooks> = {
    "build:done": async ({ options: resolved }) => {
      done += 1;

      if (done === project.entries.length) {
        await finalCheck(project, { outDir: out, strict, validate }, resolved.logger);
      }
    },
  };

  return project.entries.map((entry, i) => {
    const mod = entry.kind === "mod";

    const config: UserConfig = {
      nodeProtocol: true,
      ...overrides,
      entry: { [entry.output.slice(0, -extname(entry.output).length)]: entry.sourcePath },
      outExtensions: () => ({ js: mod ? ".js" : ".mjs" }),
      minify: mod ? { compress: true, mangle: false } : true,
      banner: banners[i],
      deps: {
        neverBundle: mod ? MOD_NEVER_BUNDLE.map((name) => new RegExp(`^${name}(/|$)`)) : [],
        alwaysBundle: [/./],
      },
      plugins: [
        claudeCode({
          ...projectOptions,
          root: project.root,
          emitMetadata: i === 0,
          strict,
          output: entry.output,
          modSplit: mod && modSplit,
        }),
      ],
      format: "esm",
      platform: "node",
      target: "node26",
      outDir: out,
      cwd: project.root,
      clean: false,
      dts: false,
      sourcemap: false,
      hooks,
    };

    if (entry.kind === "bundle") {
      config.outputOptions = async (options, format, context) => {
        const user = typeof overrides.outputOptions === "function"
          ? await overrides.outputOptions(options, format, context)
          : { ...options, ...overrides.outputOptions };

        return {
          ...user,
          chunkFileNames: `${posix.dirname(entry.output)}/[name]-[hash].mjs`,
          comments: false,
        };
      };
    }

    return config;
  });
}
