// Many pictures on one page, for judging a sequence at a glance.  node tools/sheet.ts out.png cols file...
import { chromium } from 'playwright-core';
import { readFileSync } from 'node:fs';
const [out, cols, ...files] = process.argv.slice(2) as [string, string, ...string[]];
const b = await chromium.launch({ channel: 'chrome', headless: true }), p = await b.newPage({ viewport: { width: 1600, height: 900 } });
await p.setContent(`<body style="margin:0;display:grid;grid-template-columns:repeat(${cols},1fr);gap:3px;background:#111">${files.map((f) => `<img style="width:100%;display:block" src="data:image/png;base64,${readFileSync(f).toString('base64')}">`).join('')}</body>`);
await p.screenshot({ path: out, fullPage: true });
await b.close();
