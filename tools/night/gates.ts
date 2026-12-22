// What plain code can tell about a Thing before anybody with taste has to look at it.
// Every refusal is a sentence the maker can act on. Used by the night, by the world check and by anyone's agent.
import { readThing } from '../../shared/thing.ts';
import type { Part, Thing } from '../../shared/thing.ts';
import { SCALE } from '../../shared/log.ts';
import { SPOTS } from '../../shared/plan.ts';
import type { Spot } from '../../shared/plan.ts';
import { tooBig } from '../../shared/room.ts';
import { hasBadWords, hasLink } from '../../shared/words.ts';

export interface Measures {
  pieces: number; habits: number; bytes: number;
  /** Metres. */
  wide: number; tall: number; deep: number;
  /** How far the lowest piece is above the ground, or the highest below the hook. Negative is dug in. */
  gap: number;
  /** Pieces that touch nothing that touches the ground. */
  loose: number;
  /** Square metres of glowing surface. */
  glow: number;
  /** The most similar thing already in town, 0 to 1. */
  like: number; likeWhat: string | null;
}

type Box = { lo: [number, number, number]; hi: [number, number, number] };
const round = (v: number, d = 2) => Math.round(v * 10 ** d) / 10 ** d;

/** The space a piece takes up once it has been turned. */
export function boxOf(p: Part): Box {
  const [x, y, z] = (p.r ?? [0, 0, 0]).map((d) => (d * Math.PI) / 180) as [number, number, number];
  const [a, b, c, d, e, f] = [Math.cos(x), Math.sin(x), Math.cos(y), Math.sin(y), Math.cos(z), Math.sin(z)];
  const turn = [[c * e, -c * f, d], [a * f + b * d * e, a * e - b * d * f, -b * c], [b * f - a * d * e, b * e + a * d * f, a * c]];
  const half = turn.map((row) => row.reduce((sum, v, i) => sum + Math.abs(v) * p.z[i]! / 2, 0));
  return { lo: p.p.map((v, i) => v - half[i]!) as Box['lo'], hi: p.p.map((v, i) => v + half[i]!) as Box['hi'] };
}

const all = (boxes: Box[]): Box => ({
  lo: [0, 1, 2].map((i) => Math.min(...boxes.map((b) => b.lo[i]!))) as Box['lo'],
  hi: [0, 1, 2].map((i) => Math.max(...boxes.map((b) => b.hi[i]!))) as Box['hi'],
});

/** Which pieces are held up by something, starting from the ground or the hook. */
function looseParts(boxes: Box[], hangs: boolean): number[] {
  const near = 0.06, whole = all(boxes), held = new Set(boxes.flatMap((b, i) => (hangs ? b.hi[1] >= whole.hi[1] - near : b.lo[1] <= whole.lo[1] + near) ? [i] : []));
  for (const i of held) boxes.forEach((b, j) => { if (!held.has(j) && [0, 1, 2].every((k) => b.lo[k]! - near <= boxes[i]!.hi[k]! && b.hi[k]! + near >= boxes[i]!.lo[k]!)) held.add(j); });
  return boxes.flatMap((_, i) => (held.has(i) ? [] : [i]));
}

const channels = (c: string) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16) / 255);

/** How alike two things look, 0 to 1, whatever their size. A repaint scores about 0.85. */
export function alike(a: Thing, b: Thing): number {
  const shape = (t: Thing) => {
    const box = all(t.parts.map(boxOf)), mid = [0, 1, 2].map((i) => (box.lo[i]! + box.hi[i]!) / 2), big = Math.max(...[0, 1, 2].map((i) => box.hi[i]! - box.lo[i]!)) || 1;
    return t.parts.map((p) => ({ s: p.s, at: p.p.map((v, i) => (v - mid[i]!) / big), size: p.z.map((v) => v / big), c: channels(p.c) }));
  };
  const A = shape(a), B = shape(b), free = new Set(B.keys());
  const far = (p: number[], q: number[]) => Math.hypot(...p.map((v, i) => v - q[i]!));
  let sum = 0;
  for (const p of A) {
    let best = 0, who = -1;
    for (const j of free) {
      const q = B[j]!, k = (p.s === q.s ? 0.35 : 0) + 0.35 * Math.max(0, 1 - far(p.at, q.at) / 0.3) + 0.15 * Math.max(0, 1 - far(p.size, q.size) / 0.3) + 0.15 * Math.max(0, 1 - far(p.c, q.c));
      if (k > best) { best = k; who = j; }
    }
    if (who >= 0) { free.delete(who); sum += best; }
  }
  return sum / Math.max(A.length, B.length);
}

export function measure(thing: Thing, hangs = false, others: readonly Thing[] = []): Measures {
  const boxes = thing.parts.map(boxOf), box = all(boxes);
  const glow = thing.parts.filter((p) => p.m === 'glow').reduce((sum, { z: [x, y, z] }) => sum + 2 * (x * y + y * z + z * x), 0);
  const near = others.map((o) => ({ k: alike(thing, o), name: o.name })).sort((p, q) => q.k - p.k)[0];
  return {
    pieces: thing.parts.length, habits: thing.habits.length, bytes: JSON.stringify(thing).length,
    wide: round(box.hi[0] - box.lo[0]), tall: round(box.hi[1] - box.lo[1]), deep: round(box.hi[2] - box.lo[2]),
    gap: round(hangs ? -box.hi[1] : box.lo[1]), loose: looseParts(boxes, hangs).length, glow: round(glow),
    like: round(near?.k ?? 0), likeWhat: near?.name ?? null,
  };
}

