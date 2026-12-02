// oxlint-disable eslint/no-console -- the fixture prints to stdout or stderr on purpose and the golden output depends on it
import { markerContent } from "./shared.js";

export function register(_on: unknown, _options: unknown) {
  console.error(markerContent("register", ""));
}
