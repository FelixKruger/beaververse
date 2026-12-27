// Bundles the game into dist/. Plain files, so GitHub Pages or any static host can serve them.
import { build } from 'esbuild';
import { cpSync, existsSync, mkdirSync, readdirSync, rmSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { bringPage } from '../src/bring/page.ts';
import { questFiles } from '../server/quest-files.ts';
import { madeFiles } from '../server/made-files.ts';

const root = resolve(import.meta.dirname, '..');

/** `only` builds a single page, so one broken bench never blocks another. `plain` keeps the names, so a measurement can say whose time it was. */
export async function bundle({ dev = false, plain = false, out = join(root, 'dist'), only = '' }: { dev?: boolean; plain?: boolean; out?: string; only?: string } = {}): Promise<void> {
  if (!dev) rmSync(out, { recursive: true, force: true });
  mkdirSync(out, { recursive: true });
  const entries: Record<string, string> = {};
  if (!only.startsWith('bench/') && existsSync(join(root, 'src/main.ts'))) { entries.main = join(root, 'src/main.ts'); entries['chunks/carver'] = join(root, 'src/engine/carver.ts'); entries.carver = join(root, 'src/engine/carver.ts'); }
  if (!only.startsWith('bench/')) { entries.desk = join(root, 'src/desk/main.ts'); entries.bring = join(root, 'src/bring/main.ts'); }
  if (only.startsWith('bench/')) entries[only] = join(root, `${only}.ts`);
  else if (dev && !only) for (const f of readdirSync(join(root, 'bench'))) if (f.endsWith('.ts')) entries[`bench/${f.slice(0, -3)}`] = join(root, 'bench', f);
  await build({
    entryPoints: entries, outdir: out, bundle: true, format: 'esm', target: 'es2022', splitting: true, chunkNames: 'chunks/[name]-[hash]',
    minify: !dev && !plain, sourcemap: dev ? 'inline' : false, logLevel: 'warning', define: { __DEV__: String(dev) },
  });
  if (existsSync(join(root, 'public'))) cpSync(join(root, 'public'), out, { recursive: true });
  writeFileSync(join(out, 'bring.html'), bringPage());
  writeFileSync(join(out, 'made.json'), JSON.stringify(madeFiles(join(root, 'world/things'))));
  writeFileSync(join(out, 'quests.json'), JSON.stringify(questFiles(join(root, 'world/quests'))));
  if (process.env.BEAVER_PAGE) {
    const url = new URL('card.jpg', process.env.BEAVER_PAGE);
    if (!['https:', 'http:'].includes(url.protocol)) throw new Error('BEAVER_PAGE needs http or https.');
    const page = join(out, 'index.html');
    const safe = url.href.replaceAll('&', '&amp;').replaceAll('"', '&quot;').replaceAll('<', '&lt;');
    writeFileSync(page, readFileSync(page, 'utf8').replace(/(property="og:image" content=")[^"]+/, (_all, prefix: string) => prefix + safe));
  }
  if (process.env.BEAVER_SERVER) {
    const origin = new URL(process.env.BEAVER_SERVER).origin;
    if (!/^https?:/.test(origin)) throw new Error('BEAVER_SERVER needs http or https.');
    for (const page of [join(out, 'index.html'), join(out, 'bring.html')]) writeFileSync(page, readFileSync(page, 'utf8').replace('</head>', `<meta name="beaver-server" content="${origin.replaceAll('&','&amp;').replaceAll('"','&quot;')}"></head>`));
  }
  if (existsSync(join(root, 'world'))) cpSync(join(root, 'world'), join(out, 'world'), { recursive: true });
}

if (process.argv[1] && resolve(process.argv[1]) === resolve(import.meta.filename)) {
  await bundle();
  console.log('Built dist/');
}
