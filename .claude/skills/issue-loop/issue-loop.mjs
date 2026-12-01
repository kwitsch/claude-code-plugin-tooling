#!/usr/bin/env node
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";

const AUTHOR = "kwitsch";
const LABELS = ["bug", "enhancement"];
export const STUCK_MARKER = "<!-- issue-loop:stuck -->";
const FAILED = new Set(["FAILURE", "TIMED_OUT", "CANCELLED", "ACTION_REQUIRED", "STARTUP_FAILURE", "ERROR"]);

const SKIP_LABEL = "help wanted";

/** The `## Relations` lines of an issue body, as written by the file-issue skill. Prose elsewhere never blocks. */
export function parseRelations(body, owner, name) {
  const section =
    (body ?? "").replace(/<!--[\s\S]*?-->/g, "").split(/^#{2,3} /m).find((s) => /^Relations[ \t]*(\r?\n|$)/.test(s))
      ?? "";
  const numbers = (text) => {
    const refs = new Set();
    for (const m of text.matchAll(/(?<![\w/&])#(\d+)\b/g)) refs.add(Number(m[1]));
    const url = new RegExp(`github\\.com/${owner}/${name}/(?:pull|issues)/(\\d+)`, "gi");
    for (const m of text.matchAll(url)) refs.add(Number(m[1]));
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
  if (issue.author?.login !== AUTHOR) return `author is ${issue.author?.login}`;
  const labels = issue.labels.nodes.map((l) => l.name);
  if (!labels.some((l) => LABELS.includes(l))) return "no bug or enhancement label";
  if (labels.includes(SKIP_LABEL)) return `labelled ${SKIP_LABEL} (needs a human)`;
  const openPr = issue.closedByPullRequestsReferences.nodes.find((p) => p.state === "OPEN");
  if (openPr) return `open PR #${openPr.number} already closes it`;
  if (issue.comments.nodes.some((c) => c.author?.login === AUTHOR && c.body.includes(STUCK_MARKER))) {
    return "marked stuck by an earlier iteration (delete that comment to retry)";
  }
  for (const n of rel.originPrs) {
    if (refs[n]?.kind !== "PullRequest") return `originating PR #${n} is not a pull request`;
    if (refs[n].state !== "MERGED") return `originating PR #${n} is ${refs[n].state}`;
  }
  if (rel.originBranch) {
    const p = branchPrs[rel.originBranch];
    if (!p) return `originating branch ${rel.originBranch} has no PR yet`;
    if (p.state !== "MERGED") return `originating branch ${rel.originBranch}: PR #${p.number} is ${p.state}`;
  }
  for (const n of rel.dependsOn) {
    const r = refs[n];
    if (!r) return `dependency #${n} not found`;
    const isPr = r.kind === "PullRequest";
    const done = isPr ? r.state === "MERGED" : r.state === "CLOSED" && r.reason === "COMPLETED";
    if (!done) {
      const state = !isPr && r.state === "CLOSED" ? `closed as ${r.reason ?? "unknown"}` : r.state;
      return `waits for ${isPr ? "PR" : "issue"} #${n} (${state})`;
    }
  }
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
  const rels = new Map(issues.map((i) => [i.number, parseRelations(i.body, owner, name)]));
  const numbers = [...new Set([...rels.values()].flatMap((r) => [...r.originPrs, ...r.dependsOn]))];
  const branches = [...new Set([...rels.values()].map((r) => r.originBranch).filter(Boolean))];
  const fields = [
    ...numbers.map((n) =>
      `r${n}:issueOrPullRequest(number:${n}){__typename ...on PullRequest{state} ...on Issue{state stateReason}}`
    ),
    ...branches.map((b, i) =>
      `b${i}:pullRequests(headRefName:${
        JSON.stringify(b)
      },first:1,orderBy:{field:CREATED_AT,direction:DESC}){nodes{number state}}`
    ),
  ];
  const refs = {};
  const branchPrs = {};
  if (fields.length) {
    const r = gql(`query($owner:String!,$name:String!){repository(owner:$owner,name:$name){${fields.join(" ")}}}`, {
      owner,
      name,
    }).repository;
    for (const n of numbers) {
      if (r[`r${n}`]) {
        refs[n] = {
          kind: r[`r${n}`].__typename,
          state: r[`r${n}`].state,
          reason: r[`r${n}`].stateReason,
        };
      }
    }
    branches.forEach((b, i) => (branchPrs[b] = r[`b${i}`]?.nodes[0] ?? null));
  }
  const skipped = [];
  const eligible = [];
  for (const issue of order(issues)) {
    const reason = skipReason(issue, rels.get(issue.number), refs, branchPrs);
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

/**
 * How long to wait until no workflow run has been active for `quietMs`. A run that is not completed, or one
 * that completed less than `quietMs` ago, keeps the repository unsettled.
 */
export function settleWait(runs, now, quietMs = 120000, pollMs = 30000) {
  if (runs.some((r) => r.status !== "completed")) return { settled: false, waitMs: pollMs };
  const last = Math.max(0, ...runs.map((r) => Date.parse(r.updatedAt)));
  const remaining = last + quietMs - now;
  return remaining <= 0 ? { settled: true, waitMs: 0 } : { settled: false, waitMs: Math.min(pollMs, remaining) };
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function retrying(label, fn) {
  for (;;) {
    try {
      return fn();
    } catch (error) {
      console.error(`${label}: ${String(error.message).split("\n")[0]}; retrying in 60 s`);
      await sleep(60000);
    }
  }
}

async function watch() {
  const runs = () =>
    JSON.parse(
      execFileSync("gh", ["run", "list", "--limit", "50", "--json", "status,updatedAt"], { encoding: "utf8" }),
    );
  console.error("waiting until no workflow run has been active for 2 minutes");
  for (;;) {
    const { settled, waitMs } = await retrying("run list", () => settleWait(runs(), Date.now()));
    if (settled) break;
    await sleep(waitMs);
  }
  console.error("workflows settled; waiting for a ready issue");
  for (;;) {
    const result = await retrying("next", next);
    if (result.issue) return result;
    await sleep(60000);
  }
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
  if (!verdict.approvedOnHead) blockers.push(verdict.approved ? "approval is for an older commit" : "not approved");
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
  const body = [
    "## Problem",
    "Depends on #99 in prose, see #37.",
    "### Relations of the API",
    "- Depends on: #98",
    "## Relations",
    "- Originating PR: https://github.com/o/r/pull/51 (and https://github.com/x/y/pull/9)",
    "- Originating branch: `feat/issue-3-x`",
    "- Depends on: #34, #12 and a&#39;",
    "## Notes",
    "- Depends on: #77",
  ].join("\n");
  assert.deepEqual(parseRelations(body, "o", "r"), {
    originPrs: [51],
    originBranch: "feat/issue-3-x",
    dependsOn: [34, 12],
  });
  const form =
    "### Problem\n\nx\n\n### Relations\n\n- Originating PR: #5\n- Depends on: #6\n\n### Notes\n\n- Depends on: #7";
  assert.deepEqual(parseRelations(form, "o", "r"), { originPrs: [5], originBranch: null, dependsOn: [6] });
  assert.deepEqual(parseRelations("### Relations\n\n_No response_", "o", "r").dependsOn, []);
  const empty = "## Relations\n\n- Originating PR:\n- Originating branch:\n- Depends on: #5";
  assert.deepEqual(parseRelations(empty, "o", "r"), { originPrs: [], originBranch: null, dependsOn: [5] });
  const hint = "## Relations\n\n<!-- hint:\n- Originating PR: #9\n- Depends on: #8\n-->\n- Depends on: #3";
  assert.deepEqual(parseRelations(hint, "o", "r"), { originPrs: [], originBranch: null, dependsOn: [3] });
  assert.deepEqual(parseRelations("Depends on #31.", "o", "r"), { originPrs: [], originBranch: null, dependsOn: [] });
  const none = { originPrs: [], originBranch: null, dependsOn: [] };
  const rel = (over) => ({ ...none, ...over });
  const issue = (over = {}) => ({
    number: 1,
    createdAt: "2026-01-02",
    author: { login: AUTHOR },
    labels: { nodes: [{ name: "enhancement" }] },
    comments: { nodes: [] },
    closedByPullRequestsReferences: { nodes: [] },
    ...over,
  });
  const pr = (state) => ({ kind: "PullRequest", state });
  const is = (state, reason) => ({ kind: "Issue", state, reason });
  const skip = (i, r = none, refs = {}, branchPrs = {}) => skipReason(i, r, refs, branchPrs);
  assert.equal(skip(issue()), null);
  assert.equal(skip(issue(), rel({ originPrs: [31] }), { 31: pr("MERGED") }), null);
  assert.match(skip(issue(), rel({ originPrs: [31] }), { 31: pr("OPEN") }), /#31 is OPEN/);
  assert.match(skip(issue(), rel({ originPrs: [31] }), { 31: pr("CLOSED") }), /#31 is CLOSED/);
  assert.match(skip(issue(), rel({ originPrs: [31] }), { 31: is("OPEN") }), /not a pull request/);
  assert.equal(skip(issue(), rel({ originBranch: "b" }), {}, { b: { number: 5, state: "MERGED" } }), null);
  assert.match(skip(issue(), rel({ originBranch: "b" }), {}, { b: { number: 5, state: "OPEN" } }), /PR #5 is OPEN/);
  assert.match(skip(issue(), rel({ originBranch: "b" }), {}, { b: null }), /no PR yet/);
  assert.equal(skip(issue(), rel({ dependsOn: [34, 20] }), { 34: is("CLOSED", "COMPLETED"), 20: pr("MERGED") }), null);
  assert.match(skip(issue(), rel({ dependsOn: [34] }), { 34: is("OPEN") }), /waits for issue #34/);
  assert.match(skip(issue(), rel({ dependsOn: [34] }), { 34: is("CLOSED", "NOT_PLANNED") }), /closed as NOT_PLANNED/);
  assert.match(skip(issue(), rel({ dependsOn: [34] }), { 34: is("CLOSED", "DUPLICATE") }), /closed as DUPLICATE/);
  assert.match(skip(issue(), rel({ dependsOn: [34] }), { 34: is("CLOSED") }), /closed as unknown/);
  assert.equal(skip(issue(), rel({ dependsOn: [34] }), { 34: is("CLOSED", "COMPLETED") }), null);
  assert.match(skip(issue(), rel({ dependsOn: [20] }), { 20: pr("OPEN") }), /waits for PR #20/);
  assert.match(skip(issue(), rel({ dependsOn: [404] })), /#404 not found/);
  assert.match(skip(issue({ author: { login: "x" } })), /author/);
  assert.match(skip(issue({ labels: { nodes: [{ name: "question" }] } })), /label/);
  assert.match(skip(issue({ labels: { nodes: [{ name: "enhancement" }, { name: "help wanted" }] } })), /needs a human/);
  assert.match(skip(issue({ closedByPullRequestsReferences: { nodes: [{ number: 9, state: "OPEN" }] } })), /#9/);
  assert.match(
    skip(issue({ comments: { nodes: [{ author: { login: AUTHOR }, body: `${STUCK_MARKER} x` }] } })),
    /stuck/,
  );
  assert.equal(skip(issue({ comments: { nodes: [{ author: { login: "y" }, body: STUCK_MARKER }] } })), null);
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
  const t = Date.parse("2026-12-01T12:00:00Z");
  const at = (s) => new Date(t - s * 1000).toISOString();
  const run = (status, ago) => ({ status, updatedAt: at(ago) });
  assert.deepEqual(settleWait([], t), { settled: true, waitMs: 0 });
  assert.deepEqual(settleWait([run("completed", 300), run("completed", 130)], t), { settled: true, waitMs: 0 });
  assert.deepEqual(settleWait([run("completed", 90), run("completed", 500)], t), { settled: false, waitMs: 30000 });
  assert.deepEqual(settleWait([run("completed", 119)], t), { settled: false, waitMs: 1000 });
  assert.deepEqual(settleWait([run("completed", 500), run("in_progress", 500)], t), { settled: false, waitMs: 30000 });
  assert.equal(settleWait([run("queued", 0)], t).settled, false);
  assert.equal(settleWait([run("waiting", 0)], t).settled, false);
  return { selftest: "ok" };
}

const [cmd, arg] = process.argv.slice(2);
const run = { next, watch, pr: () => pr(arg), selftest }[cmd];
if (!run || (cmd === "pr" && !arg)) {
  console.error("usage: issue-loop.mjs next | watch | pr <number> | selftest");
  process.exit(2);
}
console.log(JSON.stringify(await run(), null, 2));
