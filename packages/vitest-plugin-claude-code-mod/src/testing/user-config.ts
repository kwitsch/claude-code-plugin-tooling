import type { Data } from "./payload.js";
import { isData } from "./payload.js";

const isNumber = (value: unknown): value is number => typeof value === "number" && Number.isFinite(value);

function entryProblem(entry: Data, title: string, value: unknown): string | undefined {
  const { type } = entry;

  if (type === "number") {
    if (!isNumber(value)) {
      return `${title} must be a number`;
    }

    if (isNumber(entry.min) && value < entry.min) {
      return `${title} must be at least ${entry.min}`;
    }

    if (isNumber(entry.max) && value > entry.max) {
      return `${title} must be at most ${entry.max}`;
    }

    return undefined;
  }

  if (type === "boolean") {
    return typeof value === "boolean" ? undefined : `${title} must be a boolean`;
  }

  if (type === "directory" || type === "file") {
    return typeof value === "string" ? undefined : `${title} must be a path string`;
  }

  if (type === "string") {
    const fits = typeof value === "string" || (entry.multiple === true && Array.isArray(value));

    return fits ? undefined : `${title} must be a string`;
  }

  return undefined;
}

/**
 * The first way a test's options do not fit the plugin's declared `userConfig`, worded as Claude Code words it.
 *
 * @param declared - The `userConfig` entries the plugin declares.
 * @param options - The options the mod would get.
 * @returns The problem, or `undefined` when they fit.
 */
export function userConfigProblem(declared: Data, options: Data): string | undefined {
  for (const [key, entry] of Object.entries(declared)) {
    if (!isData(entry)) {
      continue;
    }

    const title = typeof entry.title === "string" ? entry.title : key;
    const value = options[key];

    if (value === undefined) {
      if (entry.required === true) {
        return `${title} is required but not provided`;
      }

      continue;
    }

    const problem = entryProblem(entry, title, value);

    if (problem !== undefined) {
      return problem;
    }
  }

  return undefined;
}
