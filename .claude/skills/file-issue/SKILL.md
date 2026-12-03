---
name: file-issue
description: Create a GitHub issue in this repository with gh from the repository's bug or feature issue form (.github/ISSUE_TEMPLATE/*.yml), written so /issue-loop can build it unattended (acceptance criteria, Relations lines, labels). Use whenever the user asks to open, file, log, track or write up an issue, bug report, ticket or follow-up, and on your own during any task when you find a bug outside its scope or leave follow-up work open (deferred cleanup, missing test, doc gap), so it is tracked instead of fixed in the current branch or forgotten.
argument-hint: <bug|feature> <one-line title>
---

# file-issue

Creates one issue in this repository with `gh`. The templates are the GitHub issue forms `bug.yml` and `feature.yml` in `.github/ISSUE_TEMPLATE/`, which the GitHub web UI renders; this skill has no templates of its own. You write your answers as JSON keyed by field id, `render.mjs` turns them into the body file (step 3), and you pass that file to `gh issue create --body-file` (step 6). Never write or edit the body by hand.

Who reads it: issues labelled `bug` or `enhancement` are picked up by `/issue-loop`, which builds them with `/build-task --headless`. That agent sees only the issue title and body, settles open questions on its own and merges the result once review and CI pass. Write every issue so it can finish without asking anyone: self-contained, one pull request in size, with acceptance criteria and the Relations lines the loop reads to decide when the issue is ready.

## When to file without being asked

While doing a task, file an issue (do not fix it in the current branch) when you find:

- a bug or failing check that is outside the task's scope (`bug`);
- follow-up work the task leaves open: a deferred cleanup, a missing test, a doc gap, an idea you left out on purpose (`feature`).

File it right when you find it, then mention the issue URL in your final message. Do not file for things you fix in the same change, for pure style opinions, or for guesses you did not check: every issue filed here can be built and merged unattended.

## Steps

1. Pick the template: `bug` for something broken, `feature` for new behavior, improvements and follow-up work.
2. Look for an open issue on the same topic before anything is created. Search open issues with several keyword sets (the symptom, the affected file or symbol, the option or command name): `gh issue list --state open --search "<keywords>" --limit 20`, and read the body of each plausible hit with `gh issue view <n>`. Same topic means the same defect, the same missing behavior or the same piece of follow-up work, even if the title is worded differently.
   - **A match exists:** do not create an issue. Comment on it with `gh issue comment <n> --body-file <file>` and put only what is new in the comment: what you found, where (file and line, command and output), and the originating PR or branch. Leave out what the issue already says. Never add the `issue-loop:stuck` marker or edit the issue body. Report the existing issue's URL instead of a new one. If the match is blocked by a `Depends on` or Originating line that your finding contradicts, say so in the comment.
   - **No open match:** also check closed ones (`--state closed`). A closed issue that was resolved (`completed`) and still reproduces is a regression: open a new issue and link the closed one in the `proposal` field (a bug has `notes`). One closed as not planned or as a duplicate is not reopened by a comment; open a new issue only if you have new facts that change the decision, and cite the closed one.
3. Write `answers.json` to the scratchpad: one JSON object that maps each field `id` of `.github/ISSUE_TEMPLATE/<bug|feature>.yml` to your answer, a Markdown string; the field's `description` says what belongs there. Escape as JSON requires; in particular, double every backslash in quoted code (`\n` in code is written `\\n`). Leave out optional fields you have nothing for; they render as `_No response_`. Fill it in English. Then run `node .claude/skills/file-issue/render.mjs <bug|feature> <answers.json> <body.md>`. On exit 1, fix the answers it names and re-run. Never edit `body.md`.
   - **Self-contained.** No references to documents, chats or sessions outside the repository ("the spec", "as discussed", milestone ids from a private plan); state the content instead. Repository-relative paths only; quote exact errors, commands and code.
   - **Decisions.** The `proposal` field (`notes` for a bug) names every choice the implementer has to make, each with a recommendation, so a headless run decides the way you would.
   - **Size.** One pull request. Split larger work into several issues chained with `Depends on`.
   - **Acceptance.** Checkable criteria only: a test, a command and its output, a file.
4. Put the Relations lines into the `relations` answer, one per line, using exactly these line forms, each key at most once; the script rejects any other line and a repeated key (put all numbers on one line). Leave `relations` out when no line applies. The rendered heading is `### Relations`, which `/issue-loop` reads (it accepts a `##` or `###` heading named Relations); references in the prose never block an issue.
   - `- Originating PR: #N` — the pull request whose work led to this issue. Use this session's open PR (`gh pr view --json number,state -q 'select(.state=="OPEN").number'` prints it; no output or an error means none) or the PR the user names. The loop waits until it is merged.
   - `- Originating branch: <branch>` — instead of the PR line when the current branch (`git branch --show-current`, not `main`) has no PR yet. The loop waits until that branch's PR is merged.
   - `- Depends on: #A, #B` (real numbers such as `#12, #15`, never a bare number or a placeholder) — issues that must be closed and PRs that must be merged before this one can start.
5. Pick labels: `bug` or `enhancement`; add `documentation` for doc-only work. Add `help wanted` when the work cannot be done unattended in this repository — it belongs in another repository, needs a maintainer decision, account, secret or settings access, or a manual or live step. `/issue-loop` skips those.
6. Create it:

   ```bash
   gh issue create --title "<title>" --body-file <rendered body.md> --label <bug|enhancement>[,documentation][,help wanted]
   ```

   The title says what changes, in a few words. An area prefix such as `vitest plugin:` is fine; no type prefix (`feat:`, `bug:`) and no tracking ids.
7. Report the URL `gh` prints.

## Rules

- English only; no secrets, tokens, personal data or local absolute paths in the issue.
- Never close, edit or label other issues unless asked. When asked to bring existing issues to this standard, keep their content and add or fix only what the steps above require.
- Never create labels; use only the existing ones (`gh label list`).
