// What a night writes down. One file per date in world/night/, readable by a person, enough to undo any of it.
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import type { Thing } from '../../shared/thing.ts';
import type { Measures } from './gates.ts';

export const root = resolve(import.meta.dirname, '../..');
export const NIGHTS = join(root, 'world/night');
export const CHARTER = join(root, 'world/charter.md');

export interface Picture { view: string; file: string; sha256: string }
export interface Verdict { says: 'pass' | 'fix' | 'no'; reasons: string[]; fix: string }
export interface Made {
  /** 1 for the first try, 2 after the one fix the reviewer may ask for. */
  round: 1 | 2;
  thing: Thing | null;
  /** Why plain code turned it away. Empty means it got through. */
  refused: string[];
  measures: Measures | null;
  pictures: Picture[];
  verdict: Verdict | null;
}
export interface Item {
  id: string;
  wish: { id: string; text: string };
  spot: string;
  made: Made[];
  /** Which one won, counted from 0. Null when nothing did. */
  chosen: number | null;
  /** Its id in town once it stands there. */
  placed: string | null;
  note: string;
  undone?: string;
}
export interface Call { who: 'builder' | 'reviewer'; engine: string; model: string; tokens: { in: number; out: number } | null; seconds: number; ok: boolean; trouble?: string }
export interface Run {
  began: string;
  ended: string | null;
  /** `pretend` means canned answers and no AI at all. */
  how: 'real' | 'pretend';
  /** Fingerprint of the charter it was judged by. */
  charter: string;
  ceilings: { items: number; calls: number; minutes: number };
  /** Which town the pictures show. */
  set: string | null;
  waiting: number;
  calls: Call[];
  items: Item[];
  /** Why it stopped early, if it did. */
  stopped: string | null;
  said: string;
}
export interface Night { v: 1; date: string; runs: Run[] }

export const sha = (data: string | Buffer): string => createHash('sha256').update(data).digest('hex');
/** Line endings differ between machines; the words do not. */
export const charterMark = (): string => sha(readFileSync(CHARTER, 'utf8').replace(/\r\n/g, '\n'));
export const today = (d = new Date()): string => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

const at = (dir: string, date: string) => {
  if (!/^\d{4}-\d\d-\d\d$/.test(date)) throw new Error(`"${date}" is not a date like 2026-12-24.`);
  return join(dir, `${date}.json`);
};
export const hasNight = (dir: string, date: string): boolean => existsSync(at(dir, date));
export const readNight = (dir: string, date: string): Night => (hasNight(dir, date) ? (JSON.parse(readFileSync(at(dir, date), 'utf8')) as Night) : { v: 1, date, runs: [] });
export function writeNight(dir: string, night: Night): string {
  const file = at(dir, night.date);
  mkdirSync(dir, { recursive: true });
  writeFileSync(`${file}.new`, `${JSON.stringify(night, null, 2)}\n`);
  renameSync(`${file}.new`, file);
  return file;
}
