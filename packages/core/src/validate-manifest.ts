import type { Issue, IssueSeverity } from "./issue.js";
import type { JsonRecord } from "./json-guards.js";
import { isRecord, isStringArray } from "./json-guards.js";
import type { ManifestPath } from "./manifest-paths.js";
import { hasParentSegment, manifestPaths } from "./manifest-paths.js";

export const KNOWN_FIELDS = [
  "$schema",
  "name",
  "displayName",
  "version",
  "description",
  "author",
  "homepage",
  "repository",
  "license",
  "keywords",
  "metadata",
  "icon",
  "documentationUrl",
  "supportUrl",
  "privacyPolicyUrl",
  "termsOfServiceUrl",
  "defaultEnabled",
  "engines",
  "dependencies",
  "network",
  "userConfig",
  "types",
  "channels",
  "skills",
  "commands",
  "agents",
  "hooks",
  "mcpServers",
  "lspServers",
  "outputStyles",
  "experimental",
] as const;

type KnownField = (typeof KNOWN_FIELDS)[number];

const KNOWN: ReadonlySet<string> = new Set(KNOWN_FIELDS);

export type IssuePath = ReadonlyArray<string | number>;

const issue = (severity: IssueSeverity, code: Issue["code"], message: string, path: IssuePath) => ({
  severity,
  code,
  message,
  path,
});

interface FieldType {
  readonly expected: string;
  readonly test: (value: unknown) => boolean;
}

export const show: (value: unknown) => string = (value) => {
  try {
    return String(JSON.stringify(value));
  } catch {
    return typeof value === "bigint" ? `${value}n` : Object.prototype.toString.call(value);
  }
};

export const label: (path: IssuePath) => string = (path) =>
  path
    .map((segment, index) =>
      index === 0 ? String(segment) : typeof segment === "number" ? `[${segment}]` : `.${segment}`
    )
    .join("");

const STRING: FieldType = { expected: "a string", test: (value) => typeof value === "string" };
const OBJECT: FieldType = { expected: "an object", test: isRecord };

const PATHS: FieldType = {
  expected: "a string or an array of strings",
  test: (value) => typeof value === "string" || isStringArray(value),
};

const PATHS_OR_INLINE: FieldType = {
  expected: "a string, an object or an array of strings and objects",
  test: (value) =>
    typeof value === "string"
    || isRecord(value)
    || (Array.isArray(value) && value.every((entry) => typeof entry === "string" || isRecord(entry))),
};

const FIELD_TYPES: Record<KnownField, FieldType> = {
  $schema: STRING,
  name: { expected: "a string", test: () => true },
  displayName: STRING,
  version: STRING,
  description: STRING,
  author: OBJECT,
  homepage: STRING,
  repository: STRING,
  license: STRING,
  keywords: { expected: "an array of strings", test: isStringArray },
  metadata: OBJECT,
  icon: STRING,
  documentationUrl: STRING,
  supportUrl: STRING,
  privacyPolicyUrl: STRING,
  termsOfServiceUrl: STRING,
  defaultEnabled: { expected: "a boolean", test: (value) => typeof value === "boolean" },
  engines: {
    expected: `an object with a string "claude-code"`,
    test: (value) =>
      isRecord(value) && (value["claude-code"] === undefined || typeof value["claude-code"] === "string"),
  },
  dependencies: {
    expected: `an array of strings or objects with a string "name"`,
    test: (value) =>
      Array.isArray(value)
      && value.every((dep) => typeof dep === "string" || (isRecord(dep) && typeof dep["name"] === "string")),
  },
  network: {
    expected: `an object with "hosts" as an array of strings`,
    test: (value) => isRecord(value) && (value["hosts"] === undefined || isStringArray(value["hosts"])),
  },
  userConfig: OBJECT,
  types: STRING,
  channels: { expected: "an array of objects", test: (value) => Array.isArray(value) && value.every(isRecord) },
  skills: PATHS,
  commands: {
    expected: "a string, an array of strings or an object",
    test: (value) => typeof value === "string" || isStringArray(value) || isRecord(value),
  },
  agents: PATHS,
  hooks: PATHS_OR_INLINE,
  mcpServers: PATHS_OR_INLINE,
  lspServers: PATHS_OR_INLINE,
  outputStyles: PATHS,
  experimental: OBJECT,
};

const EXPERIMENTAL_TYPES: Readonly<Record<"themes" | "monitors", FieldType>> = {
  themes: PATHS,
  monitors: {
    expected: "a string or an array of objects",
    test: (value) => typeof value === "string" || (Array.isArray(value) && value.every(isRecord)),
  },
};

const RESERVED_WORDS: ReadonlySet<string> = new Set(["claude", "anthropic", "anthropics"]);
const RESERVED_NEXT_TO_OFFICIAL: ReadonlySet<string> = new Set(["claude", "anthropic"]);
const RESERVED_EXACT: ReadonlySet<string> = new Set([...RESERVED_WORDS, "claude-code", "claude-mods"]);

