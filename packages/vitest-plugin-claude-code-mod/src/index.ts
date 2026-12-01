/* oxlint-disable quality/no-unsafe-dictionary-type -- `userConfig` values are arbitrary JSON the mod author declares; the plugin only checks that they serialise */
import type { PackageJson } from "@kwitsch/claude-code-plugin-core";
import { pluginManifest } from "@kwitsch/claude-code-plugin-core";
import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { isDeepStrictEqual } from "node:util";
import type { Plugin, UserConfig } from "vite";
import type {} from "vitest/config";
import type { ProvidedOptions } from "./provided.js";
import { PROVIDED_KEY } from "./provided.js";

export type { ProvidedOptions } from "./provided.js";

/** Options of `claudeCodeMod`; all values must be JSON-serializable, since they cross to the test workers. */
export interface ClaudeCodeModOptions {
  /** The mod's module (or modules, loaded in order as one plugin), relative to the Vite root or absolute. */
  readonly mod: string | ReadonlyArray<string>;
  /** The `options` every `register(on, options)` gets, merged over the package.json `userConfig` defaults. */
  readonly userConfig?: Readonly<Record<string, unknown>>;
  /** Maps the `claude-code/testing` import to this package's kit (default true). */
  readonly alias?: boolean;
}

const TESTING_ENTRY = fileURLToPath(
  new URL(import.meta.url.endsWith(".ts") ? "./testing/index.ts" : "./testing.mjs", import.meta.url),
);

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

const messageOf = (error: unknown) => (error instanceof Error ? error.message : String(error));

/**
 * The Vite plugin that runs `claude-code/testing` tests of a Claude Code mod under Vitest.
 *
 * @param options - The mod under test, its `userConfig` and whether to alias `claude-code/testing`.
 * @returns The Vite plugin.
 */
export const claudeCodeMod: (options: ClaudeCodeModOptions) => Plugin = (options) => {
  const given: unknown = (options as { mod?: unknown }).mod;
  const list: Array<unknown> = Array.isArray(given) ? given : [given];

  if (list.length === 0 || !list.every((m) => typeof m === "string" && m !== "")) {
    throw new Error("claudeCodeMod: mod must be a non-empty string or array of strings");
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
      const declared = pkg["userConfig"];

      if (isRecord(declared)) {
        for (const [key, entry] of Object.entries(declared)) {
          if (isRecord(entry) && Object.hasOwn(entry, "default")) {
            defaults[key] = entry["default"];
          }
        }
      }

      const mods = [options.mod].flat().map((m) => {
        const path = resolve(root, m);

        if (!existsSync(path)) {
          throw new Error(`claudeCodeMod: mod "${m}" not found at ${path}`);
        }

        return path;
      });

      const provided: ProvidedOptions = { plugin, mods, userConfig: { ...defaults, ...options.userConfig } };

      const resolved: UserConfig = {
        test: {
          provide: { [PROVIDED_KEY]: provided },
          server: {
            deps: {
              inline: [new RegExp(`^${dirname(TESTING_ENTRY).replaceAll(/[.*+?^${}()|[\]\\]/g, String.raw`\$&`)}/`)],
            },
          },
        },
      };

      if (options.alias !== false) {
        resolved.resolve = { alias: [{ find: /^claude-code\/testing$/, replacement: TESTING_ENTRY }] };
      }

      return resolved;
    },
  };
};

export default claudeCodeMod;
