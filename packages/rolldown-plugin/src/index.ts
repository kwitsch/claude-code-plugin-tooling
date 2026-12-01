// oxlint-disable landmines/max-exports-per-module -- package entry point re-exporting the public API
export { claudeCode, formatProblems, issueLine } from "./claude-code.js";

export type { ClaudeCodeOptions } from "./claude-code.js";

export { loadProject } from "./load-project.js";

export type { LoadedProject, ProjectOptions, ResolvedEntry } from "./load-project.js";
