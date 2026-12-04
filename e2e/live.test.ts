import { existsSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { fixturePlugin, runClaude } from "./claude.js";

const args = (dir: string) => [
  "-p",
  "Reply with the single word OK.",
  "--plugin-dir",
  dir,
  "--tools",
  "",
];

describe.skipIf(!process.env.ANTHROPIC_API_KEY)("live run", () => {
  it(
    "script-only SessionStart hook writes the marker",
    () => {
      const marker = join(mkdtempSync(join(tmpdir(), "e2e-live-")), "marker.json");
      const { status, stderr } = runClaude(args(fixturePlugin("script-only")), { FIXTURE_MARKER: marker }, 170_000);

      expect({ status, stderr }).toMatchObject({ status: 0 });
      expect(existsSync(marker)).toBe(true);
    },
    // oxlint-disable-next-line landmines/no-flake-masking -- a real claude run is bounded by its 170s spawn timeout; the 5s default cannot cover it
    180_000,
  );

  it(
    "mod-only runs without a plugin load error",
    () => {
      const { status, stdout, stderr } = runClaude(args(fixturePlugin("mod-only")), undefined, 170_000);

      expect({ status, stderr }).toMatchObject({ status: 0 });
      expect(stdout + stderr).not.toMatch(/plugin[^\n]*(error|fail)/i);
    },
    // oxlint-disable-next-line landmines/no-flake-masking -- a real claude run is bounded by its 170s spawn timeout; the 5s default cannot cover it
    180_000,
  );

  it(
    "mod-split loads its part chunks",
    () => {
      const { stdout, stderr } = runClaude([...args(fixturePlugin("mod-split")), "--debug"], undefined, 170_000);

      expect(stdout + stderr).toMatch(/hooks module did not load:[^\n]*part chunk evaluated/);
    },
    // oxlint-disable-next-line landmines/no-flake-masking -- a real claude run is bounded by its 170s spawn timeout; the 5s default cannot cover it
    180_000,
  );
});
