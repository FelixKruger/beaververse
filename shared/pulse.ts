// A small vocabulary for watching how play works. The wire has no free-text fields.
import { hasBadWords, hasLink } from './words.ts';

export const PULSE_STEPS = [
  'came', 'let-go', 'skipped-ride', 'reached-pond', 'first-slap', 'first-jump',
  'was-thrown', 'met-somebody', 'spoke', 'took-paw', 'climbed-mushrooms', 'flopped',
  'chewed-log', 'set-log', 'opened-making', 'made-thing', 'hung-wish', 'opened-islands',
  'started-island', 'dug', 'sailed', 'invited-friend', 'came-by-invitation', 'brought-agent',
  'talked-to-folk', 'opened-pockets', 'came-back', 'slow-device', 'page-error', 'left',
] as const;
export type Step = typeof PULSE_STEPS[number];
export const WAY_IN = ['came', 'reached-pond', 'first-slap', 'first-jump', 'chewed-log', 'set-log'] as const;
export const DAY = 86_400_000;
export const utcDay = (at: number): number => Math.floor(at / DAY);
export const PULSE_MINUTE = 60_000;
export const SAMPLE_MS = 20_000;
export const RECENT_DAYS = 14;
export const RECENT_LIMIT = 200;

// Keep material and building vocabulary only. Even a frequently submitted name, key, or
// arbitrary lowercase word must not become analytics. These are candidates, not sketch recipes.
const VOCABULARY = new Set(('aqueduct abacus aviary balustrade barometer belfry bellows boardwalk bollard bridle buttress cairn caliper canopy carousel cistern conservatory corkscrew corral derrick dovecote drawbridge easel ferris flume forge fountain fulcrum gazebo greenhouse greenhouse hearth kiln knocker labyrinth lintel loom maze millstone observatory ocarina orchard paddlewheel pagoda parapet periscope pergola pier pulley rainbarrel rampart rattle reservoir rotunda rudder scaffold sluice sundial telescope terrarium tidal tiller toboggan tollgate trebuchet trellis turnstile viaduct waterwheel weathervane weir winch windlass xylophone zither').split(' '));
export function pulseWord(raw: unknown): string | null {
  return typeof raw === 'string' && /^[a-z]{3,16}$/.test(raw) && VOCABULARY.has(raw) && !hasBadWords(raw) && !hasLink(raw) ? raw : null;
}
export function sketchMisses(line: string): string[] {
  if (hasLink(line) || hasBadWords(line) || /[@\d]/.test(line)) return [];
  return [...new Set((line.match(/\b[A-Za-z]+\b/g) ?? []).flatMap(word => pulseWord(word) ?? []))].slice(0, 4);
}

export interface PulseBatch {
  t: 'pulse'; visit: string; age: number; start: boolean; phone: boolean; returning: boolean;
  steps: [Step, number][]; words: string[]; hidden: boolean; end: boolean;
}
const STEPS: ReadonlySet<string> = new Set(PULSE_STEPS);
const boundedSecond = (n: unknown): n is number => typeof n === 'number' && Number.isInteger(n) && n >= 0 && n <= 86400;
export function readPulse(raw: unknown): PulseBatch | null {
  const m = raw as Partial<PulseBatch> | null;
  if (!m || m.t !== 'pulse' || typeof m.visit !== 'string' || !/^[a-f0-9]{32}$/.test(m.visit) || !boundedSecond(m.age)) return null;
  if ([m.start, m.phone, m.returning, m.hidden, m.end].some(x => typeof x !== 'boolean')) return null;
  if (!Array.isArray(m.steps) || m.steps.length > PULSE_STEPS.length || !Array.isArray(m.words) || m.words.length > 4) return null;
  const steps: PulseBatch['steps'] = [];
  for (const row of m.steps) {
    if (!Array.isArray(row) || row.length !== 2 || !STEPS.has(row[0]) || !boundedSecond(row[1]) || row[1] > m.age) return null;
    steps.push([row[0], row[1]]);
  }
  return { t: 'pulse', visit: m.visit, age: m.age, start: m.start!, phone: m.phone!, returning: m.returning!, hidden: m.hidden!, end: m.end!, steps, words: m.words.flatMap(w => pulseWord(w) ?? []) };
}

export interface PulseDay {
  visits: number; phones: number; returning: number; together: number; peak: number;
  steps: Partial<Record<Step, number>>;
  minutes: [number, number, number, number];
  stood: Record<string, number>; left: Record<string, number>;
}
export const quietDay = (): PulseDay => ({ visits: 0, phones: 0, returning: 0, together: 0, peak: 0, steps: {}, minutes: [0, 0, 0, 0], stood: {}, left: {} });
export interface RecentVisit { day: number; steps: PulseBatch['steps'] }
export interface PulseTotals { days: Record<number, PulseDay>; recent: RecentVisit[]; words: Record<string, number> }
export const quietPulse = (): PulseTotals => ({ days: {}, recent: [], words: {} });
/** Eight metres to a square in and around town. The far valley is counted in squares four times as wide, written as the small square in the middle of each. */
export function square(x: number, z: number): string | null {
  if (Math.abs(x) < 128 && Math.abs(z) < 128) return `${Math.floor(x / 8)},${Math.floor(z / 8)}`;
  return Math.abs(x) < 352 && z > -128 && z < 704 ? `${Math.floor(x / 32) * 4 + 2},${Math.floor(z / 32) * 4 + 2}` : null;
}
export const minuteBand = (seconds: number): 0 | 1 | 2 | 3 => seconds < 60 ? 0 : seconds < 300 ? 1 : seconds < 900 ? 2 : 3;
export const respectsPrivacy = (headers: Headers): boolean => headers.get('DNT') === '1' || headers.get('Sec-GPC') === '1';

/** Use complete days and omit the day the change happened. */
export function effect(days: PulseTotals['days'], at: number, step: Step, now: number) {
  const d = utcDay(at);
  const week = (start: number) => {
    let visits = 0, reached = 0;
    for (let i = start; i < start + 7; i++) { visits += days[i]?.visits ?? 0; reached += days[i]?.steps[step] ?? 0; }
    return { visits, rate: visits ? Math.round(100 * reached / visits) : 0 };
  };
  const before = week(d - 7), after = week(d + 1);
  return before.visits < 30 || after.visits < 30 || utcDay(now) < d + 8 ? null : { before, after };
}
