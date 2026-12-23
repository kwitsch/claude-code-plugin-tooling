import type { Issue } from "@kwitsch/claude-code-plugin-core";
import { validateLayout } from "@kwitsch/claude-code-plugin-core";
import type { LoadedProject } from "@kwitsch/rolldown-plugin-claude-code";
import { formatProblems, issueLine } from "@kwitsch/rolldown-plugin-claude-code";
import { execFile } from "node:child_process";
import { chmod, readFile } from "node:fs/promises";
import { join } from "node:path";
import { promisify } from "node:util";
import type { Logger } from "tsdown";

export interface FinalCheckOptions {
  /** Absolute plugin output root. */
  readonly outDir: string;
  readonly strict: boolean;
  readonly validate: boolean | "auto";
}

const VALIDATE_TIMEOUT_MS = 30_000;

const BIN_WARNING = /^bin: .*\bbin\/ folder/;

const STRICT_FOOTER = "Validation failed (--strict treats warnings as errors)";

function onlyBinWarning(output: ReadonlyArray<string>): boolean {
  const warnings: Array<string> = [];

  let inWarnings = false;

  let sawFooter = false;

  for (const raw of output) {
    const line = raw.trim();

    if (line.startsWith("✘")) {
      if (line.replace(/^✘\s*/, "") !== STRICT_FOOTER) {
        return false;
      }

      sawFooter = true;

      continue;
    }

    if (/^⚠\s+Found \d+ warnings?:$/.test(raw)) {
      inWarnings = true;

      continue;
    }

    if (!/^\s/.test(raw)) {
      inWarnings = false;

      continue;
    }

    if (inWarnings && line.startsWith("❯ ")) {
      warnings.push(line.slice(2));
    }
  }

  return sawFooter && warnings.length > 0 && warnings.every((warning) => BIN_WARNING.test(warning));
}

function validateError(headline: string, output: ReadonlyArray<string>) {
  const details = [...output, "set validate: false to skip the Claude CLI check"].map((line) => `    ${line}`);

  return new Error(`${formatProblems([headline])}\n${details.join("\n")}`);
}

export function report(issues: ReadonlyArray<Issue>, strict: boolean, logger: Pick<Logger, "warn">): void {
  if (!strict) {
    for (const issue of issues) {
      if (issue.severity === "warning") {
        logger.warn(issueLine(issue, issue.code.length));
      }
    }
  }

  const fatal = strict ? issues : issues.filter((issue) => issue.severity === "error");

  if (fatal.length > 0) {
    const width = Math.max(...fatal.map((issue) => issue.code.length));

    throw new Error(formatProblems(fatal.map((issue) => issueLine(issue, width))));
  }
}

async function runValidate(
  outDir: string,
  validate: true | "auto",
  logger: Pick<Logger, "info" | "warn">,
) {
  const run = promisify(execFile)("claude", ["plugin", "validate", "--strict", outDir], {
    timeout: VALIDATE_TIMEOUT_MS,
  });

  run.child.stdin?.end();

  try {
    await run;
  } catch (error) {
    if (!(error instanceof Error)) {
      throw error;
    }

    const { code, stdout = "", stderr = "", killed, signal } = error as Omit<NodeJS.ErrnoException, "code"> & {
      code?: number | string;
      stdout?: string;
      stderr?: string;
      killed?: boolean;
      signal?: string;
    };

    if (code === "ENOENT") {
      if (validate === "auto") {
        logger.info("[claude-code] claude not found on PATH; skipping claude plugin validate");

        return;
      }

      throw validateError("error  claude not found on PATH; validate: true requires the Claude Code CLI", []);
    }

    const output = `${stdout}\n${stderr}`.split("\n").filter((line) => line.trim() !== "");

    if (typeof code === "number" && onlyBinWarning(output)) {
      logger.warn(
        "[claude-code] claude plugin validate warns about the bin/ folder; the files in it are shipped on purpose, so the build goes on",
      );

      return;
    }

    if (typeof code === "number") {
      throw validateError(`error  claude plugin validate --strict exited with code ${code}`, output);
    }

    if (killed || signal) {
      const reason = killed ? `timed out after ${VALIDATE_TIMEOUT_MS / 1000} s` : `terminated by ${signal}`;

      throw validateError(`error  claude plugin validate --strict did not finish (${reason})`, output);
    }

    throw error;
  }
}

export async function finalCheck(
  project: LoadedProject,
  options: FinalCheckOptions,
  logger: Pick<Logger, "info" | "warn">,
): Promise<void> {
  const { outDir, strict, validate } = options;

  await Promise.all(
    project.entries.filter((entry) => entry.kind === "script").map((entry) =>
      chmod(join(outDir, entry.output), 0o755).catch((error: unknown) => {
        if (!(error instanceof Error && "code" in error && error.code === "ENOENT")) {
          throw error;
        }
      })
    ),
  );

  if (project.manifest !== undefined) {
    const pkg: unknown = JSON.parse(await readFile(join(project.root, "package.json"), "utf8"));
    const pluginBuild: unknown = typeof pkg === "object" && pkg !== null && "pluginBuild" in pkg
      ? pkg.pluginBuild
      : undefined;
    const allow: unknown = typeof pluginBuild === "object" && pluginBuild !== null && "assets" in pluginBuild
      ? pluginBuild.assets
      : undefined;

    report(
      await validateLayout({
        outDir,
        manifest: project.manifest,
        entries: project.entries,
        stray: { copies: [...project.files.map((file) => file.output), ...project.assets], allow },
      }),
      strict,
      logger,
    );
  }

  if (validate === false) {
    return;
  }

  await runValidate(outDir, validate, logger);
}
