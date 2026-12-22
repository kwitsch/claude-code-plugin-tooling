import { isRecord } from "./json-guards.js";
import type { IssuePath } from "./validate-manifest.js";

const PATH_FIELDS = [
  "types",
  "skills",
  "commands",
  "agents",
  "hooks",
  "mcpServers",
  "lspServers",
  "outputStyles",
  "icon",
] as const;

export type PathField = (typeof PATH_FIELDS)[number];

export interface ManifestPath {
  readonly field: PathField;
  readonly path: IssuePath;
  readonly value: string;
}

export function hasParentSegment(value: string): boolean {
  return value.split(/[\\/]/).includes("..");
}

export function manifestPaths(fields: ReadonlyMap<string, unknown>): ReadonlyArray<ManifestPath> {
  const paths: Array<ManifestPath> = [];

  for (const field of PATH_FIELDS) {
    const value = fields.get(field);

    if (typeof value === "string") {
      paths.push({ field, path: [field], value });
    } else if (Array.isArray(value)) {
      for (const [index, item] of value.entries()) {
        if (typeof item === "string") {
          paths.push({ field, path: [field, index], value: item });
        }
      }
    } else if (field === "commands" && isRecord(value)) {
      for (const [name, entry] of Object.entries(value)) {
        if (isRecord(entry) && typeof entry["source"] === "string") {
          paths.push({ field, path: [field, name, "source"], value: entry["source"] });
        }
      }
    }
  }

  return paths.filter(
    ({ field, value }) => !((field === "mcpServers" || field === "icon") && value.startsWith("https://")),
  );
}
