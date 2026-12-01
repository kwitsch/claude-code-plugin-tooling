---
name: file-issue
description: Create a GitHub issue in this repository with gh from the repository's bug or feature issue form (.github/ISSUE_TEMPLATE), written so /issue-loop can build it unattended (acceptance criteria, Relations lines, labels). Use whenever the user asks to open, file, log, track or write up an issue, bug report, ticket or follow-up, and on your own during any task when you find a bug outside its scope or leave follow-up work open (deferred cleanup, missing test, doc gap), so it is tracked instead of fixed in the current branch or forgotten.
argument-hint: <bug|feature> <one-line title>
---

# file-issue

Creates one issue in this repository with `gh`. Templates are the GitHub issue forms in `.github/ISSUE_TEMPLATE/` (`bug.yml`, `feature.yml`), the same ones the GitHub web UI offers; this skill has no templates of its own. `gh issue create --template` only handles Markdown templates, so you render the form into the body yourself (step 3).

Who reads it: issues labelled `bug` or `enhancement` are picked up by `/issue-loop`, which builds them with `/build-task --headless`. That agent sees only the issue title and body, settles open questions on its own and merges the result once review and CI pass. Write every issue so it can finish without asking anyone: self-contained, one pull request in size, with acceptance criteria and the Relations lines the loop reads to decide when the issue is ready.

## When to file without being asked

While doing a task, file an issue (do not fix it in the current branch) when you find:

- a bug or failing check that is outside the task's scope (`bug`);
- follow-up work the task leaves open: a deferred cleanup, a missing test, a doc gap, an idea you left out on purpose (`feature`).

File it right when you find it, then mention the issue URL in your final message. Do not file for things you fix in the same change, for pure style opinions, or for guesses you did not check: every issue filed here can be built and merged unattended.

## Steps

1. Pick the template: `bug` for something broken, `feature` for new behavior, improvements and follow-up work.
2. Search for a duplicate: `gh issue list --state all --search "<keywords>" --limit 10`. If one matches, comment on it with `gh issue comment <n> --body-file <file>` instead of opening a new one.
3. Read the chosen form (`.github/ISSUE_TEMPLATE/<bug|feature>.yml`) and write the body to a scratchpad file the way GitHub renders a submitted form: for every `textarea` or `input` in `body`, in order, a `### <label>` heading, a blank line and your answer. Skip `markdown` entries. Leave out an optional field (no `required: true`) you have nothing for; a required field is never left out. The field `description` says what belongs there. The form's `labels` are the default labels (step 5), and its `title` is empty because you write the title (step 6). Fill it in English.
   - **Self-contained.** No references to documents, chats or sessions outside the repository ("the spec", "as discussed", milestone ids from a private plan); state the content instead. Repository-relative paths only; quote exact errors, commands and code.
   - **Decisions.** The Proposal names every choice the implementer has to make, each with a recommendation, so a headless run decides the way you would.
   - **Size.** One pull request. Split larger work into several issues chained with `Depends on`.
   - **Acceptance.** Checkable criteria only: a test, a command and its output, a file.
4. Fill the `### Relations` field with exactly these lines, and drop lines (or the whole field) that do not apply. `/issue-loop` reads only this field (a `##` or `###` heading named Relations); references in the prose never block an issue.
   - `- Originating PR: #N` — the pull request whose work led to this issue. Use this session's open PR (`gh pr view --json number,state -q 'select(.state=="OPEN").number'` prints it; no output or an error means none) or the PR the user names. The loop waits until it is merged.
   - `- Originating branch: <branch>` — instead of the PR line when the current branch (`git branch --show-current`, not `main`) has no PR yet. The loop waits until that branch's PR is merged.
   - `- Depends on: #A, #B` — issues that must be closed and PRs that must be merged before this one can start.
5. Pick labels: `bug` or `enhancement`; add `documentation` for doc-only work. Add `help wanted` when the work cannot be done unattended in this repository — it belongs in another repository, needs a maintainer decision, account, secret or settings access, or a manual or live step. `/issue-loop` skips those.
6. Create it:

   ```bash
   gh issue create --title "<title>" --body-file <filled file> --label <bug|enhancement>[,documentation][,help wanted]
   ```

   The title says what changes, in a few words. An area prefix such as `vitest plugin:` is fine; no type prefix (`feat:`, `bug:`) and no tracking ids.
7. Report the URL `gh` prints.

## Rules

- English only; no secrets, tokens, personal data or local absolute paths in the issue.
- Never close, edit or label other issues unless asked. When asked to bring existing issues to this standard, keep their content and add or fix only what the steps above require.
- Never create labels; use only the existing ones (`gh label list`).
