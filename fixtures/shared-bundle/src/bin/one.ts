// oxlint-disable eslint/no-console -- the fixture prints to stdout or stderr on purpose and the golden output depends on it
import { greeting } from "../lib/shared/index.js";

console.log(greeting());
