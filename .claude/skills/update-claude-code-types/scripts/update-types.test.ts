// oxlint-disable landmines/no-scripts-directory -- the test sits beside the skill's executable script, which lives in scripts/
import assert from "node:assert/strict";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { delimiter, join, resolve } from "node:path";
import { afterEach, test } from "node:test";
import { formatted, generated, update, updateReadme } from "./update-types.ts";

const ROOT = resolve(import.meta.dirname, "../../../..");
const PACKAGE_README = "packages/vitest-plugin-claude-code-mod/README.md";
const README = readFileSync(join(ROOT, PACKAGE_README), "utf8");
const PIN = readFileSync(join(ROOT, "claude-code.version"), "utf8").trim();
const STUB_VERSION = "9.8.7";
const STUB = `#!/bin/sh
if [ "$1" = --version ]; then
  echo "${STUB_VERSION} (Claude Code)"
  exit 0
fi
if [ -f "$TMPDIR/declaration" ]; then
  target="$TMPDIR/claude-$(id -u)/bundled-skills/${STUB_VERSION}/hash/plugin-authoring/types"
  mkdir -p "$target"
  cp "$TMPDIR/declaration" "$target/claude-code.d.ts"
fi
echo "Not logged in"
exit 1
`;

const savedPath = process.env.PATH;
const savedTmpdir = process.env.TMPDIR;
const folders: Array<string> = [];

function restore(name: string, value: string | undefined): void {
  if (value === undefined) {
    delete process.env[name];
  } else {
    process.env[name] = value;
  }
}

afterEach(() => {
  restore("PATH", savedPath);
  restore("TMPDIR", savedTmpdir);

  for (const path of folders.splice(0)) {
    rmSync(path, { recursive: true, force: true });
  }
});

function folder(): string {
  const path = mkdtempSync(join(tmpdir(), "update-types-"));

  folders.push(path);

  return path;
}

function declaration(version: string): string {
  return `// Written by Claude Code ${version}.\ndeclare module 'claude-code' {}\ndeclare module 'claude-code/testing' {}\n`;
}

function stubClaude(written?: string): void {
  const bin = folder();
  const temp = folder();

  writeFileSync(join(bin, "claude"), STUB, { mode: 0o755 });

  if (written !== undefined) {
    writeFileSync(join(temp, "declaration"), written);
  }

  process.env.PATH = `${bin}${delimiter}${savedPath ?? ""}`;
  process.env.TMPDIR = temp;
}

function readmeText(version: string): string {
  const sentence = `Shaped as \`claude plugin test\` ${version} checks it.\n\n`;

  return `# Kit\n\n${
    sentence.repeat(3)
  }From the declaration (Claude Code ${version}).\n\n| Package | Claude Code |\n| --- | --- |\n| 0.45 | ${version} (Claude Code) |\n`;
}

function tree(readme: string): string {
  const root = folder();

  for (const path of ["types", ".changeset", "packages/vitest-plugin-claude-code-mod"]) {
    mkdirSync(join(root, path), { recursive: true });
  }

  writeFileSync(join(root, "types/claude-code.d.ts"), declaration("2.1.346"));
  writeFileSync(join(root, "claude-code.version"), "2.1.346\n");
  writeFileSync(join(root, PACKAGE_README), readme);

  return root;
}

function snapshot(root: string): Array<string> {
  return readdirSync(root, { recursive: true, encoding: "utf8" })
    .sort((x, y) => x.localeCompare(y))
    .map((path) => (statSync(join(root, path)).isFile() ? `${path}\n${readFileSync(join(root, path), "utf8")}` : path));
}

function occurrences(text: string, part: string): number {
  return text.split(part).length - 1;
}

void test("generated returns the declaration although claude is not logged in and exits 1", () => {
  stubClaude(declaration(STUB_VERSION));

  assert.equal(generated(), declaration(STUB_VERSION));
});

void test("generated reports claude's output when no declaration was written", () => {
  stubClaude();

  assert.throws(generated, /No declaration under [\s\S]*Not logged in/);
});

void test("generated rejects a declaration of another version", () => {
  stubClaude(declaration("9.8.6"));

  assert.throws(generated, /was written by Claude Code 9\.8\.6, but 9\.8\.7 is installed/);
});

void test("generated rejects a declaration without the testing module", () => {
  stubClaude(`// Written by Claude Code ${STUB_VERSION}.\ndeclare module 'claude-code' {}\n`);

  assert.throws(generated, /is not a Claude Code declaration/);
});

