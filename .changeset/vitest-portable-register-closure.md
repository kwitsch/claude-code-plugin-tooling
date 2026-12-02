---
"@kwitsch/vitest-plugin-claude-code-mod": minor
---

BREAKING: `portable` mode now also reports, with the file and line of the `test(...)` call, an inline plugin whose `register` uses a variable of the test file, because `claude plugin test` serializes `register`; `portable: "error"` fails such a test, a `register` whose source cannot be read gets a "was not checked" warning, and the default `portable: false` stays silent.
