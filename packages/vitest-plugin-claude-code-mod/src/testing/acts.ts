import { isData } from "./payload.js";

type ActName = "redraw";

const problemsOf = (act: ActName, arg: unknown): Array<string> => {
  if (act === "redraw" && arg !== undefined && (!isData(arg) || Array.isArray(arg))) {
    return ["props: expected record"];
  }

  return [];
};

/**
 * Validates the argument of a mounted handle member as Claude Code does, then checks the drawing is still mounted.
 *
 * @param act - The member's name.
 * @param arg - Its argument as the caller passed it.
 * @param live - Throws when the drawing was unmounted.
 */
export const runAct: (act: ActName, arg: unknown, live: () => void) => void = (act, arg, live) => {
  const problems = problemsOf(act, arg);

  if (problems.length > 0) {
    throw new Error(`a mounted drawing: ${problems.join("; ")}`);
  }

  live();
};
