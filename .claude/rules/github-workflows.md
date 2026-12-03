---
paths:
  - ".github/**"
---

# GitHub workflows

- Pin actions to a major tag (`actions/checkout@v7`) and update through Dependabot. Node is 26, pnpm comes from `pnpm/setup@v3` (version from `packageManager`).
- The status checks meant to be required on `main` are matched by displayed job name: `Build, lint, typecheck and test` (job `build-lint-check` in ci.yml), `Pack and inspect tarballs` (job `pack-check`), `Changeset status` (job `changeset`) and `End-to-end tests` (job `e2e` in e2e.yml). Once protection is on, changing a job's displayed `name:` leaves the old required check configured, so merges block until the protection rule is updated in the same step. Renaming a workflow or a job key does not affect the required check.
- `release.yml` is live: any push to `main` runs it as soon as the repository variable `RELEASE_APP_CLIENT_ID` exists. Without a pending changeset, `changeset publish` publishes every version missing from the registry. Before a change that touches `release.yml`, the changesets config or `main`'s content, check the variable and the pending changesets first; never rely on an earlier check.
- `claude-code.version` pins the Claude Code version for the `conformance` workflow (`conformance-binary` on the pinned version, nightly `drift` on `latest`, which files or updates a `conformance-drift` issue). `release.yml` calls it and publishes only when it is green. `e2e.yml` stays on `latest` on purpose: it is the format-drift check.
- The App token step takes `client-id` (variable `RELEASE_APP_CLIENT_ID`), never `app-id`; the private key is the secret `RELEASE_APP_PRIVATE_KEY`.
- Packages publish to npmjs through trusted publishing: the `release` job has no `registry-url`, `NODE_AUTH_TOKEN` or npm token (a set `NODE_AUTH_TOKEN` makes npm skip the OIDC exchange, and a failed exchange shows up as a 404). It needs `id-token: write`, and the trusted publisher entries name `release.yml`: renaming that file breaks every entry.
- `auto-merge.yml` (job `dependabot`) queues auto-merge only for patch and minor updates and never for `tsdown`, `vite`, `vitest`, `@vitest/coverage-v8` or any major. The `if:` condition of the "Enable auto-merge" step is the source of truth for these exclusions. Workflows on Dependabot pull requests see no Actions secrets; do not make the CI or e2e workflows depend on one.
