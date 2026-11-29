// The $.state values of the conformance mod, as `claude plugin validate` requires them declared.
declare module "claude-code" {
  interface PluginState {
    "vitest-plugin-claude-code-mod": { count: number };
  }
}