void test("updateReadme changes exactly the five version texts of the package README", () => {
  const updated = updateReadme(README, PIN, "98.76.54");

  assert.equal(occurrences(updated, "98.76.54"), 5);
  assert.equal(updated.replaceAll("98.76.54", PIN), README);

  for (const record of ["2.1.339", "2.1.335"]) {
    assert.ok(occurrences(README, record) > 0);
    assert.equal(occurrences(updated, record), occurrences(README, record));
  }
});

void test("updateReadme throws on a missing text", () => {
  const text = readmeText("2.1.346").replace("(Claude Code 2.1.346)", "(Claude Code)");

  assert.throws(
    () => updateReadme(text, "2.1.346", "2.1.356"),
    { message: "README.md: expected 1 x \"(Claude Code 2.1.346)\", found 0; adapt updateReadme in update-types.ts" },
  );
});

void test("updateReadme throws on a surplus text", () => {
  const text = `${readmeText("2.1.346")}\nSeen with \`claude plugin test\` 2.1.346.\n`;

  assert.throws(
    () => updateReadme(text, "2.1.346", "2.1.356"),
    {
      message:
        "README.md: expected 3 x \"`claude plugin test` 2.1.346\", found 4; adapt updateReadme in update-types.ts",
    },
  );
});

void test("updateReadme does not match a version that only starts with the old one", () => {
  assert.throws(() => updateReadme(readmeText("2.1.346"), "2.1.34", "2.1.356"), /expected 3 x .* found 0/);
});

void test("formatted pads the Compatibility table for a longer version", () => {
  const once = formatted(updateReadme(README, PIN, "2.1.1000"));

  assert.equal(formatted(once), once);
  assert.ok(once.includes("| 2.1.1000 (Claude Code) |"));
});

void test("update writes the declaration, the pin, the README and a patch changeset", () => {
  const root = tree(readmeText("2.1.346"));

  assert.equal(update(root, declaration("2.1.356")), "2.1.356");
  assert.equal(readFileSync(join(root, "types/claude-code.d.ts"), "utf8"), declaration("2.1.356"));
  assert.equal(readFileSync(join(root, "claude-code.version"), "utf8"), "2.1.356\n");
  assert.equal(readFileSync(join(root, PACKAGE_README), "utf8"), formatted(readmeText("2.1.356")));
  assert.deepEqual(readdirSync(join(root, ".changeset")), ["types-claude-code-2-1-356.md"]);

  const changeset = readFileSync(join(root, ".changeset/types-claude-code-2-1-356.md"), "utf8");

  assert.equal(formatted(changeset), changeset);
  assert.match(changeset, /^"@kwitsch\/vitest-plugin-claude-code-mod": patch$/m);
  assert.match(changeset, /names Claude Code 2\.1\.356, the version/);
});

void test("update replaces a pending changeset and keeps its edited bump", () => {
  const root = tree(readmeText("2.1.346"));
  const pending = join(root, ".changeset/types-claude-code-2-1-346.md");

  writeFileSync(
    pending,
    "---\n\"@kwitsch/vitest-plugin-claude-code-mod\": minor\n---\n\nThe kit follows Claude Code 2.1.346.\n",
  );

  update(root, declaration("2.1.356"));

  assert.equal(existsSync(pending), false);
  assert.equal(
    readFileSync(join(root, ".changeset/types-claude-code-2-1-356.md"), "utf8"),
    "---\n\"@kwitsch/vitest-plugin-claude-code-mod\": minor\n---\n\nThe kit follows Claude Code 2.1.356.\n",
  );
});

void test("update changes nothing when the README is not as expected", () => {
  const root = tree("# Kit\n");
  const before = snapshot(root);

  assert.throws(() => update(root, declaration("2.1.356")), /README\.md: expected 3 x/);
  assert.deepEqual(snapshot(root), before);
});

void test("update rejects a pin that is not a version", () => {
  const root = tree(readmeText("2.1.346"));

  writeFileSync(join(root, "claude-code.version"), "latest\n");

  assert.throws(() => update(root, declaration("2.1.356")), /claude-code\.version is not X\.Y\.Z/);
});

void test("update writes only the declaration for an equal version", () => {
  const root = tree("# Kit\n");
  const refreshed = `${declaration("2.1.346")}// refreshed\n`;

  assert.equal(update(root, refreshed), "2.1.346");
  assert.equal(readFileSync(join(root, "types/claude-code.d.ts"), "utf8"), refreshed);
  assert.equal(readFileSync(join(root, "claude-code.version"), "utf8"), "2.1.346\n");
  assert.equal(readFileSync(join(root, PACKAGE_README), "utf8"), "# Kit\n");
  assert.deepEqual(readdirSync(join(root, ".changeset")), []);
});
