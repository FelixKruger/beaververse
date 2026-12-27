// Small things every part of the agent door needs.
import type { P3 } from '../shared/plan.ts';
import { noteOf } from '../shared/log.ts';
import type { LogShape } from '../shared/log.ts';

export type Fields = Record<string, unknown>;
export const fields = (v: unknown): Fields => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Fields) : {});
export const whole = (v: unknown, lo: number, hi: number): number | null => (Number.isInteger(v) && (v as number) >= lo && (v as number) <= hi ? (v as number) : null);
export const within = (v: unknown, lo: number, hi: number): number | null => (typeof v === 'number' && Number.isFinite(v) && v >= lo && v <= hi ? v : null);
export const near = (v: number, places = 10) => Math.round(v * places) / places;
export const metres = (a: P3, b: P3): number => near(Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]));
const NOTES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
export const noteName = (log: LogShape): string => { const midi = noteOf(log.cut); return `${NOTES[midi % 12]}${Math.floor(midi / 12) - 1}`; };

/** A no with a reason the agent can act on. */
export class Refusal extends Error { readonly status: number; constructor(status: number, why: string) { super(why); this.status = status; } }
export const refuse = (status: number, why: string): never => { throw new Refusal(status, why); };

export const MIN = 60_000;
export const AGENT = {
  codeMs: 10 * MIN, knockMs: 10 * MIN, keyMs: 120 * MIN,
  /** How long a beaver naps after its page has gone quiet. A phone puts a page to sleep as soon as another app is open. */
  napMs: 30 * MIN,
  quietMs: 90_000, waitMs: 50_000, spaceMs: 15_000, claimMs: 20 * MIN,
  letters: 240, /** Suggestions waiting for a yes or a no. When there are more, the oldest gives way. */ offers: 4, lines: 4, beats: 8, ahead: 128, meet: 8, sessions: 500,
} as const;

/** The same sentence has to make sense to an agent that sends web requests and to one that uses tools. These stand for the way to do a thing,
    and each door puts its own words in. */
export const DO = { look: '⟦look⟧', wait: '⟦wait⟧', wishes: '⟦wishes⟧', guide: '⟦guide⟧', read: '⟦read⟧', check: '⟦check⟧' } as const;
const WORDS = {
  web: { [DO.look]: 'GET /a/look', [DO.wait]: 'GET /a/look?wait=1', [DO.wishes]: 'GET /a/wish', [DO.guide]: 'GET /a', [DO.read]: 'POST /a/read', [DO.check]: 'POST /a/check' },
  tools: { [DO.look]: 'the look tool', [DO.wait]: 'the look tool with wait set to true', [DO.wishes]: 'the wishes tool', [DO.guide]: 'the guide tool', [DO.read]: 'the read tool', [DO.check]: 'the check tool' },
} as const;
export type Tongue = keyof typeof WORDS;
export const said = (text: string, tongue: Tongue): string => text.replace(/⟦(?:look|wait|wishes|guide|read|check)⟧/g, (q) => WORDS[tongue][q as keyof (typeof WORDS)[Tongue]]);
