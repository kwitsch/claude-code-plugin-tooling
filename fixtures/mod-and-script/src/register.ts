// oxlint-disable eslint/no-console -- the fixture prints to stdout or stderr on purpose and the golden output depends on it
import { markerContent } from "./shared.js";

export function register(_on: unknown, _options: unknown) {
  const marker = process.env.FIXTURE_MARKER;

  if (marker) {
    console.error(marker, markerContent("register", ""));
  }
}
