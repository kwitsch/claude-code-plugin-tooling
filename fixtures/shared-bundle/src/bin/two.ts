// oxlint-disable eslint/no-console -- the fixture prints to stdout or stderr on purpose and the golden output depends on it
const shared = await import("../lib/shared/index.js");

console.log(await shared.loadHeavy());
