/* oxlint-disable landmines/max-exports-per-module, quality/no-known-value-widening -- constant tables of the engine; the open dictionaries are indexed by event name */
import type { NextOrigin as Origin } from "claude-code";

export const ENGINE: Origin = Object.freeze({ plugin: "engine", tier: "core" });
export const TIERS: ReadonlyArray<string> = ["prepend", "user", "append", "builtin"];
export const RANKS: ReadonlyArray<string> = [...TIERS, "core"];

export const SKIPS: Record<string, ReadonlyArray<string> | undefined> = {
  prepend: ["user", "append", "builtin", "core"],
  append: ["core"],
};

export const SURFACES: ReadonlyArray<string> = ["terminal", "desktop", "vscode", "mobile"];
export const NOT_CALLABLE: ReadonlySet<string> = new Set(["turn.complete", "session.start", "session.end"]);
export const STREAMING: ReadonlySet<string> = new Set(["turn.step", "process.spawn"]);

export const OWN_SHAPE: ReadonlySet<string> = new Set([
  "tool.call",
  "tool.check",
  "tool.judge",
  "tool.run",
  "tool.describe",
  "tool.offer",
  "agent.offer",
  "agent.report",
  "agent.spawn",
  "prompt.suggest",
  "prompt.compose",
  "prompt.submit",
  "session.send",
  "session.compact",
  "session.load",
  "config.set",
  "vcs.detect",
  "vcs.diff",
  "vcs.isolate",
  "vcs.list",
  "vcs.release",
  "vcs.status",
]);

export const POSITIONAL: Record<string, Array<string> | undefined> = {
  "mcp.connect": ["server"],
  "mcp.call": ["server", "tool", "args"],
  "model.classify": ["text", "labels", "options"],
  "audio.speak": ["text", "..."],
  "ui.toast": ["text", "..."],
  "ui.notify": ["text", "..."],
  "ui.status": ["text"],
  "ui.log": ["text", "..."],
  "ui.notice": ["tool_use_id", "text"],
  "ui.invalidate": ["event"],
  "fs.read": ["path"],
  "fs.write": ["path", "text"],
  "fs.list": ["path"],
  "fs.exists": ["path"],
  "fs.remove": ["path", "..."],
  "fs.rename": ["from", "to"],
  "fs.copy": ["from", "to"],
  "fs.stat": ["path"],
  "store.get": ["key"],
  "store.set": ["key", "value"],
  "store.delete": ["key"],
  "state.get": ["..."],
  "state.set": ["...", "value", "..."],
  "clock.sleep": ["ms"],
  "http.fetch": ["url", "init"],
  "process.run": ["argv", "init"],
  "env.get": ["name"],
  "env.set": ["name", "value"],
};

export const OPS: ReadonlySet<string> = new Set([
  ...Object.keys(POSITIONAL),
  "ui.open",
  "ui.close",
  "ui.resolve",
  "ui.blit",
  "clock.now",
  "clock.after",
  "clock.every",
  "store.keys",
  "session.messages",
  "tool.register",
  "command.register",
  "model.complete",
  "model.fork",
]);

export const BUDGET = 40_000;
export const EDIT_BUDGET = 50;
export const CATCH_BUDGET = 15_000;

export const STORE_LIMIT: number = 4 * 1024 * 1024;
