import { checkMod } from "@kwitsch/claude-code-plugin-core";
import { readFile } from "node:fs/promises";
import { dirname, extname, isAbsolute, join, relative, resolve, sep } from "node:path";
import type { HookTypesResult } from "./hook-types.js";
import { format, messageOf } from "./hook-types.js";

interface Target {
  readonly file: string;
  readonly display: string;
}

const SANDBOX_RULES = { rules: { globals: true } } as const;

async function targets(path: string) {
  const abs = resolve(path);

  if (extname(abs) !== ".json") {
    return [{ file: abs, display: path }];
  }

  let hooks: unknown;

  try {
    hooks = JSON.parse(await readFile(abs, "utf8")) as unknown;
  } catch (error) {
    return `error: cannot read hooks file "${path}": ${messageOf(error)}`;
  }

  const modules: unknown = typeof hooks === "object" && hooks !== null && !Array.isArray(hooks) && "modules" in hooks
    ? hooks.modules
    : undefined;

  if (!Array.isArray(modules) || modules.length === 0) {
    return `error: "${path}" has no "modules" entry`;
  }

  const dir = dirname(abs);
  const list: Array<Target> = [];

  for (const entry of modules as ReadonlyArray<unknown>) {
    if (typeof entry !== "string") {
      return `error: "modules" in "${path}" must list file paths`;
    }

    const file = resolve(dir, entry);
    const rel = relative(dir, file);

    if (rel === "" || rel === ".." || rel.startsWith(`..${sep}`) || isAbsolute(rel)) {
      return `error: module "${entry}" must stay inside the hooks folder`;
    }

    list.push({ file, display: join(dirname(path), entry) });
  }

  return list;
}

export async function checkModPath(path: string): Promise<HookTypesResult> {
  const found = await targets(path);

  if (typeof found === "string") {
    return { code: 1, lines: [found] };
  }

  const results = await Promise.all(found.map(async ({ file, display }) => {
    let code: string;

    try {
      code = await readFile(file, "utf8");
    } catch (error) {
      return [`error: cannot read mod "${display}": ${messageOf(error)}`];
    }

    const { issues } = checkMod(code, display, SANDBOX_RULES);

    return issues.map((issue) =>
      format({
        ...issue,
        file: issue.line === undefined ? display : `${display}:${issue.line}`,
        message: `${issue.message} [${issue.rule}]`,
      })
    );
  }));

  const errors = results.flat();

  const passed = found.filter((_, i) => results[i].length === 0).map(({ display }) =>
    `"${display}" meets the Claude Code mod rules`
  );

  return errors.length > 0 ? { code: 1, lines: errors } : { code: 0, lines: passed };
}
