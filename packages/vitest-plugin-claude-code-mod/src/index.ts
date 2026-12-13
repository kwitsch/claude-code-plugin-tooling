/* oxlint-disable quality/no-unsafe-dictionary-type -- `userConfig` values are arbitrary JSON the mod author declares; the plugin only checks that they serialise */
import type { ModRule, PackageJson } from "@kwitsch/claude-code-plugin-core";
import { bundlesModImport, checkMod, isRelativeSpecifier, pluginManifest } from "@kwitsch/claude-code-plugin-core";
import { existsSync, realpathSync } from "node:fs";
import { readFile, stat } from "node:fs/promises";
import { dirname, isAbsolute, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { isDeepStrictEqual } from "node:util";
import type { Environment, Plugin, UserConfig } from "vite";
import type {} from "vitest/config";
import { builtModules } from "./built-mod.js";
import { inlinePattern } from "./inline-pattern.js";
import type { ProvidedOptions } from "./provided.js";
import { PROVIDED_KEY } from "./provided.js";

export type { ProvidedOptions } from "./provided.js";

/** Options of `claudeCodeMod`; all values must be JSON-serializable, since they cross to the test workers. */
export interface ClaudeCodeModOptions {
  /** The mod's module (or modules, loaded in order as one plugin), relative to the Vite root or absolute. */
  readonly mod: string | ReadonlyArray<string>;
  /** The `options` every `register(on, options)` gets, merged over the package.json `userConfig` defaults. */
  readonly userConfig?: Readonly<Record<string, unknown>>;
  /** The `userConfig` entries (`type`, `default`, `min`, `max`, `required`, ...) of a project that does not declare them in package.json, for example through the `manifest` option of the Rolldown plugin or the tsdown preset; merged over the package.json entries per key. A test's `options` are checked against them, and their `default` values start the `options`. */
  readonly declared?: Readonly<Record<string, unknown>>;
  /** Maps the `claude-code/testing` import to this package's kit and the `claude-code` import to its state helpers (`atom`, `derive`, `memberOf`, `read`, `update`) (default true). */
  readonly alias?: boolean;
  /** Checks the mod's modules against the Claude Code mod sandbox (default true); `false`, or `false` for a single rule, reports violations as warnings instead of failing the run. */
  readonly strictSandbox?:
    | boolean
    | Readonly<Partial<Record<"imports" | "computedImport" | "globals" | "timers" | "size", boolean>>>;
  /** Reports, with file and line, every `expect` matcher of `claude-code/testing` that is not among the ones the official kit documents, and every inline plugin `register` that uses a variable of the test file (default false); `true` warns, `"error"` fails the test. See the README section "Portable mode". */
  readonly portable?: boolean | "error";
}

interface HookContext {
  readonly environment: Environment;
  readonly warn: (message: string) => void;
}

const TESTING_ENTRY = fileURLToPath(
  new URL(import.meta.url.endsWith(".ts") ? "./testing/index.ts" : "./testing.mjs", import.meta.url),
);

const ATOMS_ENTRY = fileURLToPath(
  new URL(import.meta.url.endsWith(".ts") ? "./testing/atoms.ts" : "./atoms.mjs", import.meta.url),
);

const SANDBOX_RULES = ["imports", "computedImport", "globals", "timers", "size"] as const;

const OVERSIZED = "source is longer than ";

const SANDBOX_CHECK = {
  rules: { fileName: false, register: false, globals: true, timers: true },
  allowImport: bundlesModImport,
} as const;

const isSandboxRule = (key: string): key is (typeof SANDBOX_RULES)[number] =>
  SANDBOX_RULES.some((rule) => rule === key);

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

const isPlainObject = (v: unknown): v is Record<string, unknown> =>
  isRecord(v) && Object.getPrototypeOf(v) === Object.prototype;

const isSerializable = (v: unknown) => {
  try {
    // oxlint-disable-next-line unicorn/prefer-structured-clone -- the JSON round trip is the test: it rejects what JSON cannot carry (undefined, bigint, Date) and structuredClone accepts them
    return isDeepStrictEqual(JSON.parse(JSON.stringify(v)), v);
  } catch {
    return false;
  }
};

const SOURCE_FILE = /\.[cm]?[jt]sx?$/;

const messageOf = (error: unknown) => (error instanceof Error ? error.message : String(error));

const toKey = (id: string): string => {
  const path = id.split("?", 1)[0];

  const file = path.startsWith("file://")
    ? fileURLToPath(path)
    : path.replace(/^\/@fs\/(?=[A-Za-z]:)/, "").replace(/^\/@fs\//, "/");

  return file.replaceAll("\\", "/");
};

/**
 * The Vite plugin that runs `claude-code/testing` tests of a Claude Code mod under Vitest.
 *
 * @param options - The mod under test, its `userConfig`, whether to alias `claude-code/testing` and `claude-code` and how strictly to check the sandbox.
 * @returns The Vite plugin.
 */
export const claudeCodeMod: (options: ClaudeCodeModOptions) => Plugin = (options) => {
  const given: unknown = (options as { mod?: unknown }).mod;
  const list: Array<unknown> = Array.isArray(given) ? given : [given];

  if (list.length === 0 || !list.every((m) => typeof m === "string" && m !== "")) {
    throw new Error("claudeCodeMod: mod must be a non-empty string or array of strings");
  }

  const givenDeclared: unknown = options.declared;

  if (givenDeclared !== undefined && !(isPlainObject(givenDeclared) && isSerializable(givenDeclared))) {
    throw new Error(
      "claudeCodeMod: declared must be JSON-serializable (no functions, undefined, symbols, bigints or class instances)",
    );
  }

  const userConfig: unknown = options.userConfig;

  if (userConfig !== undefined && !(isPlainObject(userConfig) && isSerializable(userConfig))) {
    throw new Error(
      "claudeCodeMod: userConfig must be JSON-serializable (no functions, undefined, symbols, bigints or class instances)",
    );
  }

  const alias: unknown = options.alias;

  if (alias !== undefined && typeof alias !== "boolean") {
    throw new Error("claudeCodeMod: alias must be a boolean");
  }

  const portable: unknown = options.portable;

  if (portable !== undefined && typeof portable !== "boolean" && portable !== "error") {
    throw new Error("claudeCodeMod: portable must be a boolean or \"error\"");
  }

  const givenSandbox: unknown = options.strictSandbox;

  if (
    givenSandbox !== undefined
    && typeof givenSandbox !== "boolean"
    && !(isPlainObject(givenSandbox)
      && Object.entries(givenSandbox).every(([key, value]) => isSandboxRule(key) && typeof value === "boolean"))
  ) {
    throw new Error(
      "claudeCodeMod: strictSandbox must be a boolean or an object of boolean switches for imports, computedImport, globals, timers and size",
    );
  }

  const sandbox = options.strictSandbox;

  const isStrict = (rule: ModRule | "size"): boolean =>
    typeof sandbox === "object" ? !isSandboxRule(rule) || sandbox[rule] !== false : sandbox !== false;

  const graph = new Set<string>();
  const roots = new Set<string>();
  const edges = new Map<string, Set<string>>();
  let buildRoot = "";
  let built: ReadonlyArray<string> = [];
  let builtCheck: { readonly signature: string; readonly done: Promise<void> } | undefined;

  const check = (ctx: HookContext, code: string, path: string): void => {
    if (!SOURCE_FILE.test(path)) {
      return;
    }

    const failures: Array<string> = [];

    for (const issue of checkMod(code, path, SANDBOX_CHECK).issues) {
      const line = `${path}${issue.line === undefined ? "" : `:${issue.line}`}: ${issue.message}`;

      if (isStrict(issue.message.startsWith(OVERSIZED) ? "size" : issue.rule)) {
        failures.push(line);
      } else {
        ctx.warn(line);
      }
    }

    if (failures.length > 0) {
      throw new Error(`claudeCodeMod: the mod breaks the Claude Code sandbox:\n${failures.join("\n")}`);
    }
  };

  const checkBuilt = async (ctx: HookContext): Promise<void> => {
    built = await builtModules(buildRoot);

    if (built.length === 0) {
      builtCheck = undefined;

      return;
    }

    let loaded: ReadonlyArray<{ readonly file: string; readonly code: string; readonly stamp: number }>;

    try {
      loaded = await Promise.all(
        built.map(async (file) => ({ file, code: await readFile(file, "utf8"), stamp: (await stat(file)).mtimeMs })),
      );
    } catch {
      built = [];
      builtCheck = undefined;

      return;
    }

    const signature = loaded.map(({ file, stamp }) => `${file}:${stamp}`).join("|");

    if (builtCheck?.signature !== signature) {
      builtCheck = {
        signature,
        done: (async () => {
          ctx.warn(
            `claudeCodeMod: checking the built mod ${
              loaded.map(({ file }) => file).join(", ")
            } instead of the source, as Claude Code loads it`,
          );

          for (const { file, code } of loaded) {
            check(ctx, code, file);
          }
        })(),
      };
    }

    return builtCheck.done;
  };

  const joinGraph = async (ctx: HookContext, key: string, seen: Set<string>): Promise<void> => {
    if (seen.has(key)) {
      return;
    }

    seen.add(key);

    if (
      ctx.environment.mode === "dev" && SOURCE_FILE.test(key) && isAbsolute(key)
      && ctx.environment.moduleGraph.getModuleById(key) !== undefined
    ) {
      if (built.length === 0 && !graph.has(key)) {
        check(ctx, await readFile(key, "utf8"), key);
      }

      await Promise.all([...(edges.get(key) ?? [])].map((child) => joinGraph(ctx, child, seen)));
    }

    graph.add(key);
  };

  const reaches = (target: string): boolean => {
    const seen = new Set(roots);

    for (const key of seen) {
      if (key === target) {
        return true;
      }

      for (const child of edges.get(key) ?? []) {
        seen.add(child);
      }
    }

    return false;
  };

  return {
    name: "claude-code-mod",
    async config(config) {
      const root = resolve(config.root ?? process.cwd());
      const packagePath = join(root, "package.json");
      let pkg: PackageJson;

      try {
        const parsed: unknown = JSON.parse(await readFile(packagePath, "utf8"));

        if (!isRecord(parsed)) {
          throw new Error("not a JSON object");
        }

        pkg = parsed;
      } catch (error) {
        throw new Error(`claudeCodeMod: cannot read ${packagePath}: ${messageOf(error)}`, { cause: error });
      }

      const plugin = pluginManifest(pkg).manifest?.name;

      if (plugin === undefined) {
        throw new Error("claudeCodeMod: package.json has no name; the kit uses it as the plugin name");
      }

      const defaults: Record<string, unknown> = {};
      const fromPackage = pkg["userConfig"];
      const declared = Object.assign({}, isRecord(fromPackage) ? fromPackage : undefined, options.declared);

      for (const [key, entry] of Object.entries(declared)) {
        if (isRecord(entry) && Object.hasOwn(entry, "default")) {
          defaults[key] = entry["default"];
        }
      }

      buildRoot = root;
      built = await builtModules(root);

      const mods = [options.mod].flat().map((m) => {
        const path = resolve(root, m);

        if (!existsSync(path)) {
          throw new Error(`claudeCodeMod: mod "${m}" not found at ${path}`);
        }

        return path;
      });

      for (const m of mods) {
        for (const key of [toKey(m), toKey(realpathSync(m))]) {
          roots.add(key);

          graph.add(key);
        }
      }

      const provided: ProvidedOptions = {
        plugin,
        mods,
        userConfig: { ...defaults, ...options.userConfig },
        declared,
        portable: options.portable ?? false,
      };

      const resolved: UserConfig = {
        test: {
          provide: { [PROVIDED_KEY]: provided },
          server: {
            deps: {
              inline: [inlinePattern(dirname(TESTING_ENTRY))],
            },
          },
        },
      };

      if (options.alias !== false) {
        resolved.resolve = {
          alias: [
            { find: /^claude-code\/testing$/, replacement: TESTING_ENTRY },
            { find: /^claude-code$/, replacement: ATOMS_ENTRY },
          ],
        };
      }

      return resolved;
    },
    resolveId: {
      order: "pre",
      async handler(source, importer, opts) {
        if (importer === undefined || !isRelativeSpecifier(source)) {
          return null;
        }

        const resolved = await this.resolve(source, importer, { ...opts, skipSelf: true });

        if (resolved === null || resolved.external === true || typeof resolved.external === "string") {
          return resolved;
        }

        const from = toKey(importer);
        const to = toKey(resolved.id);

        edges.set(from, (edges.get(from) ?? new Set<string>()).add(to));

        if (graph.has(from)) {
          await joinGraph(this, to, new Set());
        }

        return resolved;
      },
    },
    watchChange(id) {
      const path = toKey(id);

      edges.delete(path);

      try {
        edges.delete(toKey(realpathSync(id)));
      } catch {
        edges.delete(path);
      }
    },
    transform: {
      order: "pre",
      async handler(code, id) {
        const path = toKey(id);

        if (graph.has(path) && !reaches(path)) {
          graph.delete(path);
        }

        if (graph.has(path)) {
          await checkBuilt(this);

          if (built.length === 0) {
            check(this, code, path);
          }
        }

        return null;
      },
    },
  };
};

export default claudeCodeMod;
