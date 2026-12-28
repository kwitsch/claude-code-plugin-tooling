# rolldown-plugin-claude-code

pnpm monorepo (Node 26) for building Claude Code plugins with Rolldown and tsdown. Package map: `README.md`; releases: `CONTRIBUTING.md`.

## Language

Everything in the repository and on GitHub is English: code, comments, tests, documentation, changesets, commit messages, branch names, pull requests, issues and review comments. This applies even when the conversation with the user is in another language. Details: `.claude/rules/language.md`.

## Commands

- `pnpm build`, `pnpm test`, `pnpm typecheck`, `pnpm lint` (oxlint), `pnpm format:check` / `pnpm format` (dprint)
- `pnpm test:e2e` needs `claude` on `PATH`; run it when a core rule, fixture or template renderer changes
- Run all gates with the `verify` skill

## Tests

- Write the test before the logic wherever possible. A bug fix starts with a regression test that fails without the fix.
- Unit tests sit next to the code as `<name>.test.ts`. A new or changed manifest rule in `core` also needs a case in `e2e/rules.test.ts`.
- Fix a linter finding instead of silencing it.

## Gotchas

- Edits to `fixtures/*/expected/` and `pnpm-lock.yaml` are blocked by a hook. Change goldens with the `refresh-goldens` skill, and the lockfile with `pnpm install`.
- Any change under `packages/*` needs a changeset (`add-changeset` skill).
- After changing `packages/core`, run the `core-contract-reviewer` agent.
- A bug outside the task's scope, or follow-up work the task leaves open, is filed right away with the `file-issue` skill, not fixed in the current branch or left unrecorded.
- Work in a worktree and land changes through a PR; never push to `main`.

Conventions live in `.claude/rules/`; repeatable tasks are skills in `.claude/skills/`. Claude Code loads the rules by path. Any other agent reads the rule files whose `paths` match the files it changes, and always `.claude/rules/workflow.md`.
