import { describe, expect, it } from "vitest";
import { inlinePattern } from "./inline-pattern.js";

describe("inlinePattern", () => {
  describe("with a Windows path", () => {
    const pattern = inlinePattern(String.raw`C:\a\b\dist`);

    it.each(["C:/a/b/dist/testing.mjs", "c:/a/b/dist/testing.mjs", "C:/A/B/Dist/testing.mjs"])("matches %s", (id) => {
      expect(pattern.test(id)).toBe(true);
    });

    it.each(["C:/a/b/dist-other/x.mjs", "C:/a/b/dist"])("does not match %s", (id) => {
      expect(pattern.test(id)).toBe(false);
    });
  });

  describe("with a POSIX path", () => {
    const pattern = inlinePattern("/a/b/dist");

    it("matches a module under the directory", () => {
      expect(pattern.test("/a/b/dist/testing.mjs")).toBe(true);
    });

    it.each(["/a/b/DIST/testing.mjs", "/a/b/dist-other/x.mjs", "/x/a/b/dist/testing.mjs"])(
      "does not match %s",
      (id) => {
        expect(pattern.test(id)).toBe(false);
      },
    );
  });

  it("escapes regex metacharacters in the directory", () => {
    const pattern = inlinePattern("/a/b.c+d/dist");

    expect(pattern.test("/a/b.c+d/dist/x.mjs")).toBe(true);
    expect(pattern.test("/a/bXc+d/dist/x.mjs")).toBe(false);
  });
});
