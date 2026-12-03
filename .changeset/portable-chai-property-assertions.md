---
"@kwitsch/vitest-plugin-claude-code-mod": minor
---

BREAKING: `portable` mode now also reports a chai property assertion such as `expect(x).to.be.true`, `.ok`, `.empty`, `.null` or `.exist` with the file and line of the read, so `portable: "error"` now fails a test that used one and `portable: true` logs a warning, while the default `portable: false` stays silent.
