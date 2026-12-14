import { loadProject } from "@kwitsch/rolldown-plugin-claude-code";
import { chmod, mkdir, readFile, stat, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { finalCheck } from "./final-check.js";
import { project, tempDir, writeValidTree } from "./test-utils.js";

const FILES = {
  "package.json": JSON.stringify({ name: "demo", version: "1.0.0" }),
  "hooks.template.json": JSON.stringify({
    mod: "./src/register.ts",
    hooks: { Stop: [{ hooks: [{ type: "command", command: "./src/stop.ts" }] }] },
  }),
  "src/register.ts": "export function register(): void {}\n",
  "src/stop.ts": "console.log(1);\n",
};

const SKIP_NOTICE = "[claude-code] claude not found on PATH; skipping claude plugin validate";
const HINT = /set validate: false to skip the Claude CLI check/;

type Log = (...args: Array<unknown>) => void;

async function setup(omit?: string) {
  const root = await project(FILES);

  const loaded = await loadProject({ root, hooksTemplate: "hooks.template.json" });

  const outDir = join(root, "plugin");

  await writeValidTree(outDir, loaded, omit);

  return { project: loaded, outDir, logger: { info: vi.fn<Log>(), warn: vi.fn<Log>() } };
}

async function fakeClaude(body: string) {
  const bin = await tempDir();

  const log = join(bin, "calls.log");
  const file = join(bin, "claude");

  await writeFile(file, `#!/bin/sh\necho "$@" >> "${log}"\n${body}\n`);

  await chmod(file, 0o755);

  return { bin, log };
}

const exitWith = (code: number) => `echo "fake stdout"\necho "fake stderr" >&2\nexit ${code}`;

const BIN =
  "  ❯ bin: claude.ai refuses a plugin with files in its bin/ folder, though Claude Code loads it. To publish there, move the files to another folder and run them by path.";

const report = (extra: ReadonlyArray<string>, ...warnings: ReadonlyArray<string>) =>
  [
    `⚠ Found ${warnings.length} warning:`,
    "",
    ...warnings,
    "",
    "Provides:",
    "",
    "  ❯ bin: hello.sh",
    "",
    ...extra,
    "✘ Validation failed (--strict treats warnings as errors)",
  ].map((line) => `echo "${line}"`).join("\n") + "\nexit 1";

async function withBin() {
  const root = await project({ ...FILES, "src/bin/hello.ts": "console.log(1);\n" });

  const loaded = await loadProject({
    root,
    hooksTemplate: "hooks.template.json",
    scripts: { bin: ["src/bin/hello.ts"] },
  });

  const outDir = join(root, "plugin");

  await writeValidTree(outDir, loaded);

  return { project: loaded, outDir, logger: { info: vi.fn<Log>(), warn: vi.fn<Log>() } };
}

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("finalCheck", () => {
  it("sets mode 0755 on script outputs", async () => {
    const { project: loaded, outDir, logger } = await setup();

    const script = join(outDir, "hooks/stop.mjs");

    expect((await stat(script)).mode & 0o777).toBe(0o644);

    await finalCheck(loaded, { outDir, strict: true, validate: false }, logger);

    expect((await stat(script)).mode & 0o777).toBe(0o755);
  });

  it("aborts when an entry output is missing", async () => {
    const { project: loaded, outDir, logger } = await setup("hooks/stop.mjs");

    await expect(finalCheck(loaded, { outDir, strict: true, validate: false }, logger)).rejects.toThrow(
      /\[claude-code\] 1 problem[\s\S]*path-missing/,
    );
  });
});

describe("validate", () => {
  it("false never invokes the CLI", async () => {
    const { project: loaded, outDir, logger } = await setup();

    const { bin, log } = await fakeClaude(exitWith(0));

    vi.stubEnv("PATH", bin);

    await expect(finalCheck(loaded, { outDir, strict: true, validate: false }, logger)).resolves.toBeUndefined();

    await expect(readFile(log, "utf8")).rejects.toThrow(/ENOENT/);
  });

  it("\"auto\" without claude on PATH skips with a notice", async () => {
    const { project: loaded, outDir, logger } = await setup();

    vi.stubEnv("PATH", await tempDir());

    await expect(finalCheck(loaded, { outDir, strict: true, validate: "auto" }, logger)).resolves.toBeUndefined();

    expect(logger.info).toHaveBeenCalledTimes(1);
    expect(logger.info).toHaveBeenCalledWith(SKIP_NOTICE);
  });

  it("true without claude on PATH aborts", async () => {
    const { project: loaded, outDir, logger } = await setup();

    vi.stubEnv("PATH", await tempDir());

    const run = finalCheck(loaded, { outDir, strict: true, validate: true }, logger);

    await expect(run).rejects.toThrow(/claude not found on PATH/);

    await expect(run).rejects.toThrow(HINT);
  });

  it.each([true, "auto"] as const)("%s passes when claude exits 0", async (validate) => {
    const { project: loaded, outDir, logger } = await setup();

    const { bin, log } = await fakeClaude(exitWith(0));

    vi.stubEnv("PATH", bin);

    await expect(finalCheck(loaded, { outDir, strict: true, validate }, logger)).resolves.toBeUndefined();

    expect(await readFile(log, "utf8")).toBe(`plugin validate --strict ${outDir}\n`);

    expect(logger.info).not.toHaveBeenCalled();
  });

  it("\"auto\" aborts when a found claude exits non-zero", async () => {
    const { project: loaded, outDir, logger } = await setup();

    const { bin } = await fakeClaude(exitWith(1));

    vi.stubEnv("PATH", bin);

    await expect(finalCheck(loaded, { outDir, strict: true, validate: "auto" }, logger)).rejects.toThrow(
      /\[claude-code\] 1 problem\n {2}error {2}claude plugin validate --strict exited with code 1\n {4}fake stdout\n {4}fake stderr\n {4}set validate: false to skip the Claude CLI check$/,
    );
  });

  it("aborts when claude ends without an exit code", async () => {
    const { project: loaded, outDir, logger } = await setup();

    const { bin } = await fakeClaude("kill -TERM $$");

    vi.stubEnv("PATH", bin);

    const run = finalCheck(loaded, { outDir, strict: true, validate: true }, logger);

    await expect(run).rejects.toThrow(/did not finish \(terminated by SIGTERM\)/);

    await expect(run).rejects.toThrow(HINT);
  });

  describe("bin/ folder warning of claude plugin validate", () => {
    it("is only a logged warning", async () => {
      const { project: loaded, outDir, logger } = await withBin();

      const { bin } = await fakeClaude(report([], BIN));

      vi.stubEnv("PATH", bin);

      await expect(finalCheck(loaded, { outDir, strict: true, validate: true }, logger)).resolves.toBeUndefined();

      expect(logger.warn).toHaveBeenCalledOnce();
    });

    it("still fails the build for any other warning next to it", async () => {
      const { project: loaded, outDir, logger } = await withBin();

      const { bin } = await fakeClaude(report([], BIN, "  ❯ hooks: something else is wrong"));

      vi.stubEnv("PATH", bin);

      await expect(finalCheck(loaded, { outDir, strict: true, validate: true }, logger)).rejects.toThrow(
        /exited with code 1/,
      );

      expect(logger.warn).not.toHaveBeenCalled();
    });

    it("still fails the build when the strict footer is missing", async () => {
      const { project: loaded, outDir, logger } = await withBin();

      const { bin } = await fakeClaude(`${report([], BIN).replace(/echo "✘[^\n]*\n/, "")}`);

      vi.stubEnv("PATH", bin);

      await expect(finalCheck(loaded, { outDir, strict: true, validate: true }, logger)).rejects.toThrow(
        /exited with code 1/,
      );
    });

    it("still fails the build for an error next to it", async () => {
      const { project: loaded, outDir, logger } = await withBin();

      const { bin } = await fakeClaude(report(["✘ manifest is invalid"], BIN));

      vi.stubEnv("PATH", bin);

      await expect(finalCheck(loaded, { outDir, strict: true, validate: true }, logger)).rejects.toThrow(
        /exited with code 1/,
      );
    });
  });
});

async function setupWith(extra: Record<string, string>, files: Record<string, string>) {
  const root = await project({ ...FILES, ...extra });

  const loaded = await loadProject({ root, hooksTemplate: "hooks.template.json", files });

  const outDir = join(root, "plugin");

  await writeValidTree(outDir, loaded);

  return { project: loaded, outDir, logger: { info: vi.fn<Log>(), warn: vi.fn<Log>() } };
}

async function put(outDir: string, file: string) {
  await mkdir(dirname(join(outDir, file)), { recursive: true });

  await writeFile(join(outDir, file), "");
}

async function writePackage(root: string, pluginBuild: unknown) {
  await writeFile(join(root, "package.json"), JSON.stringify({ name: "demo", version: "1.0.0", pluginBuild }));
}

describe("layout allowlist", () => {
  it("accepts files targets and assets-folder files", async () => {
    const { project: loaded, outDir, logger } = await setupWith(
      { "data.txt": "x\n", "assets/notes/guide.md": "# Guide\n" },
      { "data/x.txt": "data.txt" },
    );

    expect(loaded.files.map((file) => file.output)).toEqual(["data/x.txt"]);
    expect(loaded.assets).toEqual(["notes/guide.md"]);

    await put(outDir, "data/x.txt");

    await put(outDir, "notes/guide.md");

    await expect(finalCheck(loaded, { outDir, strict: true, validate: false }, logger)).resolves.toBeUndefined();

    expect(logger.warn).not.toHaveBeenCalled();
  });

  it("rejects an undeclared file", async () => {
    const { project: loaded, outDir, logger } = await setup();

    await put(outDir, "notes.txt");

    await expect(finalCheck(loaded, { outDir, strict: true, validate: false }, logger)).rejects.toThrow(
      /file-stray[\s\S]*"notes.txt"/,
    );
  });

  it("warns about a redundant pluginBuild.assets entry without strict", async () => {
    const { project: loaded, outDir, logger } = await setup();

    await writePackage(loaded.root, { assets: ["hooks/register.js"] });

    await expect(finalCheck(loaded, { outDir, strict: false, validate: false }, logger)).resolves.toBeUndefined();

    expect(logger.warn).toHaveBeenCalledOnce();
    expect(logger.warn.mock.calls[0]?.[0]).toEqual(expect.stringContaining("asset-redundant"));
    expect(logger.warn.mock.calls[0]?.[0]).toEqual(expect.stringContaining("pluginBuild.assets[0]"));
  });

  it("rejects a redundant pluginBuild.assets entry under strict", async () => {
    const { project: loaded, outDir, logger } = await setup();

    await writePackage(loaded.root, { assets: ["hooks/register.js"] });

    await expect(finalCheck(loaded, { outDir, strict: true, validate: false }, logger)).rejects.toThrow(
      /asset-redundant/,
    );
  });

  it("accepts a file named only by pluginBuild.assets", async () => {
    const { project: loaded, outDir, logger } = await setup();

    await writePackage(loaded.root, { assets: ["notes.txt"] });

    await put(outDir, "notes.txt");

    await expect(finalCheck(loaded, { outDir, strict: true, validate: false }, logger)).resolves.toBeUndefined();

    expect(logger.warn).not.toHaveBeenCalled();
  });

  it("rejects a test file from files unless pluginBuild.assets names it exactly", async () => {
    const { project: loaded, outDir, logger } = await setupWith(
      { "data.json": "{}\n" },
      { "data/x.test.json": "data.json" },
    );

    await put(outDir, "data/x.test.json");

    await expect(finalCheck(loaded, { outDir, strict: true, validate: false }, logger)).rejects.toThrow(
      /file-stray[\s\S]*"data\/x.test.json"[\s\S]*a test file/,
    );

    await writePackage(loaded.root, { assets: ["data/x.test.json"] });

    await expect(finalCheck(loaded, { outDir, strict: true, validate: false }, logger)).resolves.toBeUndefined();

    expect(logger.warn).not.toHaveBeenCalled();
  });
});
