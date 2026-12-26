// A Thing is what people and agents make: a short list of soft shapes and simple habits. It is data. Nothing in it can run.

import { readLine } from './words.ts';

export const SHAPES = ['ball', 'egg', 'block', 'cone', 'rod', 'ring', 'cup', 'leaf', 'cloth', 'wedge', 'star', 'drop'] as const;
export const STUFF = ['wood', 'bark', 'stone', 'moss', 'cloth', 'glow', 'brass', 'fur', 'leaf', 'clay'] as const;
/** What a Thing can notice. */
export const HEARS = ['wave', 'slap', 'near', 'touch', 'night', 'always'] as const;
/** What a Thing can do about it. */
export const DOES = ['note', 'glow', 'hop', 'spin', 'sway', 'spit', 'puff', 'open'] as const;

export type Shape = (typeof SHAPES)[number];
export type Stuff = (typeof STUFF)[number];
export type Hears = (typeof HEARS)[number];
export type Does = (typeof DOES)[number];

export interface Part {
  s: Shape;
  /** Centre in metres. y is up, z is towards whoever looks at it. */
  p: [number, number, number];
  /** Size in metres. */
  z: [number, number, number];
  /** Turn in degrees. */
  r?: [number, number, number];
  /** #rrggbb */
  c: string;
  m?: Stuff;
  /** Parts sharing a limb number move together when a habit names it. */
  limb?: number;
}
export interface Habit {
  on: Hears;
  do: Does;
  /** A MIDI note for `note`, otherwise strength from 0 to 1. */
  n?: number;
  /** Beats to wait first, 0 to 16. */
  wait?: number;
  limb?: number;
}
export type ThingKind = 'hat' | 'thing';
export interface Thing { v: 1; kind: ThingKind; name: string; parts: Part[]; habits: Habit[] }

export const LIMITS = { parts: 40, habits: 6, name: 32, bytes: 12000, hat: 0.9, thing: 4 } as const;

const num = (v: unknown, lo: number, hi: number): number | null => (typeof v === 'number' && Number.isFinite(v) && v >= lo && v <= hi ? Math.round(v * 1000) / 1000 : null);
const triple = (v: unknown, lo: number, hi: number): [number, number, number] | null => {
  if (!Array.isArray(v) || v.length !== 3) return null;
  const t = v.map((x) => num(x, lo, hi));
  return t.includes(null) ? null : (t as [number, number, number]);
};
const has = <T extends string>(list: readonly T[], v: unknown): v is T => typeof v === 'string' && (list as readonly string[]).includes(v);

/** Strict: unknown fields are dropped, anything out of range is refused with a reason a person can act on. */
export function readThing(raw: unknown): { ok: true; thing: Thing } | { ok: false; why: string } {
  const no = (why: string) => ({ ok: false as const, why });
  if (!raw || typeof raw !== 'object') return no('That is not a thing I can read. It should be one JSON object.');
  const t = raw as Record<string, unknown>;
  if (t.v !== 1) return no('It needs "v": 1.');
  if (t.kind !== 'hat' && t.kind !== 'thing') return no('"kind" must be "hat" or "thing".');
  const name = typeof t.name === 'string' && t.name.length <= LIMITS.name ? readLine(t.name, LIMITS.name) : null;
  if (!name || name.length > LIMITS.name) return no(`It needs a "name" of 1 to ${LIMITS.name} letters.`);
  if (!Array.isArray(t.parts) || t.parts.length < 1 || t.parts.length > LIMITS.parts) return no(`It needs 1 to ${LIMITS.parts} parts.`);
  const reach = t.kind === 'hat' ? LIMITS.hat : LIMITS.thing;
  const parts: Part[] = [];
  for (const [i, q] of (t.parts as Record<string, unknown>[]).entries()) {
    if (!q || typeof q !== 'object') return no(`Part ${i + 1} is empty.`);
    if (!has(SHAPES, q.s)) return no(`Part ${i + 1} has a shape I do not know. Shapes: ${SHAPES.join(', ')}.`);
    const p = triple(q.p, -reach, reach), z = triple(q.z, 0.01, reach * 1.5);
    if (!p) return no(`Part ${i + 1} sits outside the ${reach} m it may use.`);
    if (!z) return no(`Part ${i + 1} is too big or too small.`);
    if (typeof q.c !== 'string' || !/^#[0-9a-f]{6}$/i.test(q.c)) return no(`Part ${i + 1} needs a colour like "#c9803a".`);
    const part: Part = { s: q.s, p, z, c: q.c.toLowerCase() };
    if (q.r !== undefined) { const r = triple(q.r, -360, 360); if (!r) return no(`Part ${i + 1} has a turn I cannot read.`); part.r = r; }
    if (q.m !== undefined) { if (!has(STUFF, q.m)) return no(`Part ${i + 1} is made of something I do not know. Try: ${STUFF.join(', ')}.`); part.m = q.m; }
    if (q.limb !== undefined) { const l = num(q.limb, 0, 7); if (l === null) return no(`Part ${i + 1} has a limb outside 0 to 7.`); part.limb = Math.round(l); }
    parts.push(part);
  }
  const habits: Habit[] = [];
  const rawHabits = t.habits ?? [];
  if (!Array.isArray(rawHabits) || rawHabits.length > LIMITS.habits) return no(`It may have up to ${LIMITS.habits} habits.`);
  for (const [i, q] of (rawHabits as Record<string, unknown>[]).entries()) {
    if (!q || typeof q !== 'object' || !has(HEARS, q.on) || !has(DOES, q.do)) return no(`Habit ${i + 1} should look like {"on": "wave", "do": "hop"}. On: ${HEARS.join(', ')}. Do: ${DOES.join(', ')}.`);
    const h: Habit = { on: q.on, do: q.do };
    if (q.n !== undefined) { const n = q.do === 'note' ? num(q.n, 30, 96) : num(q.n, 0, 1); if (n === null) return no(`Habit ${i + 1} has a number out of range.`); h.n = n; }
    if (q.wait !== undefined) { const w = num(q.wait, 0, 16); if (w === null) return no(`Habit ${i + 1} may wait 0 to 16 beats.`); h.wait = Math.round(w * 4) / 4; }
    if (q.limb !== undefined) { const l = num(q.limb, 0, 7); if (l === null) return no(`Habit ${i + 1} has a limb outside 0 to 7.`); h.limb = Math.round(l); }
    habits.push(h);
  }
  const thing: Thing = { v: 1, kind: t.kind, name, parts, habits };
  if (JSON.stringify(thing).length > LIMITS.bytes) return no('It is a little too big. Try fewer parts.');
  return { ok: true, thing };
}
