/* oxlint-disable landmines/max-exports-per-module -- the package entry point re-exports the whole public API */
export type { BuildEntry } from "./build-entry.js";

export { bundleEntries, bundlesModImport, isNeverBundled, MOD_NEVER_BUNDLE } from "./bundle-entries.js";

export type { BundleEntriesResult, FileCopy } from "./bundle-entries.js";

export { renderHookInputTypes } from "./template/hook-input-types.js";

export type { HookInputTypesResult } from "./template/hook-input-types.js";

export { checkHookPlaceholders } from "./template/hook-placeholders.js";

export type { HookPlaceholdersResult } from "./template/hook-placeholders.js";

export { checkHookTypesPath, renderHooksTemplate } from "./template/hooks-template.js";

export type { HooksTemplateResult, HookTypesPathResult } from "./template/hooks-template.js";

export { ISSUE_CODES } from "./issue.js";

export type { Issue, IssueCode, IssueSeverity } from "./issue.js";

export { pluginManifest } from "./map-manifest.js";

export type { ManifestResult } from "./map-manifest.js";

export { renderMcpTemplate } from "./template/mcp-template.js";

export type { McpTemplateResult } from "./template/mcp-template.js";

export { isRelativeSpecifier } from "./mod-check/ast.js";

export { checkMod, freeNames } from "./mod-check.js";

export { checkModSandbox } from "./mod-sandbox.js";

export type { ModCheckOptions, ModCheckResult, ModIssue, ModRule } from "./mod-check.js";

export type { PackageAuthor, PackageJson, PackageRepository } from "./package-json.js";

export type { PluginConfig } from "./plugin-config.js";

export type { PluginAuthor, PluginDependency, PluginManifest } from "./plugin-manifest.js";

export { scriptEntries } from "./script-entries.js";

export type { ScriptEntriesResult } from "./script-entries.js";

export { validateLayout } from "./validate-layout.js";

export type { LayoutInput } from "./validate-layout.js";

export { validateManifest } from "./validate-manifest.js";
