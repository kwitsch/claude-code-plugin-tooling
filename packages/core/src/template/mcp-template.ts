import type { BuildEntry } from "../build-entry.js";
import type { Issue } from "../issue.js";
import { isRecord } from "../json-guards.js";
import type { IssuePath } from "../validate-manifest.js";
import { notAnObject, rewriteCommand } from "./template-command.js";

export interface McpTemplateResult {
  readonly mcpJson: object | undefined;
  readonly entries: ReadonlyArray<BuildEntry>;
  readonly issues: ReadonlyArray<Issue>;
}

export function renderMcpTemplate(template: unknown): McpTemplateResult {
  if (!isRecord(template)) {
    return { mcpJson: undefined, entries: [], ...notAnObject(template) };
  }

  const entries: Array<BuildEntry> = [];
  const issues: Array<Issue> = [];
  const wrapper = template["mcpServers"];
  const servers = isRecord(wrapper) ? wrapper : template;
  const prefix: IssuePath = isRecord(wrapper) ? ["mcpServers"] : [];

  const rendered = Object.fromEntries(
    Object.entries(servers).map(([name, server]) => [
      name,
      isRecord(server) ? rewriteCommand(server, [...prefix, name], "mcp", entries, issues) : server,
    ]),
  );

  return { mcpJson: isRecord(wrapper) ? { ...template, mcpServers: rendered } : rendered, entries, issues };
}
