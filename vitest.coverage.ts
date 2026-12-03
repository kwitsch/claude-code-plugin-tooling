type TextReporter = ["text", { maxCols: number; skipEmpty: boolean }];

interface SharedCoverage {
  include: Array<string>;
  exclude: Array<string>;
  reporter: Array<TextReporter>;
}

/** Coverage options shared by the vitest config of every package under `packages/`. */
export const coverage: SharedCoverage = {
  include: ["src/**/*.ts"],
  exclude: ["src/test-utils.ts", "src/testing/mods/**"],
  reporter: [["text", { maxCols: 0, skipEmpty: true }]],
};
