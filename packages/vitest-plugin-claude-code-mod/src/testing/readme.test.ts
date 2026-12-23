import { readFileSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { describe, expect, it } from "vitest";

const DTS = readFileSync(new URL("../../../../types/claude-code.d.ts", import.meta.url), "utf8");
const VERSION = /^\/\/ Written by Claude Code (\d+\.\d+\.\d+)\.$/m.exec(DTS)?.[1];

if (VERSION === undefined) {
  throw new Error("types/claude-code.d.ts names no Claude Code version");
}

const readme = async (): Promise<string> => readFile(new URL("../../README.md", import.meta.url), "utf8");

describe("README mounted handle", () => {
  it("documents keepsBeneath and the engine-node bottom of the ui.render chain", async () => {
    const text = await readme();

    expect(text).toContain(
      "keepsBeneath: this test has its own ui.render hook at this site, so look for what it drew with find",
    );

    expect(text).toContain("`select`, `keepsBeneath()`");

    expect(text).not.toContain("Not implemented: `keepsBeneath()`");

    expect(text).not.toContain("no implementation for ui.render");
  });
});

describe("README redraw and skipped ui.render hooks", () => {
  it("documents redraw, the skipped hook and the narrowed handle list", async () => {
    const text = await readme();

    expect(text).toContain("`keepsBeneath()`, `redraw()`");

    expect(text).toContain("a mounted drawing: props: expected record");

    expect(text).toContain("A failing `ui.render` hook is skipped");

    expect(text).toContain("the handle's `redraw` is scoped to its own site");

    expect(text).not.toContain("Not implemented: `redraw()`");
  });
});

describe("README engine-behaviour deviations", () => {
  it("states the verified .catch replacement and drops the unverified deviation", async () => {
    const text = await readme();

    expect(text).toContain(
      "A `.catch` handler's result replaces the failing hook's result, even when the hook had already called `next`; the answer beneath is discarded.",
    );

    expect(text).not.toContain("its exact semantics in the engine are unverified");
  });

  it("states where the test's stubs sit relative to core", async () => {
    const text = await readme();

    expect(text).toContain(
      "The test's stubs sit beneath `core`: `next.to(e, \"core\")` skips them, while a plain `next` still reaches them.",
    );
  });

  it("states the verified command.run re-entry refusal and its self-call", async () => {
    const text = await readme();

    expect(text).toContain("as in Claude Code 2.1.335");

    expect(text).toContain("a hook's call of its own `command.run` is refused too");
  });

  it("states the verified $.state redraw scope and drops the old deviation", async () => {
    const text = await readme();

    expect(text).toContain("A `$.state.set` redraws only the mounted sites whose `ui.render` hook read the value.");

    expect(text).not.toContain("not only those that read the value");
  });

  it("states the verified budget scope and drops the old unmetered sentence", async () => {
    const text = await readme();

    expect(text).not.toContain(
      "The test's own stubs and streaming hooks (`turn.step`, `process.spawn`) run without a budget",
    );

    expect(text).toContain(
      "A streaming hook (`turn.step`, `process.spawn`) reports its budget in `next.budget`, but the kit neither counts it down nor enforces it.",
    );
  });

  it("states both budget report forms and the escape-sequence deviation", async () => {
    const text = await readme();

    expect(text).toContain("`<plugin>'s <event> hook was skipped: <plugin>: exceeded <n>ms budget`");

    expect(text).toContain("`<plugin>'s <event> hook: <plugin>: exceeded <n>ms budget`");

    expect(text).toContain("a text child holds a control character (an escape sequence)");

    expect(text).not.toContain("exceeded its <n> ms budget");
  });

  it("states that the throw report line is the kit's own wording", async () => {
    const text = await readme();

    expect(text).toContain("A hook that throws is reported as `in <plugin>'s <event> hook: <message>`");
  });
});

describe("README client acts", () => {
  it("documents all 18 members and the no-Client deviation", async () => {
    const text = await readme();

    expect(text).toContain("all 18 members");

    expect(text).toContain("<act>: the drawing holds no Client");

    expect(text).toContain("a mounted drawing: <field>: expected ...");

    expect(text).not.toContain("Not implemented: the client acts");
  });
});

describe("README checked results", () => {
  it("lists every checked event with its rule under a Checked results heading", async () => {
    const text = await readme();

    expect(text).toContain("### Checked results");

    expect(text).toContain("[Checked results](#checked-results)");

    for (
      const event of [
        "`tool.call`",
        "`tool.run`",
        "`tool.check`",
        "`tool.judge`",
        "`tool.describe`",
        "`tool.offer`",
        "`agent.offer`",
        "`agent.spawn`",
        "`agent.report`",
        "`ui.render`",
        "`ui.tip`",
        "`ui.offer`",
        "`ui.scroll`",
        "`ui.focus`",
        "`prompt.fill`",
        "`prompt.suggest`",
        "`prompt.edit`",
        "`prompt.change`",
        "`prompt.autocomplete`",
        "`prompt.section`",
        "`prompt.context`",
        "`prompt.compose`",
        "`prompt.attachment`",
        "`prompt.mention`",
        "`prompt.submit`",
        "`command.describe`",
        "`command.run`",
        "`config.set`",
        "`config.describe`",
        "`telemetry.log`",
        "`telemetry.mark`",
        "`skill.prompt`",
        "`attribution.text`",
        "`vcs.detect`",
        "`vcs.diff`",
        "`vcs.isolate`",
        "`vcs.list`",
        "`vcs.status`",
        "`vcs.release`",
        "`session.start`",
        "`session.receive`",
        "`session.append`",
        "`session.send`",
        "`session.compact`",
        "`session.load`",
        "`session.attach`",
        "`session.detach`",
        "`session.measure`",
        "`session.stop`",
        "`session.state`",
        "`session.end`",
        "`turn.start`",
        "`turn.complete`",
      ]
    ) {
      expect(text).toContain(event);
    }

    expect(text).toContain("`something that is not a tree element`");

    expect(text).toContain("`no { isShown } (a boolean)`");

    expect(text).toContain("`something that is not a result object`");

    expect(text).toContain("`a result the site cannot read`");

    expect(text).toContain("`neither { model } nor { deny }`");

    expect(text).toContain("`neither { text } nor { consumed }`");

    expect(text).toContain("`no { isFilled } (true or false)`");

    expect(text).toContain("`no { isShown } (true or false)`");

    expect(text).toContain("`no { text, cursor } (a string and a whole offset)`");

    expect(text).toContain("`no { suggestions } (a list)`");

    expect(text).toContain("`no { blocks } (a list of { name, text })`");

    expect(text).toContain("`no { sections } (a list of { id, text, scope })`");

    expect(text).toContain("`neither { type } nor { deny }`");

    expect(text).toContain("`neither { text } nor { drop }`");

    expect(text).toContain("`no { description } (a string)`, also for `null` and a string");

    expect(text).toContain("`a value that is not a boolean, a string, a number or a list of strings`");

    expect(text).toContain("`no { label } (a non-empty string)`");

    expect(text).toContain("`neither { value } nor { deny }`");

    expect(text).toContain("`no { text } (a string)`");

    expect(text).toContain("`no { vcs } (a short lowercase slug)`");

    expect(text).toContain("`something that is not a list of { path, vcs }`");

    expect(text).toContain(
      "`changes that are not a list of { path, state } (modified, added, deleted, untracked, conflict)`",
    );

    expect(text).toContain("`no { base, files } (a label, and each file once, as VcsDiffFile)`");

    expect(text).toContain("`neither { path, vcs } nor { deny }`");

    expect(text).toContain("`neither { isReleased: true } nor { kept }`");

    expect(text).toContain("`no { cwd }`");

    expect(text).toContain("`no { isDelivered } (true or false)`");

    expect(text).toContain("`neither { messages } nor { skip }`");

    expect(text).toContain("`neither { skip } nor the { id } next() answered`");

    expect(text).toContain("`an answer without next (the row is kept; next(e) keeps it)`");

    expect(text).toContain("`a deny of a row the engine appends (only a plugin's own append is refused)`");

    expect(text).toContain("`no { clientId }`");

    expect(text).toContain("`no { changed }`");

    expect(text).toContain("`no { isTurnRunning }`");

    expect(text).toContain("`no { status }`");

    expect(text).toContain("`no { sessionId }`");

    expect(text).toContain("`no { turnId }`");

    expect(text).toContain("`no { text }`");

    expect(text).not.toContain("with `model` set to `\"inherit\"`");

    expect(text).toContain(`claude plugin test\` ${VERSION}`);
  });

  it("words a malformed ui.render answer without an Error prefix and drops the old catch-all sentence", async () => {
    const text = await readme();

    expect(text).toContain(
      "`<plugin>'s ui.render hook was skipped: <plugin>: returned something that is not a tree element`",
    );

    expect(text).toContain("the inputs and results of other events pass through unchecked");

    expect(text).not.toContain("event inputs and the results of other events pass through unchecked");

    expect(text).not.toContain("or a `prompt.edit` result without `{ text, cursor }`");

    expect(text).not.toContain("No shape checks on event inputs and results, except that a `tool.call` hook's answer");
  });

  it("pins the ui.tip rule text and its unchecked label", async () => {
    const TIP =
      "a tip that is not { text, id, label? } (a text that is not blank, of at most 500 characters, an id of 1 to 64 letters, digits, \".\", \"_\" or \"-\")";
    const text = await readme();

    expect(text).toContain(TIP);

    expect(text).toContain("the `label` is not checked");
  });
});

describe("README checked inputs", () => {
  it("lists the 23 checked events with their reasons under a Checked inputs heading", async () => {
    const text = await readme();

    expect(text).toContain("### Checked inputs");

    expect(text).toContain("[Checked inputs](#checked-inputs)");

    const start = text.indexOf("### Checked inputs");
    const section = text.slice(start, text.indexOf("## Environment", start));

    for (
      const event of [
        "`ui.render`",
        "`agent.offer`",
        "`agent.report`",
        "`prompt.submit`",
        "`prompt.fill`",
        "`prompt.suggest`",
        "`prompt.edit`",
        "`prompt.section`",
        "`prompt.context`",
        "`prompt.compose`",
        "`prompt.attachment`",
        "`tool.describe`",
        "`command.describe`",
        "`config.set`",
        "`config.describe`",
        "`skill.prompt`",
        "`attribution.text`",
        "`session.start`",
        "`session.receive`",
        "`session.send`",
        "`session.compact`",
        "`turn.start`",
        "`turn.complete`",
      ]
    ) {
      expect(section).toContain(event);
    }

    for (
      const reason of [
        "`no { props } (an object)`",
        "`no { agent }`",
        "`no { text } (a string)`",
        "`no { text }`",
        "`no { text, inputText } (strings)`",
        "`no { name }`",
        "`no { blocks } (a list of { name, text })`",
        "`no { promptModel } (a model id)`",
        "`no { tool }`",
        "`no { description } (a string)`",
        "`no { value }`",
        "`no { label } (a non-empty string)`",
        "`no { skill }`",
        "`no { kind }`",
        "`no { cwd }`",
        "`no { to } (a non-empty string)`",
        "`messages that are not a list`",
        "`no { turnId }`",
        "`no { answer }`",
      ]
    ) {
      expect(section).toContain(reason);
    }

    expect(section).toContain("`test: next() passed an argument with <reason>`");

    expect(section).toContain(
      "`<plugin>'s <event> hook was skipped: <plugin>: next() passed an argument with <reason>`",
    );

    expect(section).toContain(`\`claude plugin test\` ${VERSION}`);

    expect(section).toContain("`props: {}`");
  });
});

describe("README checked mod-side arguments", () => {
  it("lists the 58 checked events with their messages under a Checked mod-side arguments heading", async () => {
    const text = await readme();

    expect(text).toContain("### Checked mod-side arguments");

    expect(text).toContain("[Checked mod-side arguments](#checked-mod-side-arguments)");

    const start = text.indexOf("### Checked mod-side arguments");
    const section = text.slice(start, text.indexOf("## Environment", start));

    for (
      const event of [
        "`fs.read`",
        "`fs.write`",
        "`fs.remove`",
        "`fs.rename`",
        "`fs.copy`",
        "`fs.list`",
        "`fs.exists`",
        "`fs.stat`",
        "`fs.ancestors`",
        "`store.get`",
        "`store.set`",
        "`store.delete`",
        "`http.fetch`",
        "`clock.sleep`",
        "`clock.after`",
        "`clock.every`",
        "`model.complete`",
        "`model.classify`",
        "`model.fork`",
        "`mcp.call`",
        "`mcp.connect`",
        "`process.run`",
        "`process.open`",
        "`process.send`",
        "`process.end`",
        "`process.read`",
        "`process.signal`",
        "`process.close`",
        "`agent.call`",
        "`agent.register`",
        "`tool.register`",
        "`command.register`",
        "`ui.open`",
        "`ui.close`",
        "`ui.place`",
        "`ui.copy`",
        "`ui.view`",
        "`ui.notify`",
        "`ui.cancelNotify`",
        "`ui.blit`",
        "`theme.set`",
        "`prompt.paint`",
        "`turn.abort`",
        "`session.messages`",
        "`session.usage`",
        "`session.redact`",
        "`config.set`",
        "`prompt.suggest`",
        "`session.send`",
        "`session.load`",
        "`session.compact`",
        "`tool.check`",
        "`vcs.detect`",
        "`vcs.diff`",
        "`vcs.isolate`",
        "`vcs.list`",
        "`vcs.release`",
        "`vcs.status`",
      ]
    ) {
      expect(section).toContain(event);
    }

    for (
      const message of [
        "`<plugin>: fs.read: takes a path (host check)`",
        "`<plugin>: fs.write: takes the text to write (host check)`",
        "`<plugin>: fs.ancestors: takes names, a list of relative .md file names (host check)`",
        "`undefined is not an object (evaluating 'undefined.names')`",
        "`null is not an object (evaluating 'null.names')`",
        "`<plugin>: $.store.get takes a non-empty string key`",
        "`<plugin>: $.store.set: value is not JSON data (undefined)`",
        "`<plugin>: $.http.fetch takes a URL`",
        "`<plugin>: $.clock.sleep takes a non-negative number of milliseconds`",
        "`<plugin>: $.clock.after takes a function`",
        "`<plugin>: $.clock.every takes a function`",
        "``<plugin>: model.complete: takes { model, prompt }, the prompt a string or a list of blocks, each { text } and at most `cache: true` (host check)``",
        "`<plugin>: model.classify: takes { text, labels } (host check)`",
        "`<plugin>: mcp.connect: takes { server } (a non-empty string) (host check)`",
        "`<plugin>: process.run: takes argv, a non-empty list of strings naming the command first (host check)`",
        "`<plugin>: process.send: takes a token this hooks module holds open (host check)`",
        "`<plugin>: $.agent.register takes { name, description, prompt, ... }; name is letters, digits, _ or - (up to 64)`",
        "`<plugin>: $.tool.register: takes { name, description, inputSchema?, isDeferred? }; name is letters, digits, _ or - (up to 64)`",
        "`<plugin>: $.command.register takes { name, description, argumentHint?, immediate?, aliases?, isHidden?, isTerminalOnly?, isWorkspaceFree? }; name is letters, digits, _ or -`",
        "`<plugin>: ui.open: id is 1 to 64 of letters, digits, _ or - (host check)`",
        "`<plugin>: ui.close: id is 1 to 64 of letters, digits, _ or - (host check)`",
        "`<plugin>: ui.place: id is 1 to 64 of letters, digits, _ or - (host check)`",
        "`<plugin>: ui.copy: takes { text, surface? } (a string text) (host check)`",
        "`<plugin>: ui.view: takes { agentId } (whose transcript the main view shows, by its id in $.agent.list()) or {} for the main conversation (host check)`",
        "`<plugin>: ui.notify: takes a string text (host check)`",
        "`<plugin>: ui.cancelNotify: key is a string of 1 to 64 characters, with no hidden characters or stray spaces, and not a name every object has, such as constructor (host check)`",
        "`<plugin>: ui.blit: takes { requestId, key, cells } (strings; the site, the Raster's key, its encoded cells) or { requestId, key, source } (the Image's key, its next ImageSource) (host check)`",
        "`<plugin>: theme.set: the argument is an object with any of backdrop, overrideColorScheme, colors, sound, style (host check)`",
        "`<plugin>: theme.set: theme.set needs at least one of backdrop, overrideColorScheme, colors, sound, style; $.theme.clear() clears the theme (host check)`",
        "`<plugin>: $.prompt.paint takes { decorations } (an array of { start, end } runs)`",
        "`<plugin>: $.turn.abort takes { turnId } (the id turn.start carried)`",
        "`<plugin>: $.session.messages takes { id }, { agentId, as, last, after, name } or nothing`",
        "`<plugin>: $.session.usage takes { breakdown, columns } or nothing`",
        "`<plugin>: session.redact: takes { text } (a string) (host check)`",
        "`<plugin>: $.config.set takes { key, value } (the key as $.config.list names it; the value a boolean, a string, a number or a list of strings)`",
        "`<plugin>: $.prompt.suggest takes { text } (a string)`",
        "`<plugin>: prompt.suggest: takes a non-empty suggestion (host check)`",
        "`<plugin>: $.session.send takes { to, text }: to a name, an agent id or an address (a non-empty string), { sessionId } or { agentId }; text a non-empty string`",
        "`<plugin>: session.load: called from a command.run hook, it would swap the conversation that hook is holding; call it from a later event (turn.complete) (host check)`",
        "`<plugin>: session.load: takes { id }, { messages } or both (a session id, a list of rows) (host check)`",
        "`<plugin>: $.session.compact takes { instructions } (a string) or nothing`",
        "`<plugin>: session.compact: called from a command.run hook, it would compact under the turn this hook is holding; call it from a later event (turn.complete) (host check)`",
        "`<plugin>: $.tool.check takes { tool, input }: the tool's name and its arguments, an object`",
        "`<plugin>: vcs.detect: takes a path (host check)`",
        "`<plugin>: vcs.diff: takes a path (host check)`",
        "`<plugin>: vcs.diff: takes { path, vcs, base: \"head\" or \"default\", paths?, isStatOnly? } (host check)`",
        "`<plugin>: vcs.isolate: takes { name, from, for, base } (from absolute, for \"agent\" or \"session\", base \"fresh\" or \"head\") (host check)`",
        "`<plugin>: vcs.list: takes a path (host check)`",
        "`<plugin>: vcs.release: takes { path, name, vcs, isDiscard, reason } (path absolute, isDiscard a boolean, the rest strings) (host check)`",
        "`<plugin>: vcs.status: takes { path, name?, vcs?, since? } (strings, path absolute) (host check)`",
      ]
    ) {
      expect(section).toContain(message);
    }

    expect(section).toContain(`\`claude plugin test\` ${VERSION}`);

    expect(section).toContain("throw synchronously");

    expect(section).toContain(
      "`$.session.load` and `$.session.compact` called from a `command.run` hook are refused (host check). `$.vcs.detect`, `$.vcs.diff` and `$.vcs.list` take an object with `path`, not a bare string.",
    );

    expect(section).toContain("whether a `$.config.set` key exists in `$.config.list`");
  });

  it("names the checked families in the Deviations list", async () => {
    const text = await readme();

    expect(text).toContain(
      "and the arguments of a mod's own calls only for `$.fs.*`, `$.store.get`, `$.store.set`, `$.store.delete`, `$.http.fetch`, `$.clock.sleep`, `$.clock.after`, `$.clock.every`, `$.model.complete`, `$.model.classify`, `$.model.fork`, `$.mcp.call`, `$.mcp.connect`, `$.process.run`, `$.process.open`, `$.process.send`, `$.process.end`, `$.process.read`, `$.process.signal`, `$.process.close`, `$.agent.call`, `$.agent.register`, `$.tool.register`, `$.command.register`, `$.ui.open`, `$.ui.close`, `$.ui.place`, `$.ui.copy`, `$.ui.view`, `$.ui.notify`, `$.ui.cancelNotify`, `$.ui.blit`, `$.theme.set`, `$.prompt.paint`, `$.turn.abort`, `$.session.messages`, `$.session.usage`, `$.session.redact`, `$.config.set`, `$.prompt.suggest`, `$.session.send`, `$.session.load`, `$.session.compact`, `$.tool.check`, `$.vcs.detect`, `$.vcs.diff`, `$.vcs.isolate`, `$.vcs.list`, `$.vcs.release` and `$.vcs.status` ([Checked mod-side arguments](#checked-mod-side-arguments)); the inputs and results of other events pass through unchecked.",
    );
  });
});

describe("README declared shapes", () => {
  it("documents the declaration check of the result and input rules, not of the argument rules", async () => {
    const text = await readme();

    expect(text).toContain("### Declared shapes");

    const start = text.indexOf("### Declared shapes");
    const section = text.slice(start, text.indexOf("## Environment", start));

    expect(section).toContain("result rules");

    expect(section).toContain("input rules");

    expect(section).toContain("not the mod-side argument rules");

    expect(section).toContain("`claude-code.d.ts`");

    expect(section).toContain(`Claude Code ${VERSION}`);

    expect(section).toContain("`update-claude-code-types`");

    expect(section).toContain("no runtime validation");
  });
});

describe("README atoms", () => {
  it("documents the claude-code alias with an atom example and the alias option", async () => {
    const text = await readme();

    expect(text).toContain("## Atoms");

    const start = text.indexOf("## Atoms");
    const section = text.slice(start, text.indexOf("## Kit", start));

    expect(section).toContain("import { atom, read, update } from \"claude-code\";");

    expect(section).toContain("`alias: false`");

    for (const name of ["`atom`", "`derive`", "`memberOf`", "`read`", "`update`"]) {
      expect(section).toContain(name);
    }

    expect(text).toContain(
      "Map the `claude-code/testing` import to this package's kit and the `claude-code` import to its state helpers",
    );
  });
});
