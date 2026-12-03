#!/usr/bin/env node
// oxlint-disable eslint/no-console -- this CLI reports through stdout and stderr
import assert from "node:assert/strict";
import { readFileSync, writeFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { parseRelations } from "../issue-loop/relations.mjs";

const BLOCK = /^[|>]-?$/;
const TOP_LEVEL = /^(name|description|title|labels|type):[ \t]*(\S.*)$/;
const ITEM_TYPE = /^\s+- type:\s*(\S+)\s*$/;
const ITEM_KEY = /^\s+(attributes|validations|id|label|required|description|value|options):[ \t]*(.*)$/;
const RELATIONS_HEADING = /^#{2,3} Relations[ \t]*$/m;
const RELATIONS_LINE = /^- (?:(Originating PR|Depends on): #\d+(?:, #\d+)*|(Originating branch): \S+)[ \t]*$/;

const unquote = (value) => value.trim().replace(/^(["'])(.*)\1$/, "$2");

const formUrl = (kind) => new URL(`../../../.github/ISSUE_TEMPLATE/${kind}.yml`, import.meta.url);

const withLine = (line) =>
  ["name: S", "body:", "  - type: textarea", "    id: a", "    attributes:", "      label: A", line].join("\n");

/**
 * Reads the fields of a GitHub issue form: `{ id, label, required }` for each `body` item whose type is not
 * `markdown`, in file order. Throws `unrecognized line <n>: <line>` on any line outside the accepted subset.
 *
 * shortcut: parses only the issue-form subset used by .github/ISSUE_TEMPLATE (type, id, label, required; block-scalar descriptions and dropdown options skipped; any other line throws); switch to a YAML library if a form needs more
 */
export function parseForm(text) {
  const fields = [];
  let inBody = false;
  let item = null;
  let blockIndent = -1;

  const finish = () => {
    if (!item || item.type === "markdown") {
      return;
    }

    if (!item.id || !item.label) {
      throw new Error(`form item "${item.id || item.type}" needs an id and a label`);
    }

    fields.push({ id: item.id, label: item.label, required: item.required });
  };

  for (const [index, line] of text.split(/\r?\n/).entries()) {
    const indent = line.length - line.trimStart().length;

    if (blockIndent >= 0 && (line.trim() === "" || indent > blockIndent)) {
      continue;
    }

    blockIndent = -1;

    if (line.trim() === "" || /^\s*#/.test(line)) {
      continue;
    }

    const top = indent === 0 ? TOP_LEVEL.exec(line) : null;

    if (top) {
      blockIndent = BLOCK.test(top[2]) ? 0 : -1;

      continue;
    }

    if (indent === 0 && /^body:\s*$/.test(line)) {
      inBody = true;

      continue;
    }

    const type = inBody && indent > 0 ? ITEM_TYPE.exec(line) : null;

    if (type) {
      finish();

      item = { type: unquote(type[1]), id: "", label: "", required: false };

      continue;
    }

    const key = item && indent > 0 ? ITEM_KEY.exec(line) : null;

    if (key) {
      const name = key[1];
      const value = key[2].trim();

      if ((name === "attributes" || name === "validations") && value === "") {
        continue;
      }

      if ((name === "id" || name === "label") && value !== "") {
        item[name] = unquote(value);

        continue;
      }

      if (name === "required" && /^(true|false)$/.test(value)) {
        item.required = value === "true";

        continue;
      }

      if (name === "options" && value === "") {
        blockIndent = indent;

        continue;
      }

      if ((name === "description" || name === "value") && BLOCK.test(value)) {
        blockIndent = indent;

        continue;
      }
    }

    throw new Error(`unrecognized line ${index + 1}: ${line}`);
  }

  finish();

  if (fields.length === 0) {
    throw new Error("form has no fields");
  }

  return fields;
}

/**
 * Renders answers (a JSON object keyed by field id) in GitHub's issue-form submission format:
 * `### <label>`, a blank line, the answer or `_No response_`, sections joined by a blank line, trailing newline.
 * Throws one error listing every problem, one per line.
 */
export function renderBody(fields, answers) {
  if (
    answers === null
    || typeof answers !== "object"
    || Array.isArray(answers)
    || Object.values(answers).some((value) => typeof value !== "string")
  ) {
    throw new Error("answers must be a JSON object of strings");
  }

  const ids = fields.map((field) => field.id);
  const problems = [];

  for (const key of Object.keys(answers)) {
    if (!ids.includes(key)) {
      problems.push(`unknown field "${key}" (fields: ${ids.join(", ")})`);
    }
  }

  for (const field of fields) {
    const answer = Object.hasOwn(answers, field.id) ? answers[field.id] : "";

    if (field.required && answer.trim() === "") {
      problems.push(`missing required field "${field.id}"`);
    }

    if (RELATIONS_HEADING.test(answer)) {
      problems.push(
        `"${field.id}" has a Relations heading line (issue-loop would read it as the Relations section)`,
      );
    }
  }

  const seen = new Set();

  for (const line of (Object.hasOwn(answers, "relations") ? answers.relations : "").split(/\r?\n/)) {
    const match = RELATIONS_LINE.exec(line);
    const key = match?.[1] ?? match?.[2];

    if (line.trim() === "") {
      continue;
    }

    if (!match) {
      problems.push(
        `"relations" line not allowed: ${line} (accepted: "- Originating PR: #N", "- Depends on: #N, #M", "- Originating branch: <name without spaces>")`,
      );
    } else if (seen.has(key)) {
      problems.push(`"relations" repeats "${key}": put all numbers on one line ("- Depends on: #3, #4")`);
    } else {
      seen.add(key);
    }
  }

  if (problems.length > 0) {
    throw new Error(problems.join("\n"));
  }

  const sections = fields.map((field) => {
    const answer = Object.hasOwn(answers, field.id) ? answers[field.id].replace(/^(\s*\n)+/, "").trimEnd() : "";

    return `### ${field.label}\n\n${answer || "_No response_"}`;
  });

  const body = `${sections.join("\n\n")}\n`;
  const own = fields.findIndex((field) => field.id === "relations");

  if (
    JSON.stringify(parseRelations(body, "o", "r"))
    !== JSON.stringify(parseRelations(own < 0 ? "" : sections[own], "o", "r"))
  ) {
    throw new Error(
      "the rendered body changes what issue-loop reads as Relations (a stray Relations heading or an unbalanced HTML comment in an answer)",
    );
  }

  return body;
}

/** Assert-based self-check of the parser against the real forms and of the renderer round trip through `parseRelations`. */
export function selftest() {
  const read = (kind) => parseForm(readFileSync(formUrl(kind), "utf8"));

  const form = (kind, rows) =>
    assert.deepEqual(read(kind), rows.map(([id, label, required]) => ({ id, label, required })));

  form("bug", [
    ["problem", "Problem", true],
    ["steps", "Steps to reproduce", true],
    ["expected", "Expected behavior", true],
    ["actual", "Actual behavior", true],
    ["notes", "Notes", false],
    ["package", "Package", true],
    ["scope", "Scope", true],
    ["acceptance", "Acceptance", true],
    ["relations", "Relations", false],
  ]);

  form("feature", [
    ["problem", "Problem", true],
    ["proposal", "Proposal", true],
    ["design-points", "Design points", false],
    ["package", "Package", true],
    ["scope", "Scope", true],
    ["acceptance", "Acceptance", true],
    ["relations", "Relations", false],
  ]);

  const feature = read("feature");

  const trap = [
    "name: Trap",
    "description: t",
    "body:",
    "  - type: markdown",
    "    attributes:",
    "      value: |",
    "        ## Intro",
    "        - type: textarea",
    "  - type: textarea",
    "    id: real",
    "    attributes:",
    "      label: \"Real\"",
    "      description: |",
    "        id: trap",
    "        required: true",
    "",
    "        label: Trap",
    "    validations:",
    "      required: true",
  ].join("\n");

  assert.deepEqual(parseForm(trap), [{ id: "real", label: "Real", required: true }]);

  assert.throws(() => parseForm(withLine("    options: x")), /unrecognized line \d+/);

  assert.throws(() => parseForm(withLine("      description: inline text")), /unrecognized line \d+/);

  assert.throws(() => parseForm("name: E\nbody:\n"), /form has no fields/);

  assert.throws(() => parseForm("name: E\nbody:\n  - type: textarea\n    id: a\n"), /needs an id and a label/);

  const valid = {
    problem: "It breaks.\n\n```md\n## Usage\n```",
    proposal: "Quote `<!-- issue-loop:stuck -->` verbatim.",
    package: "Other",
    scope: ".claude",
    acceptance: "- a check",
  };

  const body = renderBody(feature, { ...valid, relations: "- Originating PR: #5\n- Depends on: #6" });

  assert.ok(body.startsWith("### Problem\n\n"));

  assert.ok(body.includes("### Design points\n\n_No response_"));

  assert.ok(body.endsWith("### Relations\n\n- Originating PR: #5\n- Depends on: #6\n"));

  assert.ok(body.includes("Quote `<!-- issue-loop:stuck -->` verbatim."));

  assert.ok(!body.includes("Lines read by /issue-loop"));

  assert.deepEqual(parseRelations(body, "o", "r"), { originPrs: [5], originBranch: null, dependsOn: [6] });

  const empty = renderBody(feature, valid);

  assert.ok(empty.endsWith("### Relations\n\n_No response_\n"));

  assert.deepEqual(parseRelations(empty, "o", "r"), { originPrs: [], originBranch: null, dependsOn: [] });

  const rejects = (answers, pattern) => assert.throws(() => renderBody(feature, answers), pattern);

  rejects({ ...valid, proposal: " " }, /missing required field "proposal"/);

  rejects(
    { ...valid, propsal: "x" },
    /unknown field "propsal" \(fields: problem, proposal, design-points, package, scope, acceptance, relations\)/,
  );

  rejects({ ...valid, scope: 3 }, /answers must be a JSON object of strings/);

  rejects([], /answers must be a JSON object of strings/);

  rejects({ ...valid, problem: "x\n### Relations\n- Depends on: #9" }, /"problem" has a Relations heading line/);

  rejects({ ...valid, relations: "Depends: #3" }, /"relations" line not allowed: Depends: #3/);

  for (
    const line of [
      "- Depends on: 12",
      "- Depends on: #A, #B",
      "- Depends on: #3, 12",
      "- Originating branch: feat/x (no PR yet)",
    ]
  ) {
    rejects({ ...valid, relations: line }, /"relations" line not allowed.*accepted:/);
  }

  rejects({ ...valid, relations: "- Depends on: #3\n- Depends on: #4" }, /repeats "Depends on"/);

  assert.deepEqual(
    parseRelations(renderBody(feature, { ...valid, problem: "  ## Relations\n- Depends on: #9" }), "o", "r").dependsOn,
    [],
  );

  rejects({ ...valid, problem: "## Relations<!-- x -->\n- Depends on: #9" }, /changes what issue-loop reads/);

  assert.throws(
    () =>
      renderBody(
        [{ id: "a", label: "A" }, { id: "relations", label: "Relations" }, { id: "b", label: "B" }],
        { a: "<!-- open", relations: "- Depends on: #3", b: "-->" },
      ),
    /changes what issue-loop reads/,
  );

  assert.ok(
    renderBody(feature, { ...valid, problem: "    code\n    more" }).startsWith("### Problem\n\n    code\n    more\n"),
  );

  assert.throws(
    () => renderBody(feature, { problem: "p", relations: "Depends: #3" }),
    (error) =>
      /missing required field "scope"/.test(error.message) && /"relations" line not allowed/.test(error.message),
  );

  return { selftest: "ok" };
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  const [cmd, answersPath, bodyPath] = process.argv.slice(2);

  if (cmd === "selftest") {
    console.log(JSON.stringify(selftest()));
  } else if ((cmd === "bug" || cmd === "feature") && answersPath && bodyPath) {
    try {
      const fields = parseForm(readFileSync(formUrl(cmd), "utf8"));
      const body = renderBody(fields, JSON.parse(readFileSync(answersPath, "utf8")));

      writeFileSync(bodyPath, body);

      console.log(bodyPath);
    } catch (error) {
      console.error(error.message);

      process.exit(1);
    }
  } else {
    console.error("usage: render.mjs <bug|feature> <answers.json> <body.md> | selftest");

    process.exit(2);
  }
}
