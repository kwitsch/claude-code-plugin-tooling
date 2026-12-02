import type { PlaceholderKind } from "./hook-placeholders.js";
import { placeholderKind } from "./hook-placeholders.js";
import type { Issue } from "./issue.js";
import type { McpToolHook } from "./mcp-tool-hooks.js";
import type { IssuePath } from "./validate-manifest.js";

export type ConvertKind = "number" | "boolean" | "json";

export type ConverterKinds = ReadonlyMap<string, ReadonlyMap<string, ReadonlyMap<string, ConvertKind>>>;

export interface ConverterPlan {
  readonly kinds: ConverterKinds;
  readonly issues: ReadonlyArray<Issue>;
}

interface KeyUse {
  readonly server: string;
  readonly tool: string;
  readonly key: string;
  readonly seen: Set<PlaceholderKind>;
  readonly path: IssuePath;
}

const EXACT_PLACEHOLDER = /^\$\{([A-Za-z_][\w.]*)\}$/;

export const exactPlaceholder: (value: unknown) => string | undefined = (value) =>
  typeof value === "string" ? EXACT_PLACEHOLDER.exec(value)?.[1] : undefined;

const sortedEntries = <T>(map: ReadonlyMap<string, T>) => [...map].sort(([a], [b]) => (a < b ? -1 : 1));

export function planConverter(hooks: ReadonlyArray<McpToolHook>): ConverterPlan {
  const uses = new Map<string, KeyUse>();

  for (const { event, group, path, call } of hooks) {
    if (call === undefined) {
      continue;
    }

    for (const [key, value] of Object.entries(call.input)) {
      if (typeof value !== "string") {
        continue;
      }

      const name = exactPlaceholder(value);
      const id = JSON.stringify([call.server, call.tool, key]);

      const use = uses.get(id)
        ?? {
          server: call.server,
          tool: call.tool,
          key,
          seen: new Set<PlaceholderKind>(),
          path: [...path, "input", key],
        };

      uses.set(id, use);

      use.seen.add(name === undefined ? "string" : placeholderKind(event, group, name));
    }
  }

  const kinds = new Map<string, Map<string, Map<string, ConvertKind>>>();
  const issues: Array<Issue> = [];

  for (const { server, tool, key, seen, path } of uses.values()) {
    const converted = [...seen].filter((kind): kind is ConvertKind => kind !== "string");
    const [only] = converted;

    if (only === undefined) {
      continue;
    }

    if (seen.size > 1) {
      issues.push({
        severity: "warning",
        code: "hook-input-conflict",
        message: `${server}:${tool} ${JSON.stringify(key)} is typed differently by several hooks; it stays string`,
        path,
      });

      continue;
    }

    const tools = kinds.get(server) ?? new Map<string, Map<string, ConvertKind>>();

    kinds.set(server, tools);

    const keys = tools.get(tool) ?? new Map<string, ConvertKind>();

    tools.set(tool, keys);

    keys.set(key, only);
  }

  return { kinds, issues };
}

const KIND_TABLE =
  "const HOOK_INPUT_KINDS: Readonly<Record<string, Readonly<Record<string, Readonly<Record<string, HookInputKind>>>>>>";

const CONVERTER: ReadonlyArray<string> = [
  "function convertHookInput(kind: HookInputKind, value: string): unknown {",
  `  if (value === "") {`,
  "    return undefined;",
  "  }",
  `  if (kind === "number") {`,
  "    const number = Number(value);",
  "    return Number.isFinite(number) ? number : undefined;",
  "  }",
  `  if (kind === "boolean") {`,
  `    return value === "true" ? true : value === "false" ? false : undefined;`,
  "  }",
  "  try {",
  "    return JSON.parse(value);",
  "  } catch {",
  "    return value;",
  "  }",
  "}",
  "export function typedHookInput<",
  "  S extends keyof McpToolHookInputs & keyof McpToolHookTypedInputs,",
  "  T extends keyof McpToolHookInputs[S] & keyof McpToolHookTypedInputs[S],",
  ">(server: S, tool: T, input: McpToolHookInputs[S][T]): McpToolHookTypedInputs[S][T] {",
  "  const kinds = HOOK_INPUT_KINDS[server]?.[String(tool)] ?? {};",
  "  const entries = Object.entries(input as unknown as Record<string, unknown>).map(([key, value]) => {",
  "    const kind = Object.hasOwn(kinds, key) ? kinds[key] : undefined;",
  "    return [key, kind !== undefined && typeof value === \"string\" ? convertHookInput(kind, value) : value];",
  "  });",
  "  return Object.fromEntries(entries) as unknown as McpToolHookTypedInputs[S][T];",
  "}",
];

export function renderConverter(kinds: ConverterKinds): ReadonlyArray<string> {
  const table = kinds.size === 0
    ? [`${KIND_TABLE} = {};`]
    : [
      `${KIND_TABLE} = {`,
      ...sortedEntries(kinds).flatMap(([server, tools]) => [
        `  ${JSON.stringify(server)}: {`,
        ...sortedEntries(tools).map(([tool, keys]) => {
          const fields = sortedEntries(keys).map(([key, kind]) => `${JSON.stringify(key)}: ${JSON.stringify(kind)}`);

          return `    ${JSON.stringify(tool)}: { ${fields.join(", ")} },`;
        }),
        "  },",
      ]),
      "};",
    ];

  return [`type HookInputKind = "number" | "boolean" | "json";`, ...table, ...CONVERTER];
}
