import { posix } from "node:path";
import type { BuildEntry } from "./build-entry.js";
import type { Issue } from "./issue.js";
import { isRecord } from "./json-guards.js";
import { isAbsolute, nameOf } from "./source-path.js";
import { invalid, notAnObject, rewriteCommand } from "./template-command.js";
import type { IssuePath } from "./validate-manifest.js";

export interface HooksTemplateResult {
  readonly hooksJson: object | undefined;
  readonly entries: ReadonlyArray<BuildEntry>;
  /** Normalized relative path of the hook input types file, relative to the template's directory. */
  readonly hookTypes: string | undefined;
  readonly issues: ReadonlyArray<Issue>;
}

const MOD_EXTENSION = /\.(ts|mts|tsx)$/;
const HOOK_TYPES_EXTENSION = /\.m?ts$/;
const DECLARATION_FILE = /\.d\.m?ts$/;
const HOOK_TYPES_FILE = "must be a relative path to a .ts, .mts or .d.ts file";

export interface HookTypesOption {
  readonly file: string | undefined;
  readonly converter: boolean;
  readonly issues: ReadonlyArray<Issue>;
}

const isHookTypesFile = (value: unknown): value is string =>
  typeof value === "string" && !isAbsolute(value) && HOOK_TYPES_EXTENSION.test(value);

export function hookTypesOption(value: unknown): HookTypesOption {
  if (typeof value === "string") {
    return isHookTypesFile(value)
      ? { file: posix.normalize(value), converter: false, issues: [] }
      : { file: undefined, converter: false, issues: [invalid(["hookTypes"], value, HOOK_TYPES_FILE)] };
  }

  if (!isRecord(value)) {
    return { file: undefined, converter: false, issues: [invalid(["hookTypes"], value, HOOK_TYPES_FILE)] };
  }

  const issues: Array<Issue> = [];
  const { file, converter } = value;

  for (const [key, option] of Object.entries(value)) {
    if (key !== "file" && key !== "converter") {
      issues.push(invalid(["hookTypes", key], option, "is not a known option"));
    }
  }

  if (!isHookTypesFile(file)) {
    issues.push(invalid(["hookTypes", "file"], file, HOOK_TYPES_FILE));
  } else if (converter === true && DECLARATION_FILE.test(file)) {
    issues.push(invalid(["hookTypes", "file"], file, `must be a .ts or .mts file when "converter" is true`));
  }

  if (converter !== undefined && typeof converter !== "boolean") {
    issues.push(invalid(["hookTypes", "converter"], converter, "must be a boolean"));
  }

  if (issues.length > 0 || !isHookTypesFile(file)) {
    return { file: undefined, converter: false, issues };
  }

  return { file: posix.normalize(file), converter: converter === true, issues };
}

function renderHook(hook: unknown, path: IssuePath, entries: Array<BuildEntry>, issues: Array<Issue>) {
  if (!isRecord(hook) || hook["type"] !== "command") {
    return hook;
  }

  return rewriteCommand(hook, path, "hooks", entries, issues);
}

function renderHooks(hooks: unknown, entries: Array<BuildEntry>, issues: Array<Issue>) {
  if (!isRecord(hooks)) {
    return hooks;
  }

  return Object.fromEntries(
    Object.entries(hooks).map(([event, groups]) => [
      event,
      Array.isArray(groups)
        ? groups.map((group: unknown, groupIndex) => {
          if (!isRecord(group)) {
            return group;
          }

          const inner = group["hooks"];

          if (!Array.isArray(inner)) {
            return group;
          }

          return {
            ...group,
            hooks: inner.map((hook: unknown, hookIndex) =>
              renderHook(hook, ["hooks", event, groupIndex, "hooks", hookIndex], entries, issues)
            ),
          };
        })
        : groups,
    ]),
  );
}

export function renderHooksTemplate(template: unknown): HooksTemplateResult {
  if (!isRecord(template)) {
    return { hooksJson: undefined, entries: [], hookTypes: undefined, ...notAnObject(template) };
  }

  const entries: Array<BuildEntry> = [];
  const issues: Array<Issue> = [];

  let modules: ReadonlyArray<string> | undefined;
  let hookTypes: string | undefined;

  for (const [key, value] of Object.entries(template)) {
    if (key === "mod") {
      if (typeof value === "string" && !isAbsolute(value) && MOD_EXTENSION.test(value)) {
        const name = nameOf(value);

        modules = [`./${name}.js`];

        entries.push({ kind: "mod", source: posix.normalize(value), output: `hooks/${name}.js` });
      } else {
        issues.push(invalid(["mod"], value, "must be a relative path to a .ts, .mts or .tsx file"));
      }
    } else if (key === "modules") {
      issues.push(invalid(["modules"], value, `is generated from "mod"; remove it`));
    } else if (key === "hookTypes") {
      const option = hookTypesOption(value);

      hookTypes = option.file;

      issues.push(...option.issues);
    }
  }

  const hooksJson = Object.fromEntries(
    Object.entries(template).flatMap(([key, value]) => {
      if (key === "mod") {
        return modules === undefined ? [] : [["modules", modules]];
      }

      if (key === "modules" || key === "hookTypes") {
        return [];
      }

      if (key === "hooks") {
        return [[key, renderHooks(value, entries, issues)]];
      }

      return [[key, value]];
    }),
  );

  return { hooksJson, entries, hookTypes, issues };
}
