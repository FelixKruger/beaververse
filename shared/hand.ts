// Changing one piece of a thing by hand: finding the piece under a finger, and what may be done with it. Everything comes back as a
// thing that has been read again, so nothing can be made by hand that could not be written in a file.
import { LIMITS, readThing } from './thing.ts';
import type { Part, Thing } from './thing.ts';

export type P = readonly [number, number, number];
const RAD = Math.PI / 180;
/** Undo the turn of a piece, for a point or a direction. */
function unturn([x, y, z]: P, r: P | undefined): [number, number, number] {
  if (!r) return [x, y, z];
  const [a, b, c] = [-r[0] * RAD, -r[1] * RAD, -r[2] * RAD];
  [y, z] = [y * Math.cos(a) - z * Math.sin(a), y * Math.sin(a) + z * Math.cos(a)];
  [x, z] = [x * Math.cos(b) + z * Math.sin(b), -x * Math.sin(b) + z * Math.cos(b)];
  [x, y] = [x * Math.cos(c) - y * Math.sin(c), x * Math.sin(c) + y * Math.cos(c)];
  return [x, y, z];
}
/** Which piece a look from here, in this direction, meets first. In the thing's own metres. */
export function pieceAt(t: Pick<Thing, 'parts'>, from: P, way: P): number | null {
  let best: number | null = null, near = Infinity;
  t.parts.forEach((q, i) => {
    const o = unturn([from[0] - q.p[0], from[1] - q.p[1], from[2] - q.p[2]], q.r), d = unturn(way, q.r), s = q.z.map((v) => Math.max(v, 0.05) * 0.55);
    const O = o.map((v, k) => v / s[k]!), D = d.map((v, k) => v / s[k]!), a = D[0]! ** 2 + D[1]! ** 2 + D[2]! ** 2, b = O[0]! * D[0]! + O[1]! * D[1]! + O[2]! * D[2]!, c = O[0]! ** 2 + O[1]! ** 2 + O[2]! ** 2 - 1, h = b * b - a * c;
    if (h < 0) return;
    const at = (-b - Math.sqrt(h)) / a;
    if (at > 0 && at < near) { near = at; best = i; }
  });
  return best;
}

const again = (t: Thing, parts: Part[]): Thing | null => { const read = readThing({ ...t, parts }); return read.ok ? read.thing : null; };
const change = (t: Thing, i: number, fn: (p: Part) => Part): Thing | null => (t.parts[i] ? again(t, t.parts.map((p, k) => (k === i ? fn(p) : p))) : null);
/** A colour for this piece, and for everything that melts into one body with it. */
export function dyed(t: Thing, i: number, c: string): Thing | null { const q = t.parts[i]; return q ? again(t, t.parts.map((p, k) => (k === i || (p.c === q.c && p.m === q.m && p.limb === q.limb) ? { ...p, c } : p))) : null; }
export const sizedBy = (t: Thing, i: number, k: number): Thing | null => change(t, i, (p) => ({ ...p, z: p.z.map((v) => Math.min(LIMITS.thing, Math.max(0.03, v * k))) as Part['z'] }));
/** As far as it may go: a thing stays about as big as its place, and never sinks into the ground. */
export const movedBy = (t: Thing, i: number, by: P): Thing | null => change(t, i, (p) => ({ ...p, p: [p.p[0] + by[0], Math.max(0.02, p.p[1] + by[1]), p.p[2] + by[2]].map((v) => Math.round(Math.min(1.9, Math.max(-1.9, v)) * 1000) / 1000) as Part['p'] }));
export function doubled(t: Thing, i: number): Thing | null { const q = t.parts[i]; return q && t.parts.length < LIMITS.parts ? again(t, [...t.parts, { ...q, p: [q.p[0] + Math.max(0.12, q.z[0] * 0.6), q.p[1], q.p[2]] as Part['p'] }]) : null; }
export const without = (t: Thing, i: number): Thing | null => (t.parts.length > 1 ? again(t, t.parts.filter((_, k) => k !== i)) : null);

export const DYES = ['#c0452f', '#e2874a', '#f2b632', '#7d9b3f', '#3f7a55', '#3f6fa6', '#775293', '#d97a94', '#f3ead6', '#8a5a34', '#2f2b2c'] as const;

/** All of it a little smaller, standing on the same ground. */
export const shrunk = (t: Thing, k: number): Thing => again({ ...t }, t.parts.map((p) => ({ ...p, p: p.p.map((v) => Math.round(v * k * 1000) / 1000) as Part['p'], z: p.z.map((v) => Math.max(0.02, Math.round(v * k * 1000) / 1000)) as Part['z'] }))) ?? t;
/** Small enough for its place. `why` says what is wrong with a thing there, or nothing. */
export function fitted(t: Thing, why: (t: Thing) => string | null): Thing { let q = t; for (let i = 0; i < 16 && why(q); i++) q = shrunk(q, 0.95); return why(q) ? t : q; }
