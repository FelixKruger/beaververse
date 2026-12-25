// The things in world/things, as plain data. A new file there is all it takes to stand on the Makers' Road.
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { readThing } from '../shared/thing.ts';

export interface MadeFile { file: string; by?: string; thing: unknown }
/** Only what passes the same reading as everything else in town. A name to thank is up to 40 plain letters. */
export function madeFiles(folder = resolve(import.meta.dirname, '../world/things')): MadeFile[] {
  if (!existsSync(folder)) return [];
  return readdirSync(folder).filter((f) => f.endsWith('.json')).sort().flatMap((f): MadeFile[] => {
    const raw = JSON.parse(readFileSync(join(folder, f), 'utf8')) as { by?: unknown }, read = readThing(raw), by = typeof raw.by === 'string' ? raw.by.replace(/[^\p{L}\p{N} .,'&()-]/gu, '').trim().slice(0, 40) : '';
    return read.ok ? [{ file: f.slice(0, -5), ...(by ? { by } : {}), thing: read.thing }] : [];
  });
}