function reservedSeverity(name: string) {
  const words = name.toLowerCase().split(/[-_.]+/);
  const joined = words.join("-");

  if (
    /^(claude|anthropics?|cc-plugin)-/.test(joined)
    || RESERVED_EXACT.has(joined)
    || words.some((word, index) =>
      word === "official"
      && (RESERVED_NEXT_TO_OFFICIAL.has(words[index - 1] ?? "")
        || RESERVED_NEXT_TO_OFFICIAL.has(words[index + 1] ?? ""))
    )
  ) {
    return "error";
  }

  return words.some((word) => RESERVED_WORDS.has(word)) ? "warning" : undefined;
}

function nameIssues(value: unknown) {
  if (typeof value !== "string") {
    return [issue("error", "name-missing", `name ${show(value)} is missing or not a string`, ["name"])];
  }

  const issues: Array<Issue> = [];
  const name = show(value);

  if (!/^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(value)) {
    const rule = `must start with a letter or digit and contain only letters, digits, ".", "_" and "-"`;

    issues.push(issue("error", "name-invalid", `name ${name} ${rule}`, ["name"]));
  } else if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(value)) {
    issues.push(issue("warning", "name-invalid", `name ${name} should be kebab-case`, ["name"]));
  }

  const reserved = reservedSeverity(value);

  if (reserved !== undefined) {
    const message = reserved === "error"
      ? `name ${name} is reserved for official Anthropic plugins`
      : `name ${name} contains a reserved word ("claude", "anthropic" or "anthropics")`;

    issues.push(issue(reserved, "name-reserved", message, ["name"]));
  }

  return issues;
}

function pathProblem(field: KnownField, path: string, at: IssuePath) {
  if (field === "skills" && path === ".") {
    return undefined;
  }

  if (field !== "icon" && !path.startsWith("./")) {
    return `must start with "./"`;
  }

  if (hasParentSegment(path)) {
    return `must not contain a ".." segment`;
  }

  if (path.includes("\\")) {
    return `must use "/" as separator`;
  }

  if (field === "agents" && !path.endsWith(".md")) {
    return `must end with ".md"`;
  }

  if (field === "experimental" && at[1] === "monitors" && !path.endsWith(".json")) {
    return `must end with ".json"`;
  }

  return undefined;
}

function pathIssues(paths: ReadonlyArray<ManifestPath>) {
  const issues: Array<Issue> = [];

  for (const { field, path, value } of paths) {
    const problem = pathProblem(field, value, path);

    if (problem !== undefined) {
      issues.push(issue("error", "path-invalid", `${label(path)} ${show(value)} ${problem}`, path));
    }
  }

  return issues;
}

function experimentalIssues(experimental: JsonRecord, paths: ReadonlyArray<ManifestPath>) {
  const issues: Array<Issue> = [];

  for (const [key, { expected, test }] of Object.entries(EXPERIMENTAL_TYPES)) {
    const value = experimental[key];

    if (value !== undefined && !test(value)) {
      const path = ["experimental", key];

      issues.push(issue("error", "field-type", `${label(path)} ${show(value)} must be ${expected}`, path));
    } else {
      issues.push(...pathIssues(paths.filter((entry) => entry.path[1] === key)));
    }
  }

  return issues;
}

// oxlint-disable-next-line quality/no-object-parameters -- public API: callers pass typed manifests and parsed JSON alike, so any object must stay accepted
export function validateManifest(manifest: object): ReadonlyArray<Issue> {
  const fields = new Map<string, unknown>(Object.entries(manifest));
  const issues: Array<Issue> = [];
  const paths = manifestPaths(fields);

  for (const field of KNOWN_FIELDS) {
    const value = fields.get(field);

    if (field === "name") {
      issues.push(...nameIssues(value));

      continue;
    }

    if (value === undefined) {
      continue;
    }

    const { expected, test } = FIELD_TYPES[field];

    if (!test(value)) {
      issues.push(issue("error", "field-type", `${field} ${show(value)} must be ${expected}`, [field]));

      continue;
    }

    if (field === "author" && isRecord(value)) {
      const name = value["name"];

      if (typeof name !== "string" || name.trim() === "") {
        issues.push(
          issue("error", "author-invalid", `author name ${show(name)} is missing or empty`, ["author", "name"]),
        );
      }
    }

    if (field === "homepage" && typeof value === "string" && !URL.canParse(value)) {
      issues.push(issue("error", "homepage-invalid", `homepage ${show(value)} is not a valid URL`, ["homepage"]));
    }

    const fieldPaths = paths.filter((entry) => entry.field === field);

    issues.push(
      ...(field === "experimental" && isRecord(value) ? experimentalIssues(value, fieldPaths) : pathIssues(fieldPaths)),
    );
  }

  for (const key of [...fields.keys()].filter((key) => !KNOWN.has(key)).sort()) {
    issues.push(issue("warning", "field-unknown", `field ${show(key)} is not a known plugin manifest field`, [key]));
  }

  return issues;
}
