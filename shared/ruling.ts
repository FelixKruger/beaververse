import { hasBadWords, hasLink } from './words.ts';

export const PAWS_TO_BUILD = 5;
export const UNDO_RULING_MS = 10_000;
export const REASONS = {
  fits: 'Because you made something that fits its spot.',
  look: 'Because you made something that needs a second look.',
  continuation: 'Because you carried on with someone’s work.',
  carried: 'Because you carried on with something and it still fits its spot.',
  reported: 'Because other beavers asked for a second look.',
  small: 'Because you asked for something small enough to stand in town.',
  bigger: 'Because you asked for more than one small thing can do.',
  sharing: 'Because you asked to share words that need a second look.',
  backed: 'Because enough beavers added a paw.',
  built: 'Because you asked for something the night shift could build.',
  owner: 'Because whoever looks after the town had a look.',
  taken: 'Because whoever looks after the town took it back.',
  desk: 'Because whoever looks after the town wants to see everything first.',
} as const;
export type Reason = keyof typeof REASONS;
export type PieceStatus = { state: 'shown' | 'waiting'; verdict?: 'undone' | 'hidden' | 'cleared' };
export type Sharing = 'small' | 'bigger' | 'held';
export type Choice = 'yes' | 'no' | 'ask' | 'small' | 'bigger' | 'restore';
export interface Ruling {
  stamp: string; target: 'piece' | 'wish' | 'priority'; id: string; at: number;
  who: 'architect' | 'owner'; choice: Choice; reason: Reason; because: string;
  wish?: string;
  pieceBefore?: PieceStatus; wishBefore?: Sharing; model?: true;
}
export interface TownSwitches { architect: boolean; doors: boolean; pulse: boolean; chat: boolean }
export const OPEN_TOWN: TownSwitches = { architect: true, doors: true, pulse: true, chat: true };

const MODEL_REASONS = ['fits', 'look', 'continuation'] as const;
export function readModelRuling(raw: unknown): { choice: 'yes' | 'no' | 'ask'; reason: typeof MODEL_REASONS[number]; because: string } | null {
  if (typeof raw !== 'string' || raw.length > 1000) return null;
  let m: { choice?: unknown; reason?: unknown; because?: unknown };
  try { m = JSON.parse(raw); } catch { return null; }
  if (!m || Object.keys(m).length !== 3 || !['yes', 'no', 'ask'].includes(String(m.choice))) return null;
  if (!(MODEL_REASONS as readonly unknown[]).includes(m.reason)) return null;
  const { because } = m;
  if (typeof because !== 'string' || because.length > 140 || !/^Because you [\p{L}\p{M} ,’'-]+[.]$/u.test(because) || hasBadWords(because) || hasLink(because)) return null;
  if ((m.choice === 'yes') !== (m.reason === 'fits')) return null;
  return { choice: m.choice as 'yes' | 'no' | 'ask', reason: m.reason as typeof MODEL_REASONS[number], because };
}
