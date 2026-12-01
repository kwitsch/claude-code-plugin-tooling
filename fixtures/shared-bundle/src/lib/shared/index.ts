import { readFileSync } from "node:fs";

export function greeting(): string {
  return readFileSync(new URL("./greeting.txt", import.meta.url), "utf8").trim();
}

export async function loadHeavy(): Promise<string> {
  return (await import("./heavy.js")).heavy();
}
