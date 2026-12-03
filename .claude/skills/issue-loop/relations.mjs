export const AUTHOR = "kwitsch";
export const LABELS = ["bug", "enhancement"];
export const STUCK_MARKER = "<!-- issue-loop:stuck -->";
const SKIP_LABEL = "help wanted";

/**
 * The `## Relations` lines of an issue body, as written by the file-issue skill. Prose elsewhere never blocks.
 * Fenced code blocks (fences indented up to three spaces) and HTML comments are ignored, whichever starts first.
 */
export function parseRelations(body, owner, name) {
  const section = (body ?? "")
    .replaceAll(/<!--[\s\S]*?-->|^ {0,3}(([`~])\2{2,})(?:(?<=~)[^\n]*|[^`\n]*)\n[\s\S]*?^ {0,3}\1\2*[ \t]*\r?$/gm, "")
    .split(/^#{2,3} /m)
    .find((s) => /^Relations[ \t]*(\r?\n|$)/.test(s))
    ?? "";

  const numbers = (text) => {
    const refs = new Set();

    for (const m of text.matchAll(/(?<![\w/&])#(\d+)\b/g)) {
      refs.add(Number(m[1]));
    }

    const url = new RegExp(`github\\.com/${owner}/${name}/(?:pull|issues)/(\\d+)`, "gi");

    for (const m of text.matchAll(url)) {
      refs.add(Number(m[1]));
    }

    return [...refs];
  };

  const line = (key) => section.match(new RegExp(`^[ \\t]*[-*]?[ \\t]*${key}:[ \\t]*(.+)$`, "im"))?.[1].trim() ?? "";

  return {
    originPrs: numbers(line("Originating PR")),
    originBranch: line("Originating branch").replaceAll("`", "") || null,
    dependsOn: numbers(line("Depends on")),
  };
}

/**
 * Why an issue is not eligible, or null. `refs` maps referenced numbers to `{kind, state}`,
 * `branchPrs` maps an originating branch to its newest PR (`{number, state}`) or null.
 */
export function skipReason(issue, rel, refs, branchPrs) {
  if (issue.author?.login !== AUTHOR) {
    return `author is ${issue.author?.login}`;
  }

  const labels = issue.labels.nodes.map((l) => l.name);

  if (!labels.some((l) => LABELS.includes(l))) {
    return "no bug or enhancement label";
  }

  if (labels.includes(SKIP_LABEL)) {
    return `labelled ${SKIP_LABEL} (needs a human)`;
  }

  const openPr = issue.closedByPullRequestsReferences.nodes.find((p) => p.state === "OPEN");

  if (openPr) {
    return `open PR #${openPr.number} already closes it`;
  }

  if (issue.comments.nodes.some((c) => c.author?.login === AUTHOR && c.body.includes(STUCK_MARKER))) {
    return "marked stuck by an earlier iteration (delete that comment to retry)";
  }

  for (const n of rel.originPrs) {
    if (refs[n]?.kind !== "PullRequest") {
      return `originating PR #${n} is not a pull request`;
    }

    if (refs[n].state !== "MERGED") {
      return `originating PR #${n} is ${refs[n].state}`;
    }
  }

  if (rel.originBranch) {
    const p = branchPrs[rel.originBranch];

    if (!p) {
      return `originating branch ${rel.originBranch} has no PR yet`;
    }

    if (p.state !== "MERGED") {
      return `originating branch ${rel.originBranch}: PR #${p.number} is ${p.state}`;
    }
  }

  for (const n of rel.dependsOn) {
    const r = refs[n];

    if (!r) {
      return `dependency #${n} not found`;
    }

    const isPr = r.kind === "PullRequest";
    const done = isPr ? r.state === "MERGED" : r.state === "CLOSED" && r.reason === "COMPLETED";

    if (!done) {
      const state = !isPr && r.state === "CLOSED" ? `closed as ${r.reason ?? "unknown"}` : r.state;

      return `waits for ${isPr ? "PR" : "issue"} #${n} (${state})`;
    }
  }

  return null;
}

const rank = (i) => (i.labels.nodes.some((l) => l.name === "bug") ? 0 : 1);

/** Bugs first, then enhancements; oldest first inside each group. */
export function order(issues) {
  return [...issues].sort((a, b) => rank(a) - rank(b) || a.createdAt.localeCompare(b.createdAt));
}
