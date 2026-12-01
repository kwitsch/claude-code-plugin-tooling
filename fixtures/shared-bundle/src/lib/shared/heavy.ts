import { basename } from "node:path";

export function heavy() {
  return basename("/lib/heavy");
}
