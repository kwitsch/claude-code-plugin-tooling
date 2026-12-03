import type { Data } from "./payload.js";
import { isData } from "./payload.js";

type ActName =
  | "redraw"
  | "key"
  | "pointer"
  | "post"
  | "setBeneath"
  | "resize"
  | "setWindowFocused"
  | "setMotionReduced"
  | "advance";

const NEEDS_CLIENT: ReadonlySet<ActName> = new Set<ActName>(["key", "pointer", "post", "setBeneath", "resize"]);
const POINTER_TYPES: ReadonlySet<unknown> = new Set<unknown>(["down", "move", "up", "enter", "leave"]);
const BUTTONS: ReadonlySet<unknown> = new Set<unknown>(["left", "middle", "right"]);
const KINDS: ReadonlySet<unknown> = new Set<unknown>(["interface", "conversation"]);

const isNumber = (v: unknown): boolean => typeof v === "number" && Number.isFinite(v);

const asData = (v: unknown): Data => (isData(v) ? v : {});

const problemsOf = (act: ActName, arg: unknown): Array<string> => {
  const out: Array<string> = [];

  if (act === "redraw") {
    if (arg !== undefined && (!isData(arg) || Array.isArray(arg))) {
      out.push("props: expected record");
    }
  } else if (act === "key") {
    if (typeof asData(arg).key !== "string") {
      out.push("event.key: expected string");
    }
  } else if (act === "pointer") {
    const event = asData(arg);

    if (!POINTER_TYPES.has(event.type)) {
      out.push("event.type: expected one of down, move, up, enter, leave");
    }

    if (!isNumber(event.x)) {
      out.push("event.x: expected number");
    }

    if (!isNumber(event.y)) {
      out.push("event.y: expected number");
    }

    if (event.button !== undefined && !BUTTONS.has(event.button)) {
      out.push("event.button: expected one of left, middle, right");
    }
  } else if (act === "post") {
    if (arg === undefined) {
      out.push("data: expected nonoptional");
    }
  } else if (act === "setBeneath") {
    if (Array.isArray(arg)) {
      const items: Array<unknown> = arg;

      for (const [i, item] of items.entries()) {
        const box = asData(item);

        for (const field of ["x", "y", "columns", "rows"]) {
          if (!isNumber(box[field])) {
            out.push(`beneath.${i}.${field}: expected number`);
          }
        }

        if (!KINDS.has(box.kind)) {
          out.push(`beneath.${i}.kind: expected one of interface, conversation`);
        }
      }
    } else {
      out.push("beneath: expected array");
    }
  } else if (act === "resize") {
    const size = asData(arg);

    if (!isNumber(size.columns)) {
      out.push("columns: expected number");
    }

    if (!isNumber(size.rows)) {
      out.push("rows: expected number");
    }
  } else if (act === "setWindowFocused") {
    if (typeof arg !== "boolean") {
      out.push("isFocused: expected boolean");
    }
  } else if (act === "setMotionReduced") {
    if (typeof arg !== "boolean") {
      out.push("isReduced: expected boolean");
    }
  } else if (typeof arg !== "number" || !Number.isFinite(arg)) {
    out.push("ms: expected number");
  } else if (arg < 0) {
    out.push("ms: Too small: expected number to be >=0");
  }

  return out;
};

/**
 * Validates the argument of a mounted handle member as Claude Code does, checks the drawing is still mounted, then answers as a drawing without a Client does.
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

  if (NEEDS_CLIENT.has(act)) {
    throw new Error(`${act}: the drawing holds no Client`);
  }
};
