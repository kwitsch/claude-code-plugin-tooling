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

export type PathField = (typeof PATH_FIELDS)[number] | "experimental";

export interface ManifestPath {
  readonly field: PathField;
  readonly path: IssuePath;
  readonly value: string;
}

export function hasParentSegment(value: string): boolean {
  return value.split(/[\\/]/).includes("..");
}

function stringPaths(field: PathField, path: IssuePath, value: unknown) {
  const paths: Array<ManifestPath> = [];

  if (typeof value === "string") {
    paths.push({ field, path, value });
  } else if (Array.isArray(value)) {
    for (const [index, item] of value.entries()) {
      if (typeof item === "string") {
        paths.push({ field, path: [...path, index], value: item });
      }
    }
  }

  return paths;
}

export function manifestPaths(fields: ReadonlyMap<string, unknown>): ReadonlyArray<ManifestPath> {
  const paths: Array<ManifestPath> = [];

  for (const field of PATH_FIELDS) {
    const value = fields.get(field);

    paths.push(...stringPaths(field, [field], value));

    if (field === "commands" && isRecord(value)) {
      for (const [name, entry] of Object.entries(value)) {
        if (isRecord(entry) && typeof entry["source"] === "string") {
          paths.push({ field, path: [field, name, "source"], value: entry["source"] });
        }
      }
    }
  }

  const experimental = fields.get("experimental");

  if (isRecord(experimental)) {
    const { themes, monitors } = experimental;

    paths.push(...stringPaths("experimental", ["experimental", "themes"], themes));

    if (typeof monitors === "string") {
      paths.push({ field: "experimental", path: ["experimental", "monitors"], value: monitors });
    }
  }

  return paths.filter(
    ({ field, value }) => !((field === "mcpServers" || field === "icon") && value.startsWith("https://")),
  );
}
