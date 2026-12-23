#!/usr/bin/env node
import{readFileSync as e,writeFileSync as t}from"node:fs";const n=e(0,`utf8`),r=process.env.FIXTURE_MARKER;r&&t(r,function(e,t){return`${e}
${t}`}(`pre-tool ${process.argv.slice(2).join(` `)}`,n));export{};