import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";

const STATIC_IMPORT = /(?:\bfrom|\bimport)\s*["'](\.{1,2}\/[^"']+)["']/g;

async function readModules(hooksJson: string): Promise<ReadonlyArray<string>> {
  try {
    const parsed: unknown = JSON.parse(await readFile(hooksJson, "utf8"));

    if (typeof parsed !== "object" || parsed === null || !("modules" in parsed) || !Array.isArray(parsed.modules)) {
      return [];
    }

    return parsed.modules.filter((m: unknown): m is string => typeof m === "string" && m.endsWith(".js"));
  } catch {
    return [];
  }
}

/**
 * The built hook modules Claude Code loads for the mod: the `modules` of `plugin/hooks/hooks.json` under the project root and the sibling files they import by relative path.
 *
 * @param root - The project root, next to package.json.
 * @returns The absolute paths; empty when there is no build, a listed module is missing or none is listed.
 */
export async function builtModules(root: string): Promise<ReadonlyArray<string>> {
  const hooks = join(root, "plugin", "hooks");
  const listed = (await readModules(join(hooks, "hooks.json"))).map((m) => resolve(hooks, m));

  if (listed.length === 0 || !listed.every((file) => existsSync(file))) {
    return [];
  }

  const files = new Set<string>(listed);

  for (const file of files) {
    let code: string;

    try {
      code = await readFile(file, "utf8");
    } catch {
      return [];
    }

    for (const [, specifier] of code.matchAll(STATIC_IMPORT)) {
      const target = resolve(dirname(file), specifier ?? "");

      if (target.endsWith(".js") && existsSync(target)) {
        files.add(target);
      }
    }
  }

  return [...files];
}
