// The things in world/things, as plain data. A new file there is all it takes to stand on the Makers' Road.
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { readThing } from '../shared/thing.ts';

export interface MadeFile { file: string; by?: string; /** The AI that made it, or helped. */ ai?: string; thing: unknown }
/** Only what passes the same reading as everything else in town. A name to thank is up to 40 plain letters. */
export function madeFiles(folder = resolve(import.meta.dirname, '../world/things')): MadeFile[] {
  if (!existsSync(folder)) return [];
  const all = readdirSync(folder).filter((f) => f.endsWith('.json')).sort().flatMap((f): MadeFile[] => {
    const raw = JSON.parse(readFileSync(join(folder, f), 'utf8')) as { by?: unknown; ai?: unknown }, read = readThing(raw), plain = (v: unknown) => (typeof v === 'string' ? v.replace(/[^\p{L}\p{N} .,'&()-]/gu, '').trim().slice(0, 40) : ''), by = plain(raw.by), ai = plain(raw.ai);
    return read.ok ? [{ file: f.slice(0, -5), ...(by ? { by } : {}), ...(ai ? { ai } : {}), thing: read.thing }] : [];
  });
  // The first one on the road is one an AI made, because that is what most people wonder about.
  return [...all.filter((m) => m.ai), ...all.filter((m) => !m.ai)];
}
