// Would it work on GitHub Pages? Serves dist/ as plain files under a sub-path, with no town behind it, and plays.
import { chromium } from 'playwright-core';
import { createServer } from 'node:http';
import { readFileSync } from 'node:fs';
import { extname, join, resolve } from 'node:path';
const dist = resolve(import.meta.dirname, '../dist'), types: Record<string, string> = { '.js': 'text/javascript', '.html': 'text/html', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.webmanifest': 'application/manifest+json' };
const missing: string[] = [], s = createServer((q, r) => { const p = new URL(q.url!, 'http://x').pathname.replace(/^\/beaververse/, ''); try { const b = readFileSync(join(dist, p === '/' || !p ? 'index.html' : p)); r.setHeader('content-type', types[extname(p) || '.html'] ?? 'application/octet-stream'); r.end(b); } catch { missing.push(p); r.statusCode = 404; r.end(); } });
await new Promise<void>((ok) => s.listen(0, '127.0.0.1', ok));
const port = (s.address() as { port: number }).port, b = await chromium.launch({ channel: 'chrome', headless: true, args: ['--mute-audio', '--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist', `--host-resolver-rules=MAP nobody.github.io 127.0.0.1:${port}`] }), p = await b.newPage({ viewport: { width: 1280, height: 720 } });
p.on('pageerror', (e) => console.log('ERR', e.message));
const run = (js: string) => p.evaluate(js) as Promise<never>, wait = (ms: number) => new Promise((ok) => setTimeout(ok, ms));
await p.goto('http://nobody.github.io/beaververse/'); await p.waitForFunction('window.beaver?.town.built', undefined, { timeout: 40000 });
console.log('state', await run('beaver.link.state'), '| rim', await run('beaver.rim.length'), '| says', await run('beaver.data().company'));
await p.keyboard.down('Space'); await wait(700); await p.keyboard.up('Space'); await wait(17500);
const before = Number(await run('beaver.flights')); await wait(10500); console.log('flights after the ride', before, 'then the ring came back:', Number(await run('beaver.flights')));
await run('beaver.link.send({t:"log",slot:0,log:{v:1,cut:Array(32).fill(90),wood:1}})'); await wait(700); const mine = await run('beaver.rim.filter(l=>l.by===beaver.myId).length');
await p.reload(); await p.waitForFunction('window.beaver?.town.built && beaver.rim.length', undefined, { timeout: 40000 });
console.log('log placed', mine, '| still there after closing the page', await run('beaver.rim.filter(l=>l.by===beaver.myId).length'), '| missing files', missing.join(', ') || 'none');
await b.close(); s.close();
