// oxlint-disable landmines/no-explicit-return-types -- the throwing register is the live observable and keeps the hooks module signature
import { PART_1, partMarker } from "./part-1.js";
import { PART_2 } from "./part-2.js";
import { PART_3 } from "./part-3.js";

export function register(_on: unknown, _options: unknown): void {
  throw new Error(`${partMarker()} (${PART_1.length + PART_2.length + PART_3.length} entries)`);
}
