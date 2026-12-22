// The Big Flop. Metres, seconds and radians; the room judges observations, never a submitted score.
import { bellAt } from './bell.ts';
import { BOOM, TREE, trunkRadius } from './plan.ts';
import type { P3 } from './plan.ts';
import { inPond, POND } from './pond.ts';

export const MUSHROOMS = Array.from({ length: 16 }, (_, i) => {
  const y = 0.75 + i * 1.15, a = (15 - i) * 0.14;
  const r = Math.max(trunkRadius(y) + 1.25, i < 12 ? 10.9 : 10.9 - (i - 11) * 1.45);
  return { at: [TREE.x + Math.sin(a) * r, y, TREE.z + Math.cos(a) * r] as P3, r: i === 5 || i === 10 ? 1.8 : 1.35, rest: i === 5 || i === 10 || i === 15 };
});
export const bounceSpeed = (height: number, timed: boolean): number => 8.2 + height * 0.025 + (timed ? 1.8 : 0);
export function springAt(x: number, y: number, z: number): { height: number; rest: boolean; index: number } | null {
  const i = MUSHROOMS.findIndex((m) => Math.abs(y - m.at[1]) < 0.2 && Math.hypot(x - m.at[0], z - m.at[2]) < m.r);
  if (i >= 0) return { height: y, rest: MUSHROOMS[i]!.rest, index: i };
  if (Math.abs(x - BOOM.to[0]) < BOOM.width && z > BOOM.from[2] && z < BOOM.to[2] + 0.4 && Math.abs(y - BOOM.to[1]) < 0.5) return { height: y, rest: true, index: 16 };
  return null;
}
export interface FlopFacts { height: number; turns: number; flat: number; x: number; z: number; bell: boolean; plonk: boolean; together: boolean; feet?: boolean }
export interface Flop extends FlopFacts { id: number; by: string; name: string; at: number; cards: [string, string, string]; lines: [string, string, string]; score: number }
const clamp = (x: number, a = 0, b = 1) => Math.max(a, Math.min(b, x));
export function judge(f: FlopFacts): Pick<Flop, 'cards' | 'lines' | 'score'> {
  const centre = clamp(1 - Math.hypot(f.x / POND.b, f.z / POND.a));
  const merit = clamp(f.height / 24) * 3 + Math.min(3, f.turns) * 0.6 + f.flat * 3 + centre * 1.2 + (f.plonk ? 0.5 : 0) + (f.together ? 0.5 : 0);
  const score = Math.round(clamp(merit, 0.4, 9.8) * 10) / 10, superb = score >= 9;
  const cards: Flop['cards'] = f.bell ? ['B flat', '10', 'LOUD'] : [score.toFixed(1), String(superb ? 10 : Math.max(2, Math.round(score))), score < 2 ? 'NO' : String(Math.min(4, Math.max(1, Math.round(score / 2.4))))];
  const degrees = Math.round(Math.acos(clamp(f.flat)) * 180 / Math.PI);
  const lines: Flop['lines'] = [
    f.turns >= 1 && f.flat > 0.9 ? `${f.turns} full ${f.turns === 1 ? "turn" : "turns"}. ${degrees} degrees off flat on entry.` : f.flat < 0.25 && f.feet ? 'Feet first. That is getting into a bath, not diving.' : f.flat > 0.8 ? 'Untidy on the way down, flat at the bottom. It counts.' : 'I have seen pine cones enter with more commitment.',
    f.flat > 0.8 ? 'Good timber hits flat. I know the sound.' : Math.hypot(f.x / POND.b, f.z / POND.a) > 0.85 ? 'You hit the pond edge. I felt that in my grain.' : 'I would clap, if my arms hinged.',
    f.turns > 2 ? 'Too much spinning. Nobody asked for spinning.' : f.height * f.flat > 12 ? 'Loud. The tadpoles were napping.' : 'A wet noise. Hardly news in a pond.',
  ];
  return { cards, lines, score };
}
interface Sample { at: P3; pitch: number; mode: string; ms: number; yaw: number }
interface Flight { start: number; top: number; turns: number; yawTurns: number; bell: boolean; last: Sample }
/** A bounded observation window. A teleport, stale sample or impossible vertical step ends the attempt. */
export class FlopBook {
  readonly last = new Map<string, Flop>();
  best: Flop[] = [];
  private dusk = -1;
  private duskBest: Flop[] = [];
  atBell(now: number): Flop[] | null { const window = bellAt(now); return window.active ? (window.start === this.dusk ? this.duskBest : []) : null; }
  private readonly flights = new Map<string, Flight>();
  private readonly board = new Map<string, number>();
  private pending: Flop[] = [];
  private serial = 0;
  private night = -1;
  observe(by: string, name: string, at: P3, mode: string, pitch: number, now: number, plonk = true, yaw = 0): Flop | null {
    this.resetNight(now);
    const onBoard = Math.abs(at[0] - BOOM.to[0]) < 1.2 && at[2] >= BOOM.from[2] - 1 && at[2] <= BOOM.to[2] + 0.5 && Math.abs(at[1] - BOOM.to[1]) < 0.7 && !['air', 'flop', 'flail', 'ride'].includes(mode);
    if (onBoard) { if (!this.board.has(by)) this.board.set(by, now); this.flights.delete(by); return null; }
    let f = this.flights.get(by);
    if (!f) {
      const ready = this.board.get(by); this.board.delete(by);
      if (ready === undefined || now - ready < 200 || at[1] < 15 || at[1] > 21) return null;
      f = { start: now, top: at[1], turns: 0, yawTurns: 0, bell: false, last: { at, pitch, mode, ms: now, yaw } }; this.flights.set(by, f); return null;
    }
    const dt = (now - f.last.ms) / 1000, dy = at[1] - f.last.at[1];
    if (dt <= 0 || dt > 0.8 || now - f.start > 12000 || Math.hypot(at[0] - f.last.at[0], at[2] - f.last.at[2]) > 10 * dt + 0.4 || Math.abs(dy) > 30 * dt + 0.5 || at[1] > 25) { this.forget(by); return null; }
    f.top = Math.max(f.top, at[1]);
    f.turns += Math.min(Math.abs(pitch - f.last.pitch), dt * 5.5);
    f.yawTurns += Math.min(Math.abs(Math.atan2(Math.sin(yaw - f.last.yaw), Math.cos(yaw - f.last.yaw))), dt * 3.5);
    f.bell ||= Math.abs(at[0]) < 1 && Math.abs(at[2] + 8.2) < 1 && at[1] > 5.5 && at[1] < 7.8;
    const entered = f.last.at[1] > POND.water - 0.4 && at[1] <= POND.water && dy < 0 && inPond(at[0], at[2]);
    f.last = { at, pitch, mode, ms: now, yaw };
    if (!entered) return null;
    this.forget(by);
    const facts: FlopFacts = { height: Math.round((f.top - POND.water) * 10) / 10, turns: Math.floor(f.turns / (Math.PI * 2)) + Math.floor(f.yawTurns / (Math.PI * 2)), flat: Math.abs(Math.sin(pitch)), x: at[0], z: at[2], bell: f.bell, feet: Math.cos(pitch) > 0.9, plonk: plonk && Math.hypot(at[0], at[2] + 7) < 0.85, together: false };
    const flop: Flop = { ...facts, ...judge(facts), by, name, id: ++this.serial, at: now };
    for (const q of this.pending) if (q.by !== by && now - q.at <= 1000) { q.together = flop.together = true; Object.assign(q, judge(q)); }
    Object.assign(flop, judge(flop)); this.pending.push(flop); return flop;
  }
  forget(by: string): void { this.flights.delete(by); this.board.delete(by); }
  /** Not only their flight: their name comes off the board too. */
  erase(by: string): void { this.forget(by); this.last.delete(by); this.best = this.best.filter((f) => f.by !== by); this.pending = this.pending.filter((f) => f.by !== by); this.duskBest = this.duskBest.filter((f) => f.by !== by); }
  private resetNight(now: number): void { const n = Math.floor((now - 12 * 3600000) / 86400000); if (n !== this.night) { this.night = n; this.best = []; this.pending = []; this.last.clear(); this.flights.clear(); this.board.clear(); } }
  step(now: number): Flop[] {
    this.resetNight(now);
    const ready = this.pending.filter((f) => now - f.at >= 2600); this.pending = this.pending.filter((f) => now - f.at < 2600);
    for (const f of ready) {
      const bell = bellAt(f.at);
      if (bell.active) {
        if (bell.start !== this.dusk) { this.dusk = bell.start; this.duskBest = []; }
        this.duskBest = [...this.duskBest, f].sort((a, b) => b.score - a.score || a.at - b.at).slice(0, 3);
      }
      this.last.set(f.by, f); this.best = [...this.best, f].sort((a, b) => b.score - a.score || a.at - b.at).slice(0, 3); }
    return ready;
  }
}
