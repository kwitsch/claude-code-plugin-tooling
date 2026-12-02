import { greeting } from "./greeting.js";

type On = (
  event: string,
  matcher: { readonly command: string },
  fn: () => { readonly text: string },
) => void;

export const register: (on: On) => void = (on) => {
  on("command.run", { command: "hello" }, () => ({ text: greeting("from the packed kit") }));
};
