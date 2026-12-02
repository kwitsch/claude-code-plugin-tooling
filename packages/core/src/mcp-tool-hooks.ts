import type { JsonRecord } from "./json-guards.js";
import { isRecord } from "./json-guards.js";
import type { IssuePath } from "./validate-manifest.js";

export interface McpToolHook {
  readonly event: string;
  readonly group: JsonRecord;
  readonly hook: JsonRecord;
  readonly path: IssuePath;
  readonly call: { readonly server: string; readonly tool: string; readonly input: JsonRecord } | undefined;
}

export function mcpToolHooks(template: JsonRecord): Array<McpToolHook> {
  const found: Array<McpToolHook> = [];
  const hooks = template["hooks"];

  for (const [event, groups] of Object.entries(isRecord(hooks) ? hooks : {})) {
    if (!Array.isArray(groups)) {
      continue;
    }

    groups.forEach((group: unknown, groupIndex) => {
      const inner = isRecord(group) ? group["hooks"] : undefined;

      if (!isRecord(group) || !Array.isArray(inner)) {
        return;
      }

      inner.forEach((hook: unknown, hookIndex) => {
        if (!isRecord(hook) || hook["type"] !== "mcp_tool") {
          return;
        }

        const { server, tool, input } = hook;

        const valid = typeof server === "string" && server !== "" && typeof tool === "string" && tool !== ""
          && isRecord(input);

        const path: IssuePath = ["hooks", event, groupIndex, "hooks", hookIndex];

        found.push({ event, group, hook, path, call: valid ? { server, tool, input } : undefined });
      });
    });
  }

  return found;
}
