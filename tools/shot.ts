// Look at the real thing. Renders a bench or the game in Chrome on the GPU and saves pictures.
//   node tools/shot.ts bench/forest --out artifacts/forest [--size 1280x720] [--views a,b] [--hours 0.3,0.72] [--q high] [--eval "js"] [--wait 1500] [--query "x=1"] [--touch]
import { chromium } from 'playwright-core';
import { createServer } from 'node:http';
import { mkdirSync, readFileSync, rmSync } from 'node:fs';
import { extname, join, resolve } from 'node:path';
import { tmpdir } from 'node:os';
import { bundle } from './build.ts';

const root = resolve(import.meta.dirname, '..');
const [page = 'bench/forest', ...rest] = process.argv.slice(2);
const opt = (name: string, fallback: string) => { const i = rest.indexOf(`--${name}`); return i >= 0 ? (rest[i + 1] ?? fallback) : fallback; };
const [w, h] = opt('size', '1280x720').split('x').map(Number) as [number, number];
const out = resolve(root, opt('out', `artifacts/${page.replace('/', '-')}`));
const dist = join(tmpdir(), `beaver-shot-${process.pid}`);
await bundle({ dev: true, out: dist, only: page });
const types: Record<string, string> = { '.js': 'text/javascript', '.html': 'text/html', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.woff2': 'font/woff2' };
const server = createServer((req, res) => {
  const path = decodeURIComponent(new URL(req.url ?? '/', 'http://x').pathname);
  if (path === '/favicon.ico') { res.statusCode = 204; res.end(); return; }
  if (path === '/bench.html') { res.setHeader('content-type', 'text/html'); res.end(`<!doctype html><meta charset=utf8><style>html,body{margin:0;height:100%;background:#000;overflow:hidden}canvas{display:block}</style><canvas id=c></canvas><script type=module src="/${page}.js"></script>`); return; }
  const file = resolve(dist, `.${path === '/' ? '/index.html' : path}`);
  if (!file.startsWith(dist)) { res.statusCode = 403; res.end(); return; }
  try { res.setHeader('content-type', types[extname(file)] ?? 'application/octet-stream'); res.end(readFileSync(file)); } catch { res.statusCode = 404; res.end(); }
});
await new Promise<void>((ok) => server.listen(0, '127.0.0.1', ok));
const port = (server.address() as { port: number }).port;
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--mute-audio', '--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] });
let failed = false;
try {
  const touch = rest.includes('--touch');
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: touch ? 2 : 1, hasTouch: touch, isMobile: touch });
  const p = await ctx.newPage();
  p.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') { console.log(`[${m.type()}] ${m.text().slice(0, 1800)}`); if (m.type() === 'error') failed = true; } });
  p.on('pageerror', (e) => { console.log(`[pageerror] ${e.stack ?? e}`); failed = true; });
  const query = [`q=${opt('q', 'high')}`, opt('query', '')].filter(Boolean).join('&');
  await p.goto(`http://127.0.0.1:${port}/${page.startsWith('bench/') ? 'bench.html' : ''}?${query}`);
  await p.waitForFunction('window.bench && window.bench.ready', undefined, { timeout: 90000 });
  mkdirSync(out, { recursive: true });
  const all = (await p.evaluate('Object.keys(window.bench.views)')) as string[];
  const views = opt('views', all.join(',')).split(',');
  const hours = opt('hours', '').split(',').filter(Boolean);
  const js = opt('eval', '');
  if (js) console.log('eval ->', JSON.stringify(await p.evaluate(js)));
  for (const hour of hours.length ? hours : ['']) for (const v of views) {
    await p.evaluate(`window.bench.go(${JSON.stringify(v)}${hour ? `, ${hour}` : ''})`);
    await p.waitForTimeout(Number(opt('wait', '900')));
    const file = join(out, `${v}${hour ? `-${hour}` : ''}.png`);
    await p.screenshot({ path: file });
    console.log(file, JSON.stringify(await p.evaluate('window.bench.stats()')));
  }
} finally {
  await browser.close();
  server.close();
  rmSync(dist, { recursive: true, force: true });
}
process.exit(failed ? 1 : 0);
