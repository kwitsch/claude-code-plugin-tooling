import { readFileSync } from "node:fs";
import { basename } from "node:path";

type Status = "pass" | "fail";

interface VitestReport {
  testResults: Array<{ name: string; assertionResults: Array<{ title: string; status: string }> }>;
}

function isReport(value: unknown): value is VitestReport {
  return typeof value === "object" && value !== null && "testResults" in value && Array.isArray(value.testResults);
}

export function parseBinary(text: string): Map<string, Status> {
  const out = new Map<string, Status>();
  let file = "";

  for (const line of text.split("\n")) {
    const f = /^(\S+\.test\.tsx?):$/.exec(line);

    if (f?.[1]) {
      file = f[1];
    }

    const t = /^\((pass|fail)\) (.*?)(?: \[[\d.]+m?s\])?$/.exec(line);

    if (t?.[1] === "pass" || t?.[1] === "fail") {
      out.set(`${file}::${t[2]}`, t[1]);
    }
  }

  return out;
}

export function parseVitest(report: VitestReport): Map<string, Status> {
  const out = new Map<string, Status>();

  for (const f of report.testResults) {
    for (const a of f.assertionResults) {
      out.set(`${basename(f.name)}::${a.title}`, a.status === "passed" ? "pass" : "fail");
    }
  }

  return out;
}

export function diff(vitest: Map<string, Status>, binary: Map<string, Status>): Array<string> {
  const files = new Set([...binary.keys()].map((k) => k.split("::")[0]));
  const rows: Array<string> = [];

  if (binary.size === 0) {
    return ["the claude plugin test output has no test result"];
  }

  for (const [k, s] of vitest) {
    if (files.has(k.split("::")[0]) && binary.get(k) !== s) {
      rows.push(`${k}: vitest ${s}, binary ${binary.get(k) ?? "missing"}`);
    }
  }

  for (const [k, s] of binary) {
    if (!vitest.has(k)) {
      rows.push(`${k}: vitest missing, binary ${s}`);
    }
  }

  return rows;
}

if (import.meta.main) {
  const [vitestPath = "", binaryPath = ""] = process.argv.slice(2);
  const report: unknown = JSON.parse(readFileSync(vitestPath, "utf8"));

  if (!isReport(report)) {
    process.stderr.write("The Vitest report has no testResults.\n");

    process.exit(1);
  }

  const rows = diff(parseVitest(report), parseBinary(readFileSync(binaryPath, "utf8")));

  if (rows.length > 0) {
    process.stderr.write(`Vitest and claude plugin test differ:\n${rows.join("\n")}\n`);

    process.exit(1);
  }

  process.stdout.write("Vitest and claude plugin test agree.\n");
}
