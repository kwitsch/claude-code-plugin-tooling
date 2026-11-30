#!/usr/bin/env node
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";

const AUTHOR = "kwitsch";
const LABELS = ["bug", "enhancement"];
export const STUCK_MARKER = "<!-- issue-loop:stuck -->";
const FAILED = new Set(["FAILURE", "TIMED_OUT", "CANCELLED", "ACTION_REQUIRED", "STARTUP_FAILURE", "ERROR"]);

/** Numbers referenced as `#N` or as a full pull URL of this repository. */
export function extractRefs(body, owner, name) {
  const refs = new Set();
  for (const m of (body ?? "").matchAll(/(?<![\w/&])#(\d+)\b/g)) refs.add(Number(m[1]));
  const url = new RegExp(`github\\.com/${owner}/${name}/pull/(\\d+)`, "gi");
  for (const m of (body ?? "").matchAll(url)) refs.add(Number(m[1]));
  return [...refs];
}

/** Why an issue is not eligible, or null. `prStates` maps referenced numbers that are PRs to their state. */
export function skipReason(issue, prStates) {
  if (issue.author?.login !== AUTHOR) return `author is ${issue.author?.login}`;
  const labels = issue.labels.nodes.map((l) => l.name);
  if (!labels.some((l) => LABELS.includes(l))) return "no bug or enhancement label";
  const openPr = issue.closedByPullRequestsReferences.nodes.find((p) => p.state === "OPEN");
  if (openPr) return `open PR #${openPr.number} already closes it`;
  if (issue.comments.nodes.some((c) => c.author?.login === AUTHOR && c.body.includes(STUCK_MARKER))) {
    return "marked stuck by an earlier iteration (delete that comment to retry)";
  }
  const unmerged = Object.entries(prStates).filter(([, s]) => s !== "MERGED");
  if (unmerged.length) return `originating PR not merged: ${unmerged.map(([n, s]) => `#${n} ${s}`).join(", ")}`;
  return null;
}

/** Bugs first, then enhancements; oldest first inside each group. */
export function order(issues) {
  const rank = (i) => (i.labels.nodes.some((l) => l.name === "bug") ? 0 : 1);
  return [...issues].sort((a, b) => rank(a) - rank(b) || a.createdAt.localeCompare(b.createdAt));
}

/** Latest decisive review per reviewer. COMMENTED does not change a verdict, DISMISSED clears it. */
export function reviewVerdict(reviews, headOid) {
  const latest = new Map();
  for (const r of reviews) {
    const who = r.author?.login ?? "ghost";
    if (r.state === "APPROVED" || r.state === "CHANGES_REQUESTED") latest.set(who, r);
    else if (r.state === "DISMISSED") latest.delete(who);
  }
  const all = [...latest.values()];
  const approvals = all.filter((r) => r.state === "APPROVED");
  return {
    approved: approvals.length > 0,
    approvedOnHead: approvals.some((r) => r.commit?.oid === headOid),
    changesRequestedBy: all.filter((r) => r.state === "CHANGES_REQUESTED").map((r) => r.author?.login),
  };
}

export function checkSummary(contexts) {
  const pending = [];
  const failed = [];
  for (const c of contexts) {
    const label = c.name ?? c.context;
    if (c.__typename === "CheckRun") {
      if (c.status !== "COMPLETED") pending.push(label);
      else if (FAILED.has(c.conclusion)) failed.push(label);
    } else if (c.state === "PENDING" || c.state === "EXPECTED") pending.push(label);
    else if (FAILED.has(c.state)) failed.push(label);
  }
  return { pending, failed };
}

function gql(query, vars = {}) {
  const args = ["api", "graphql", "-f", `query=${query}`];
  for (const [k, v] of Object.entries(vars)) args.push(typeof v === "number" ? "-F" : "-f", `${k}=${v}`);
  try {
    return JSON.parse(execFileSync("gh", args, { encoding: "utf8", maxBuffer: 64 << 20 })).data;
  } catch (error) {
    const partial = parsePartial(error.stdout);
    if (partial) return partial;
    throw error;
  }
}

/** Data of a GraphQL reply whose only errors are NOT_FOUND (a `#N` that does not exist), else null. */
export function parsePartial(stdout) {
  try {
    const reply = JSON.parse(stdout);
    return reply.data && reply.errors?.every((e) => e.type === "NOT_FOUND") ? reply.data : null;
  } catch {
    return null;
  }
}

function repo() {
  const r = JSON.parse(execFileSync("gh", ["repo", "view", "--json", "owner,name"], { encoding: "utf8" }));
  return { owner: r.owner.login, name: r.name };
}

function next() {
  const { owner, name } = repo();
  const data = gql(
    `query($owner:String!,$name:String!,$author:String!){repository(owner:$owner,name:$name){
      issues(states:OPEN,first:100,filterBy:{createdBy:$author,labels:${
        JSON.stringify(LABELS)
      }},orderBy:{field:CREATED_AT,direction:ASC}){nodes{
        number title url body createdAt author{login} labels(first:20){nodes{name}}
        comments(last:100){nodes{author{login} body}}
        closedByPullRequestsReferences(first:10,includeClosedPrs:false){nodes{number state}}}}}}`,
    { owner, name, author: AUTHOR },
  );
  const issues = data.repository.issues.nodes;
  const refs = new Set(issues.flatMap((i) => extractRefs(i.body, owner, name)));
  const kinds = {};
  if (refs.size) {
    const fields = [...refs].map((n) => `r${n}:issueOrPullRequest(number:${n}){__typename ...on PullRequest{state}}`);
    const r = gql(`query($owner:String!,$name:String!){repository(owner:$owner,name:$name){${fields.join(" ")}}}`, {
      owner,
      name,
    });
    for (const [k, v] of Object.entries(r.repository)) if (v?.__typename === "PullRequest") kinds[k.slice(1)] = v.state;
  }
  const skipped = [];
  const eligible = [];
  for (const issue of order(issues)) {
    const prStates = Object.fromEntries(
      extractRefs(issue.body, owner, name).filter((n) => n in kinds).map((n) => [n, kinds[n]]),
    );
    const reason = skipReason(issue, prStates);
    if (reason) skipped.push({ number: issue.number, reason });
    else eligible.push(issue);
  }
  const first = eligible[0];
  return {
    issue: first && {
      number: first.number,
      title: first.title,
      url: first.url,
      type: first.labels.nodes.some((l) => l.name === "bug") ? "bug" : "enhancement",
      body: first.body,
    },
    queue: eligible.map((i) => i.number),
    truncated: issues.length === 100,
    skipped,
  };
}

function pr(number) {
  const { owner, name } = repo();
  const p = gql(
    `query($owner:String!,$name:String!,$n:Int!){repository(owner:$owner,name:$name){pullRequest(number:$n){
      url state isDraft mergeable headRefName headRefOid
      closingIssuesReferences(first:10){nodes{number}}
      reviews(last:100){nodes{author{login} state commit{oid}}}
      reviewThreads(first:100){nodes{id isResolved path line comments(first:20){nodes{author{login} body url}}}}
      commits(last:1){nodes{commit{statusCheckRollup{contexts(first:100){nodes{__typename
        ...on CheckRun{name status conclusion} ...on StatusContext{context state}}}}}}}}}}`,
    { owner, name, n: Number(number) },
  ).repository.pullRequest;
  const contexts = p.commits.nodes[0]?.commit.statusCheckRollup?.contexts.nodes ?? [];
  const checks = checkSummary(contexts);
  const verdict = reviewVerdict(p.reviews.nodes, p.headRefOid);
  const unresolvedThreads = p.reviewThreads.nodes
    .filter((t) => !t.isResolved)
    .map((t) => ({
      id: t.id,
      path: t.path,
      line: t.line,
      comments: t.comments.nodes.map((c) => ({ author: c.author?.login, url: c.url, body: c.body })),
    }));
  const blockers = [];
  if (p.state !== "OPEN") blockers.push(`state ${p.state}`);
  if (p.isDraft) blockers.push("draft");
  if (p.mergeable !== "MERGEABLE") blockers.push(`mergeable ${p.mergeable}`);
  if (!contexts.some((c) => c.name === "Gitar")) blockers.push("Gitar has not started on this head commit yet");
  if (checks.pending.length) blockers.push(`checks running: ${checks.pending.join(", ")}`);
  if (checks.failed.length) blockers.push(`checks failed: ${checks.failed.join(", ")}`);
  if (unresolvedThreads.length) blockers.push(`${unresolvedThreads.length} unresolved review thread(s)`);
  if (verdict.changesRequestedBy.length) blockers.push(`changes requested by ${verdict.changesRequestedBy.join(", ")}`);
  if (!verdict.approved) blockers.push("not approved");
  return {
    url: p.url,
    state: p.state,
    headRefName: p.headRefName,
    headOid: p.headRefOid,
    closes: p.closingIssuesReferences.nodes.map((i) => i.number),
    ...checks,
    ...verdict,
    unresolvedThreads,
    blockers,
    ready: blockers.length === 0,
  };
}

function selftest() {
  assert.deepEqual(extractRefs("Depends on #31, see #37 and a&#39; x/#5", "o", "r").sort(), [31, 37]);
  assert.deepEqual(extractRefs("PR: https://github.com/o/r/pull/51 other https://github.com/x/y/pull/9", "o", "r"), [
    51,
  ]);
  const issue = (over = {}) => ({
    number: 1,
    createdAt: "2026-01-02",
    author: { login: AUTHOR },
    labels: { nodes: [{ name: "enhancement" }] },
    comments: { nodes: [] },
    closedByPullRequestsReferences: { nodes: [] },
    ...over,
  });
  assert.equal(skipReason(issue(), {}), null);
  assert.equal(skipReason(issue(), { 31: "MERGED" }), null);
  assert.match(skipReason(issue(), { 31: "OPEN" }), /not merged/);
  assert.match(skipReason(issue(), { 31: "CLOSED" }), /not merged/);
  assert.match(skipReason(issue({ author: { login: "x" } }), {}), /author/);
  assert.match(skipReason(issue({ labels: { nodes: [{ name: "question" }] } }), {}), /label/);
  assert.match(
    skipReason(issue({ closedByPullRequestsReferences: { nodes: [{ number: 9, state: "OPEN" }] } }), {}),
    /#9/,
  );
  assert.match(
    skipReason(issue({ comments: { nodes: [{ author: { login: AUTHOR }, body: `${STUCK_MARKER} x` }] } }), {}),
    /stuck/,
  );
  assert.equal(skipReason(issue({ comments: { nodes: [{ author: { login: "y" }, body: STUCK_MARKER }] } }), {}), null);
  const sorted = order([
    issue({ number: 1, createdAt: "2026-01-01" }),
    issue({ number: 2, createdAt: "2026-01-03", labels: { nodes: [{ name: "bug" }] } }),
    issue({ number: 3, createdAt: "2026-01-02", labels: { nodes: [{ name: "bug" }, { name: "enhancement" }] } }),
  ]).map((i) => i.number);
  assert.deepEqual(sorted, [3, 2, 1]);
  const a = (login, state, oid = "h") => ({ author: { login }, state, commit: { oid } });
  assert.deepEqual(reviewVerdict([a("g", "COMMENTED"), a("g", "APPROVED", "old"), a("g", "COMMENTED")], "h"), {
    approved: true,
    approvedOnHead: false,
    changesRequestedBy: [],
  });
  assert.deepEqual(reviewVerdict([a("g", "APPROVED"), a("c", "CHANGES_REQUESTED")], "h").changesRequestedBy, ["c"]);
  assert.equal(reviewVerdict([a("g", "APPROVED"), a("g", "DISMISSED")], "h").approved, false);
  assert.deepEqual(
    checkSummary([
      { __typename: "CheckRun", name: "ci", status: "IN_PROGRESS" },
      { __typename: "CheckRun", name: "e2e", status: "COMPLETED", conclusion: "FAILURE" },
      { __typename: "CheckRun", name: "drift", status: "COMPLETED", conclusion: "SKIPPED" },
      { __typename: "StatusContext", context: "legacy", state: "PENDING" },
    ]),
    { pending: ["ci", "legacy"], failed: ["e2e"] },
  );
  assert.deepEqual(parsePartial("{\"data\":{\"r9\":null},\"errors\":[{\"type\":\"NOT_FOUND\"}]}"), { r9: null });
  assert.equal(parsePartial("{\"data\":null,\"errors\":[{\"type\":\"FORBIDDEN\"}]}"), null);
  assert.equal(parsePartial("gh: not json"), null);
  return { selftest: "ok" };
}

const [cmd, arg] = process.argv.slice(2);
const run = { next, pr: () => pr(arg), selftest }[cmd];
if (!run || (cmd === "pr" && !arg)) {
  console.error("usage: issue-loop.mjs next | pr <number> | selftest");
  process.exit(2);
}
console.log(JSON.stringify(run(), null, 2));