const SELLING = /\b(official|admin|moderator|sponsor(ed)?|discount|casino|crypto|subscribe)\b/i;

export function nameTrouble(name: string): string | null {
  if (!/^[\p{L}\p{M}\p{N}' ,.!?-]+$/u.test(name)) return 'Names are letters, digits and plain punctuation. Nothing else.';
  if (hasBadWords(name) || hasLink(name)) return 'Not that name. Pick one you would say to somebody new.';
  if (SELLING.test(name)) return 'That name sounds like it wants something. Name what it is.';
  return name.length > 3 && name === name.toUpperCase() ? 'No need to shout the name.' : null;
}

/** Glow a spot can carry before it stops being an evening. */
const glowBudget = (size: number) => 0.5 + 0.25 * size * size;

/** Everything that is wrong with it, in words. An empty list is a pass. */
export function problems(thing: Thing, spot: Spot | null, others: readonly Thing[] = []): { why: string[]; measures: Measures } {
  const hangs = spot?.hangs ?? false, m = measure(thing, hangs, others), why: string[] = [], size = thing.kind === 'hat' ? 0.9 : spot?.size ?? 3;
  const name = nameTrouble(thing.name), limbs = new Set(thing.parts.map((p) => p.limb));
  if (name) why.push(name);
  if (thing.kind === 'thing') {
    const big = Math.max(m.wide, m.tall, m.deep), room = tooBig(thing, spot?.id ?? 'meadow');
    if (room) why.push(room);
    if (m.gap > 0.08) why.push(hangs ? `Its top is ${m.gap} m under the hook. Bring the highest piece up to y = 0.` : `It floats ${m.gap} m off the ground. Bring the lowest piece down to y = 0.`);
    if (m.gap < -0.35) why.push(hangs ? `It pokes ${-m.gap} m above the hook. Hang everything below y = 0.` : `It is buried ${-m.gap} m deep. The ground is y = 0.`);
    const loose = looseParts(thing.parts.map(boxOf), hangs).filter((i) => thing.parts[i]!.m !== 'glow' || Math.max(...thing.parts[i]!.z) > 0.2);
    if (loose.length) why.push(`${loose.length === 1 ? 'Piece' : 'Pieces'} ${loose.map((i) => i + 1).join(', ')} ${loose.length === 1 ? 'hangs' : 'hang'} in the air touching nothing. Only small glowing pieces may do that.`);
    if (big < size * 0.2) why.push(`It is only ${big} m at its biggest. Nobody will find it in a ${size} m spot.`);
  }
  if (size < 1.2 && m.pieces > 30) why.push(`${m.pieces} pieces in something this small turns to porridge on a phone. Try 30 or fewer.`);
  if (m.glow > glowBudget(size)) why.push(`${m.glow} square metres of glow is too much for this spot. Keep it under ${round(glowBudget(size))}, and let one part be the light.`);
  for (const [i, h] of thing.habits.entries()) {
    if (h.do === 'note' && h.n === undefined) why.push(`Habit ${i + 1} plays a note but does not say which. Add "n".`);
    if (h.do === 'note' && h.n !== undefined && !(SCALE as readonly number[]).includes(h.n)) why.push(`Note ${h.n} fights with the pond. Use one of ${SCALE.join(', ')}.`);
    if (h.do === 'note' && h.on === 'always') why.push('A note that never stops drives people out of town. Let something set it off.');
    if (h.limb !== undefined && !limbs.has(h.limb)) why.push(`Habit ${i + 1} moves limb ${h.limb}, but no piece has that limb number.`);
  }
  if (m.like > 0.82) why.push(`It is very nearly "${m.likeWhat}", which we already have.`);
  return { why, measures: m };
}

/** One answer from a builder, all the way from raw JSON to a yes or a list of reasons. */
export function gate(raw: unknown, spot: Spot | null, others: readonly Thing[]): { thing: Thing | null; why: string[]; measures: Measures | null } {
  const read = readThing(raw);
  if (!read.ok) return { thing: null, why: [read.why], measures: null };
  if (spot && read.thing.kind !== 'thing') return { thing: read.thing, why: ['A hat cannot stand in a spot. "kind" should be "thing".'], measures: null };
  return { thing: read.thing, ...problems(read.thing, spot, others) };
}

export const spotCalled = (id: string | null | undefined): Spot | null => SPOTS.find((s) => s.id === id) ?? null;

/** A wish as the night may use it: plain, short, and with nobody's private details in it. */
export function readWish(text: string): { ok: true; text: string } | { ok: false; why: string } {
  const plain = text.replace(/[\p{C}\s]+/gu, ' ').trim().slice(0, 300);
  if (plain.length < 3) return { ok: false, why: 'There is not enough here to build from.' };
  if (hasLink(plain) || /\S@\S|(^|\s)@\w|\d[\d\s().-]{6,}\d/.test(plain)) return { ok: false, why: 'It has an address, a link or a number in it, so a person should read it first.' };
  if (hasBadWords(plain)) return { ok: false, why: 'Not in those words. Try it kinder and it can hang again.' };
  return { ok: true, text: plain };
}
