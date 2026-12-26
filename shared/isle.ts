// An island is a whole small world in one JSON file. Put `beaververse.json` in any public GitHub repository and people can sail to it.
import { readThing } from './thing.ts';
import { hasBadWords, hasLink, readLine } from './words.ts';
import type { Thing } from './thing.ts';
import { readEarth } from './earth.ts';
import type { Earth } from './earth.ts';

export const LANDS = ['round', 'ring', 'spire', 'scatter', 'crescent', 'terrace', 'cloud'] as const;
export const FALLS = ['nothing', 'rain', 'leaves', 'petals', 'snow', 'stars', 'bubbles', 'lanterns'] as const;
export const WAYS = ['down', 'up', 'sideways'] as const;
export const TREES = ['broad', 'pine', 'blossom', 'willow', 'mushroom', 'crystal', 'none'] as const;
export const DOORS = ['me', 'link', 'open'] as const;

export interface Placed { id: string; thing: Thing; at: [number, number, number]; yaw: number; size: number; by?: string }
export interface Isle {
  v: 1;
  name: string;
  seed: number;
  land: { shape: (typeof LANDS)[number]; size: number; height: number; color: string };
  sky: { hour: number; tint: string; stars: number };
  air: { gravity: number; wind: number; mist: number };
  falls: { what: (typeof FALLS)[number]; way: (typeof WAYS)[number]; amount: number };
  water: { level: number; color: string };
  trees: { kind: (typeof TREES)[number]; color: string; count: number };
  /** Trees the owner asked to keep whatever else changes. */
  keep: [number, number][];
  things: Placed[];
  door: (typeof DOORS)[number];
  earth?: Earth;
}

export const ISLE_BYTES = 400_000;
/** What an island may ask of whoever visits: small parts in all, and those with wool, leaves or moss, which cost the most to draw. */
export const ISLE_PARTS = 1500, ISLE_WOOLLY = 300;
const woolly = (p: Thing['parts'][number]): boolean => p.m === 'fur' || p.m === 'leaf' || p.m === 'moss' || p.s === 'leaf';
/** Why this many things are too many, or null. */
export function tooBusy(things: readonly { thing: Thing }[]): string | null {
  let parts = 0, wool = 0;
  for (const { thing } of things) { parts += thing.parts.length; wool += thing.parts.filter(woolly).length; }
  return parts > ISLE_PARTS ? 'Your island has all the small parts a visitor’s phone can carry. Take something off it first.' : wool > ISLE_WOOLLY ? 'Your island has all the wool, leaves and moss a visitor’s phone can carry. Take something off it first.' : null;
}
export const plainIsle = (seed = 1): Isle => ({
  v: 1, name: 'An island', seed,
  land: { shape: 'round', size: 34, height: 6, color: '#6f9a37' },
  sky: { hour: 0.36, tint: '#ffffff', stars: 0.5 },
  air: { gravity: 1, wind: 0.5, mist: 0.4 },
  falls: { what: 'nothing', way: 'down', amount: 0.5 },
  water: { level: 0, color: '#1f8f8a' },
  trees: { kind: 'broad', color: '#4f8a34', count: 14 },
  keep: [], things: [], door: 'me',
});

/** An island from elsewhere, with every name read the way the town reads names. Its shapes stay as they are. */
export function decent(isle: Isle): Isle {
  const ok = (s: string) => !hasBadWords(s) && !hasLink(s);
  return { ...isle, name: ok(isle.name) ? isle.name : 'An island', things: isle.things.map((t) => (ok(t.thing.name) ? t : { ...t, thing: { ...t.thing, name: 'A thing' } })) };
}

const n = (v: unknown, lo: number, hi: number, fallback: number) => (typeof v === 'number' && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : fallback);
const pick = <T extends string>(list: readonly T[], v: unknown, fallback: T): T => (typeof v === 'string' && (list as readonly string[]).includes(v) ? (v as T) : fallback);
const tone = (v: unknown, fallback: string) => (typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v) ? v.toLowerCase() : fallback);
const obj = (v: unknown): Record<string, unknown> => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {});

/** Lenient on purpose: a hand-edited or older file still opens, with gaps filled in and anything unreadable left out. */
export function readIsle(raw: unknown): Isle | null {
  const r = obj(raw);
  if (r.v !== 1) return null;
  const earth = r.earth === undefined ? undefined : readEarth(r.earth);
  if (earth === null) return null;
  const d = plainIsle(n(r.seed, 0, 2 ** 31, 1)), land = obj(r.land), sky = obj(r.sky), air = obj(r.air), falls = obj(r.falls), water = obj(r.water), trees = obj(r.trees);
  const things: Placed[] = [];
  for (const q of Array.isArray(r.things) ? r.things.slice(0, 200) : []) {
    const o = obj(q), t = readThing(o.thing), at = Array.isArray(o.at) ? o.at : [];
    // A file from elsewhere is opened as far as a phone can carry it. The town itself refuses more when you save.
    if (!t.ok || tooBusy([...things, { thing: t.thing }])) continue;
    things.push({ id: String(o.id ?? things.length).slice(0, 40), thing: t.thing, at: [n(at[0], -120, 120, 0), n(at[1], -20, 80, 0), n(at[2], -120, 120, 0)], yaw: n(o.yaw, -7, 7, 0), size: n(o.size, 0.3, 4, 1), ...(typeof o.by === 'string' ? { by: o.by.slice(0, 40) } : {}) });
  }
  return {
    v: 1, name: (typeof r.name === 'string' && readLine(r.name.slice(0, 40), 40)) || d.name, seed: Math.floor(n(r.seed, 0, 2 ** 31, 1)),
    land: { shape: pick(LANDS, land.shape, 'round'), size: n(land.size, 14, 70, 34), height: n(land.height, 1, 40, 6), color: tone(land.color, d.land.color) },
    sky: { hour: n(sky.hour, 0, 1, 0.36), tint: tone(sky.tint, '#ffffff'), stars: n(sky.stars, 0, 1, 0.5) },
    air: { gravity: n(air.gravity, 0.15, 2, 1), wind: n(air.wind, 0, 2, 0.5), mist: n(air.mist, 0, 1, 0.4) },
    falls: { what: pick(FALLS, falls.what, 'nothing'), way: pick(WAYS, falls.way, 'down'), amount: n(falls.amount, 0, 1, 0.5) },
    water: { level: n(water.level, -3, 12, 0), color: tone(water.color, d.water.color) },
    trees: { kind: pick(TREES, trees.kind, 'broad'), color: tone(trees.color, d.trees.color), count: Math.round(n(trees.count, 0, 60, 14)) },
    keep: (Array.isArray(r.keep) ? r.keep : []).slice(0, 40).filter((k): k is [number, number] => Array.isArray(k) && k.length === 2 && k.every((x) => typeof x === 'number' && Number.isFinite(x))),
    things, door: pick(DOORS, r.door, 'me'), ...(earth ? { earth } : {}),
  };
}
