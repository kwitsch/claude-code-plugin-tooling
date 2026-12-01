const FAILED = new Set(["FAILURE", "TIMED_OUT", "CANCELLED", "ACTION_REQUIRED", "STARTUP_FAILURE", "ERROR"]);

/** Latest decisive review per reviewer. COMMENTED does not change a verdict, DISMISSED clears it. */
export function reviewVerdict(reviews, headOid) {
  const latest = new Map();

  for (const r of reviews) {
    const who = r.author?.login ?? "ghost";

    if (r.state === "APPROVED" || r.state === "CHANGES_REQUESTED") {
      latest.set(who, r);
    } else if (r.state === "DISMISSED") {
      latest.delete(who);
    }
  }

  const all = [...latest.values()];
  const approvals = all.filter((r) => r.state === "APPROVED");

  return {
    approved: approvals.length > 0,
    approvedOnHead: approvals.some((r) => r.commit?.oid === headOid),
    changesRequestedBy: all.flatMap((r) => (r.state === "CHANGES_REQUESTED" ? [r.author?.login] : [])),
  };
}

export function checkSummary(contexts) {
  const pending = [];
  const failed = [];

  for (const c of contexts) {
    const label = c.name ?? c.context;

    if (c.__typename === "CheckRun") {
      if (c.status !== "COMPLETED") {
        pending.push(label);
      } else if (FAILED.has(c.conclusion)) {
        failed.push(label);
      }
    } else if (c.state === "PENDING" || c.state === "EXPECTED") {
      pending.push(label);
    } else if (FAILED.has(c.state)) {
      failed.push(label);
    }
  }

  return { pending, failed };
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

/**
 * How long to wait until no workflow run has been active for `quietMs`. A run that is not completed, or one
 * that completed less than `quietMs` ago, keeps the repository unsettled.
 */
export function settleWait(runs, now, quietMs = 120_000, pollMs = 30_000) {
  if (runs.some((r) => r.status !== "completed")) {
    return { settled: false, waitMs: pollMs };
  }

  const last = Math.max(0, ...runs.map((r) => Date.parse(r.updatedAt)));
  const remaining = last + quietMs - now;

  return remaining <= 0 ? { settled: true, waitMs: 0 } : { settled: false, waitMs: Math.min(pollMs, remaining) };
}
