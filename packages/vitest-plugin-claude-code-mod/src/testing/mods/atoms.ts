import type { On, Shaped, StateFamily } from "claude-code";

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

export const register: (on: On) => void = () => undefined;
