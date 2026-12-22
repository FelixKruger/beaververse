// Bake the folk's walk map from the very same Walk that carries the player's feet. Headless and muted.
import { chromium } from 'playwright-core';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { bundle } from './build.ts';
import { open } from '../server/main.ts';

await bundle();
const data = mkdtempSync(join(tmpdir(), 'nearly-map-'));
const server = await open({ port: 0, host: '127.0.0.1', dataDir: data, publicOrigin: null });
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--mute-audio', '--autoplay-policy=user-gesture-required'] });
try {
  const page = await browser.newPage();
  await page.goto(server.url + '/?q=high');
  await page.waitForFunction('window.beaver?.town.built', undefined, { timeout: 120000 });
  const map = await page.evaluate(`JSON.stringify({decks:beaver.town.walk.decks,solids:beaver.town.walk.solids})`);
  const parsed = JSON.parse(String(map));
  writeFileSync('shared/folk-map.ts', '// Baked by tools/bake-folk.ts from the town Walk, high tier. Regenerate when the town collision data changes.\nimport type { Deck, Solid } from \'./walk.ts\';\nexport const FOLK_DECKS: Deck[] = ' + JSON.stringify(parsed.decks) + ';\nexport const FOLK_SOLIDS: Solid[] = ' + JSON.stringify(parsed.solids) + ';\n');
  console.log('Baked', parsed.decks.length, 'decks and', parsed.solids.length, 'solids.');
} finally { await browser.close(); await server.close(); rmSync(data, { recursive: true, force: true }); }
