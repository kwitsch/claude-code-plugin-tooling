import type { JsonRecord } from "./json-guards.js";

export interface PluginAuthor {
  readonly name: string;
  readonly email?: string;
  readonly url?: string;
}

export interface PluginDependency {
  readonly name: string;
  readonly version?: string;
  readonly marketplace?: string;
}

type Paths = string | ReadonlyArray<string>;

type Inline = JsonRecord;

type PathsOrInline = string | Inline | ReadonlyArray<string | Inline>;

export interface PluginManifest {
  readonly $schema?: string;
  readonly name: string;
  readonly displayName?: string;
  readonly version?: string;
  readonly description?: string;
  readonly author?: PluginAuthor;
  readonly homepage?: string;
  readonly repository?: string;
  readonly license?: string;
  readonly keywords?: ReadonlyArray<string>;
  readonly metadata?: Inline;

  readonly icon?: string;
  readonly documentationUrl?: string;
  readonly supportUrl?: string;
  readonly privacyPolicyUrl?: string;
  readonly termsOfServiceUrl?: string;

  readonly defaultEnabled?: boolean;
  readonly engines?: { readonly "claude-code"?: string };
  readonly dependencies?: ReadonlyArray<string | PluginDependency>;
  readonly network?: { readonly hosts?: ReadonlyArray<string> };
  readonly userConfig?: Inline;
  readonly types?: string;
  readonly channels?: ReadonlyArray<Inline>;

  readonly skills?: Paths;
  readonly commands?: Paths | Inline;
  readonly agents?: Paths;
  readonly hooks?: PathsOrInline;
  readonly mcpServers?: PathsOrInline;
  readonly lspServers?: PathsOrInline;
  readonly outputStyles?: Paths;
  readonly experimental?: Inline;
}
