#!/usr/bin/env node
// oxlint-disable eslint/no-console -- this CLI reports through stdout (JSON result) and stderr (progress)
import { execFileSync } from "node:child_process";
import { setTimeout as sleep } from "node:timers/promises";
import { checkSummary, parsePartial, reviewVerdict, settleWait } from "./checks.mjs";
import { AUTHOR, LABELS, order, parseRelations, skipReason } from "./relations.mjs";
import { selftest } from "./selftest.mjs";

function gql(query, vars = {}) {
  const args = ["api", "graphql", "-f", `query=${query}`];

  for (const [k, v] of Object.entries(vars)) {
    args.push(typeof v === "number" ? "-F" : "-f", `${k}=${v}`);
  }

  try {
    return JSON.parse(execFileSync("gh", args, { encoding: "utf8", maxBuffer: 64 << 20 })).data;
  } catch (error) {
    const partial = parsePartial(error.stdout);

    if (partial) {
      return partial;
    }

    throw error;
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
  const branches = [...new Set([...rels.values()].flatMap((r) => (r.originBranch ? [r.originBranch] : [])))];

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

    if (reason) {
      skipped.push({ number: issue.number, reason });
    } else {
      eligible.push(issue);
    }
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

async function retrying(label, fn) {
  for (;;) {
    try {
      return fn();
    } catch (error) {
      console.error(`${label}: ${String(error.message).split("\n")[0]}; retrying in 60 s`);

      await sleep(60_000);
    }
  }
}

const listRuns = () =>
  JSON.parse(
    execFileSync("gh", ["run", "list", "--limit", "50", "--json", "status,updatedAt"], { encoding: "utf8" }),
  );

async function watch() {
  console.error("waiting until no workflow run has been active for 2 minutes");

  for (;;) {
    const { settled, waitMs } = await retrying("run list", () => settleWait(listRuns(), Date.now()));

    if (settled) {
      break;
    }

    await sleep(waitMs);
  }

  console.error("workflows settled; waiting for a ready issue");

  for (;;) {
    const result = await retrying("next", next);

    if (result.issue) {
      return result;
    }

    await sleep(60_000);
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

  if (p.state !== "OPEN") {
    blockers.push(`state ${p.state}`);
  }

  if (p.isDraft) {
    blockers.push("draft");
  }

  if (p.mergeable !== "MERGEABLE") {
    blockers.push(`mergeable ${p.mergeable}`);
  }

  if (!contexts.some((c) => c.name === "Gitar")) {
    blockers.push("Gitar has not started on this head commit yet");
  }

  if (checks.pending.length) {
    blockers.push(`checks running: ${checks.pending.join(", ")}`);
  }

  if (checks.failed.length) {
    blockers.push(`checks failed: ${checks.failed.join(", ")}`);
  }

  if (unresolvedThreads.length) {
    blockers.push(`${unresolvedThreads.length} unresolved review thread(s)`);
  }

  if (verdict.changesRequestedBy.length) {
    blockers.push(`changes requested by ${verdict.changesRequestedBy.join(", ")}`);
  }

  if (!verdict.approvedOnHead) {
    blockers.push(verdict.approved ? "approval is for an older commit" : "not approved");
  }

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

const [cmd, arg] = process.argv.slice(2);
const run = { next, watch, pr: () => pr(arg), selftest }[cmd];

if (!run || (cmd === "pr" && !arg)) {
  console.error("usage: issue-loop.mjs next | watch | pr <number> | selftest");

  process.exit(2);
}

console.log(JSON.stringify(await run(), null, 2));
