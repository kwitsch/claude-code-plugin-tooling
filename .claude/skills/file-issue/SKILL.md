---
name: file-issue
description: Create a GitHub issue for this repository with gh, from a bug or feature template. Use when the user asks for an issue, and on your own whenever, during a task, you find a bug outside its scope or follow-up work, so it is tracked instead of fixed or forgotten.
argument-hint: <bug|feature> <one-line title>
---

# file-issue

Creates one issue in this repository with `gh`. Templates: `bug.md` and `feature.md` next to this file.

## When to file without being asked

While doing a task, file an issue (do not fix it in the current branch) when you find:

- a bug or failing check that is outside the task's scope (`bug`);
- follow-up work the task leaves open: a deferred cleanup, a missing test, a doc gap, an idea you left out on purpose (`feature`).

File it right when you find it, then mention the issue URL in your final message. Do not file for things you fix in the same change, for pure style opinions, or for guesses you did not check.

## Steps

1. Pick the template: `bug` for something broken, `feature` for new behavior, improvements and follow-up work.
2. Search for a duplicate: `gh issue list --state all --search "<keywords>" --limit 10`. If one matches, comment on it with `gh issue comment <n> --body-file <file>` instead of opening a new one.
3. Copy the template from this skill's directory to the scratchpad, delete its first line (the `#` heading; the title goes in `--title`), fill every section in English, and delete sections that do not apply. Use concrete evidence: file paths, commands, exact error text, the commit or branch you saw it on.
   If this session's branch has an open pull request (`gh pr view --json url,state -q 'select(.state=="OPEN").url'` prints its URL; no output or an error means none), put that URL in the issue as the originating PR: the "Found while working on" line of `bug.md`, the "Motivation" section of `feature.md`. Do the same when the user names a PR.
4. Create it:

   ```bash
   gh issue create --title "<title>" --body-file <filled file> --label <bug|enhancement>
   ```

   The title is short, imperative and has no type prefix. Add `--label documentation` additionally for doc-only work.
5. Report the URL `gh` prints.

## Rules

- English only; no secrets, tokens, personal data or local absolute paths in the issue.
- Never close, edit or label other issues unless asked.
- Never create labels; use only the existing ones (`gh label list`).
