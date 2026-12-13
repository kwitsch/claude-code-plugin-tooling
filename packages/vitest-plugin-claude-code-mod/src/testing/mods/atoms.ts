import type { On, Shaped, StateFamily } from "claude-code";
import { atom, derive, memberOf, read, update } from "claude-code";

declare module "claude-code" {
  interface PluginState {
    atoms: {
      count: number;
      peek: number;
      board: Shaped<Array<number>>;
      raw: string;
      kept: number;
      isOpen: StateFamily<boolean>;
    };
  }
}

const COUNT = { plugin: "atoms", key: "count" } as const;
const BOARD = { plugin: "atoms", key: "board" } as const;
const RAW = { plugin: "atoms", key: "raw" } as const;
const IS_OPEN = { plugin: "atoms", key: "isOpen" } as const;
const EMPTY: Array<number> = [];

const count = atom(COUNT, 0);
const peek = atom({ plugin: "atoms", key: "peek" } as const, 5);
const board = atom(BOARD, EMPTY, { shape: "v2" });
const kept = atom({ plugin: "atoms", key: "kept" } as const, 0);
const isOpen = atom(IS_OPEN, false);

let changes = 0;
let computes = 0;

const doubled = derive([count], (n) => {
  computes++;

  return n * 2;
});

export const register: (on: On) => void = (on) => {
  on("command.run", { command: "count" }, async ($) => {
    const value = await update($, count, (n) => {
      changes++;

      return n + 1;
    });

    const { version } = await $.state.get(COUNT);

    return { text: JSON.stringify({ value, read: await read($, count), version, changes }) };
  });

  on("command.run", { command: "peek" }, async ($) => ({ text: JSON.stringify(await read($, peek)) }));

  on("command.run", { command: "seed-board" }, async ($) => {
    await $.state.set(BOARD, { shape: "v1", value: [9] });

    return {};
  });

  on("command.run", { command: "board" }, async ($) => ({ text: JSON.stringify(await read($, board)) }));

  on("command.run", { command: "grow-board" }, async ($) => {
    await update($, board, (cells) => [...cells, cells.length]);

    return { text: JSON.stringify((await $.state.get(BOARD)).value) };
  });

  on("command.run", { command: "raw" }, async ($) => ({ text: String(await read($, RAW)) }));

  on("command.run", { command: "kept" }, async ($) => ({
    text: String(await update($, kept, (n) => n + 1, { lasts: "transcript" })),
  }));

  on("command.run", { command: "derived" }, async ($) => ({
    text: JSON.stringify({ value: await read($, doubled), computes }),
  }));

  on("command.run", { command: "member" }, async ($) => {
    const open = await update($, memberOf(isOpen, { requestId: "r1" }), (v) => !v);
    const other = await read($, memberOf(IS_OPEN, { requestId: "r2" }));
    const stored = await $.state.get({ ...IS_OPEN, id: "r1" });

    return { text: JSON.stringify({ open, other: other ?? null, stored: stored.value ?? null }) };
  });

  on("ui.render", { component: "Pane", requestId: "atoms-count" }, async ($, e) => {
    const n = await read($, count);
    const { Text } = $.ui.resolve(e);

    return Text({ children: [`count=${n}`] });
  });
};
