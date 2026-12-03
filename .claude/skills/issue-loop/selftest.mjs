import assert from "node:assert/strict";
import { checkSummary, parsePartial, reviewVerdict, settleWait } from "./checks.mjs";
import { AUTHOR, order, parseRelations, skipReason, STUCK_MARKER } from "./relations.mjs";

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

const a = (login, state, oid = "h") => ({ author: { login }, state, commit: { oid } });

const six = (b) => assert.deepEqual(parseRelations(b, "o", "r").dependsOn, [6]);

export function selftest() {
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

  const fenced = "## Problem\n\n```md\n### Relations\n- Depends on: #9\n```\n\n### Relations\n\n- Depends on: #6";

  assert.deepEqual(parseRelations(fenced, "o", "r"), { originPrs: [], originBranch: null, dependsOn: [6] });

  assert.deepEqual(parseRelations(fenced.replaceAll("\n", "\r\n"), "o", "r").dependsOn, [6]);

  const only = "## Problem\n\n~~~\n### Relations\n- Depends on: #9\n~~~";

  assert.deepEqual(parseRelations(only, "o", "r"), { originPrs: [], originBranch: null, dependsOn: [] });

  const tilde = "## Problem\n\n~~~\n```\n### Relations\n- Depends on: #9\n~~~\n\n### Relations\n- Depends on: #6";

  assert.deepEqual(parseRelations(tilde, "o", "r").dependsOn, [6]);

  const inlineFence =
    "## Problem\n\n```code``` is inline\n\n### Relations\n- Depends on: #6\n\n## Notes\n\n```js\nx\n```";

  assert.deepEqual(parseRelations(inlineFence, "o", "r").dependsOn, [6]);

  const unclosed = "## Problem\n\n```\ntext\n\n### Relations\n- Depends on: #6";

  assert.deepEqual(parseRelations(unclosed, "o", "r").dependsOn, [6]);

  const wrapped =
    "## Problem\n\n````md\n```\n### Relations\n- Depends on: #9\n```\n````\n\n### Relations\n\n- Depends on: #6";

  assert.deepEqual(parseRelations(wrapped, "o", "r").dependsOn, [6]);

  const inline =
    "## Problem\n\nUse ```code``` here.\n\n### Relations\n\n- Depends on: #6\n\n## Notes\n\nAnd ```more``` here.";

  assert.deepEqual(parseRelations(inline, "o", "r").dependsOn, [6]);

  const inside = "## Problem\n\ntext\n\n### Relations\n\n- Depends on: #6\n```\n- Depends on: #9\n```";

  assert.deepEqual(parseRelations(inside, "o", "r").dependsOn, [6]);

  const rel6 = "### Relations\n- Depends on: #6";

  six(`## Problem\n\n\`\`\`html\n<!-- example\n\`\`\`\n\n${rel6}\n\n<!-- note -->`);

  six(`## Problem\n\n<!--\n\`\`\`\n-->\n\n${rel6}\n\n## Notes\n\`\`\`\nx\n\`\`\``);

  six(`## Problem\n\n\`\`\`\ncode\n  \`\`\`\n\n${rel6}\n\n## Notes\n\`\`\`\nx\n\`\`\``);

  six(`## Problem\n\n   \`\`\`\n### Relations\n- Depends on: #9\n   \`\`\`\n\n${rel6}`);

  assert.deepEqual(parseRelations("Depends on #31.", "o", "r"), { originPrs: [], originBranch: null, dependsOn: [] });

  const none = { originPrs: [], originBranch: null, dependsOn: [] };
  const rel = (over) => ({ ...none, ...over });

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

  assert.deepEqual(settleWait([run("completed", 90), run("completed", 500)], t), { settled: false, waitMs: 30_000 });

  assert.deepEqual(settleWait([run("completed", 119)], t), { settled: false, waitMs: 1000 });

  assert.deepEqual(settleWait([run("completed", 500), run("in_progress", 500)], t), { settled: false, waitMs: 30_000 });

  assert.equal(settleWait([run("queued", 0)], t).settled, false);

  assert.equal(settleWait([run("waiting", 0)], t).settled, false);

  return { selftest: "ok" };
}
