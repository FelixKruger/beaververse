// Canned wishes and answers, so tests and strangers can walk the whole path with no AI and no account.
// The builder's second try is broken on purpose, and the reviewer asks for one fix, so every branch gets used.
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import type { Thing } from '../../shared/thing.ts';
import type { Answer, Engine } from './engines.ts';

const said = (what: object): Answer => ({ ok: true, text: JSON.stringify(what), model: 'canned answers, no AI', tokens: null, limit: false, seconds: 0 });

/** A stool with a book under its short leg. */
export const stool = (seat = 0.3): Thing => ({
  v: 1, kind: 'thing', name: 'Stool with one opinion',
  parts: [
    { s: 'rod', p: [0, 0.62, 0], z: [0.74, seat, 0.74], c: '#b57a42', m: 'wood' },
    { s: 'rod', p: [0.24, 0.26, 0.18], z: [0.12, 0.52, 0.12], c: '#8a5a34', m: 'wood' },
    { s: 'rod', p: [-0.24, 0.26, 0.18], z: [0.12, 0.52, 0.12], c: '#8a5a34', m: 'wood' },
    { s: 'rod', p: [0, 0.33, -0.26], z: [0.12, 0.42, 0.12], c: '#8a5a34', m: 'wood' },
    { s: 'block', p: [0, 0.06, -0.26], z: [0.3, 0.12, 0.38], c: '#3c4a86', m: 'cloth' },
    { s: 'ball', p: [0.3, 0.84, 0.05], z: [0.12, 0.12, 0.12], c: '#ffb347', m: 'glow', limb: 1 },
  ],
  habits: [{ on: 'touch', do: 'hop', n: 0.4, limb: 1 }, { on: 'night', do: 'glow', n: 0.7 }],
});
const floating: Thing = { v: 1, kind: 'thing', name: 'Cloud nobody tied down', parts: [{ s: 'block', p: [0, 0.2, 0], z: [0.5, 0.4, 0.5], c: '#8b8078', m: 'stone' }, { s: 'ball', p: [0, 1.2, 0], z: [0.6, 0.4, 0.5], c: '#f2e2be', m: 'cloth' }], habits: [] };

export function cannedBuilder(): Engine {
  return { name: 'Pretend builder', family: 'nobody', ask: async (q) => said({ things: q.text.includes('ONE FIX') ? [stool(0.16)] : [stool(), floating] }) };
}

export function cannedReviewer(): Engine {
  let asked = 0;
  return {
    name: 'Pretend reviewer', family: 'nobody either',
    // Odd questions are first looks and even ones are the second look at the same thing.
    ask: async () => said(++asked % 2 ? { things: [{ says: 'fix', reasons: ['The book under the short leg is the joke, and the seat is too thick to see past.'], fix: 'Make the seat half as thick.' }], best: 1 } : { things: [{ says: 'pass', reasons: ['Now you see the book. Somebody lives with this stool.'], fix: '' }], best: 1 }),
  };
}

/** Two people, three wishes. One of them asked twice, so one wish has to wait. */
export function cannedWishes(file: string): void {
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, JSON.stringify({ wishes: [
    { id: 'p1', spot: 'fire-side', text: 'somewhere to sit that does not mind being wet', by: 'one', at: 1, state: 'waiting' },
    { id: 'p2', spot: null, text: 'a second seat', by: 'one', at: 2, state: 'waiting' },
    { id: 'p3', spot: 'meadow', text: 'something to sit on out in the long grass', by: 'two', at: 3, state: 'waiting' },
  ], things: [] }, null, 2));
}
