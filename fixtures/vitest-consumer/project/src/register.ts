import { greeting } from "./greeting.js";

type Reply = { readonly text: string };

type On = (event: string, matcher: { readonly command: string }, fn: () => Reply) => void;

export const register: (on: On) => void = (on): void => {
  on("command.run", { command: "hello" }, (): Reply => ({ text: greeting("from the packed kit") }));
};
