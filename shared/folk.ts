// Small repeatable minds: utility choices, short prerequisite plans, real paths, and bounded games.
import { FOLK_GRAPH } from './folk-graph.ts';
import { Navigation, blocked, distance } from './folk-nav.ts';
import type { Block } from './folk-nav.ts';
import { FOLK_WORDS as W } from './folk-words.ts';
import type { FolkJob } from './folk-words.ts';
import { damPoint, DAM, groundHeight, stairPoint } from './plan.ts';
import type { P3 } from './plan.ts';

export const FOLK_PLACES: Record<string, P3> = {
  landing: [-3.8, 0, 13], fire: [-10.2, 0, 3.4], timber: [-13.8, 0, -5.4], pile: [-4.5, 0, 11.2],
  lamp: [-8.7, 0, 10.7], bridge: [9.5, 0.6, 15.5], bank: [13.5, 0, 20.5],
  stair: stairPoint(0), crest: stairPoint(1), deck: damPoint(0.65, DAM.inner + 1, DAM.crest),
};
export interface FolkPerson { id: string; at: P3; mode: string }
export interface FolkView { id: number; at: P3; yaw: number; job: FolkJob; doing: boolean; held: boolean; lit: boolean; wet: boolean; look: number; line: string }
interface Folk extends FolkView { planner: Generator<void,P3[]> | null; path: P3[]; goal: P3; next: number; tired: number; afraid: number; stuck: number; attempts: number; work: number; target: string | null; done: number }
export interface FolkGame { owner: string; kind: 'hide' | 'tag'; phase: 'count' | 'seek' | 'won' | 'lost'; until: number; end: number }
let navigation: Navigation | null = null;
export const folkNavigation = () => navigation ??= new Navigation(FOLK_GRAPH);
const eye = (p: P3): P3 => [p[0], p[1] + 0.65, p[2]];

export class FolkSim {
  readonly nav = folkNavigation();
  readonly folk: Folk[] = [];
  readonly lamps = new Set<number>();
  game: FolkGame | null = null;
  time = 0;
  movedLogs = 0;
  private seed: number;
  private bell = false;
  private round = 0;
  private next = 0;
  constructor(seed = 71) {
    this.seed = seed;
    const starts: P3[] = [[-8.7, 0, 10.7], [-13.8, 0, -5.4], [-5.2, 0, 14.4], [11.5, 0, 18], [12.3, 0, 18.5], [-7.2, 0, 9.6]];
    starts.forEach((p, id) => {
      const at = this.nav.graph.points[this.nav.nearest(p)]!.slice() as P3;
      this.folk.push({ id, at, yaw: 0, job: id === 5 ? 'travel' : 'wait', doing: false, held: false, lit: false, wet: false, look: 0, line: '', planner: null, path: [], goal: at, next: 0, tired: 0, afraid: 0, stuck: 0, attempts: 0, work: 0, target: null, done: 0 });
    });
  }
  /** Stand still for somebody who has come to sit beside you. */
  pause(id: number, seconds: number): void { const f = this.folk[id]; if (!f || (f.id === 2 && this.game)) return; f.path = []; f.planner = null; f.afraid = 0; f.next = Math.max(f.next, this.time + seconds); }
  private random(): number { this.seed = (Math.imul(1664525, this.seed) + 1013904223) >>> 0; return this.seed / 4294967296; }
  views(): FolkView[] { return this.folk.map(f => ({ id: f.id, at: f.at.map(n => Math.round(n * 100) / 100) as P3, yaw: Math.round(f.yaw * 100) / 100, job: f.job, doing: f.doing, held: f.held, lit: f.lit, wet: f.wet, look: f.look, line: f.line })); }
  leave(owner: string): void { if (this.game?.owner === owner) this.game = null; for (const f of this.folk) if (f.target === owner) { f.target = null; f.next = 0; } }
  start(owner: string, kind: 'hide' | 'tag', now: number, people: FolkPerson[], blocks: Block[]): string {
    const p = people.find(p => p.id === owner), mole = this.folk[2]!;
    if (!p || distance(p.at, mole.at) > 3) return W.away;
    if (this.game && this.game.owner !== owner && !['won', 'lost'].includes(this.game.phase)) return W.busy;
    this.game = { owner, kind, phase: kind === 'hide' ? 'count' : 'seek', until: now + (kind === 'hide' ? 10 : 0), end: now + (kind === 'hide' ? 70 : 30) };
    const candidates = Object.values(FOLK_PLACES).filter(q => distance(q, mole.at) > 5 && distance(q, mole.at) < 25);
    const hidden = candidates.filter(q => !this.nav.sees(eye(p.at), eye(q), blocks));
    const goal = (hidden.length ? hidden : candidates).sort((a, b) => distance(b, p.at) - distance(a, p.at))[0] ?? FOLK_PLACES.fire!;
    this.route(mole, goal, blocks); mole.job = kind === 'hide' ? 'hide' : 'tag'; mole.next = now + 75; mole.target = owner;
    return kind === 'hide' ? W.counting : W.tagStart;
  }
  stop(owner: string): void { if (this.game?.owner === owner) { this.game = null; this.folk[2]!.next = 0; } }
  lead(owner: string, blocks: Block[], to: keyof typeof FOLK_PLACES = 'fire'): void { const snail = this.folk[5]!; snail.target = owner; snail.next = this.time + 100; snail.job = 'travel'; this.route(snail, FOLK_PLACES[to]!, blocks); }
  fright(x: number, z: number, wet = false): void {
    for (const f of this.folk) if (Math.hypot(f.at[0] - x, f.at[2] - z) < 14) { f.afraid = 3 + this.random() * 2; f.next = 0; f.wet = wet && Math.hypot(f.at[0] - x, f.at[2] - z) < 5; f.line = f.wet ? W.wet : W.jobs.flee; }
  }
  private route(f: Folk, goal: P3, blocks: Block[]): void {
    f.planner = this.nav.search(f.at, goal, blocks); f.path=[]; f.goal=goal;f.stuck=0;f.doing=false;
  }
  private planned(f: Folk, path: P3[]): void {
    f.planner=null;f.path=path;
    // Only remove straight, level intermediate points; the bake checked every original edge.
    for(let i=f.path.length-2;i>0;i--){const a=f.path[i-1]!,b=f.path[i]!,c=f.path[i+1]!;
      if(Math.abs((b[0]-a[0])*(c[2]-b[2])-(b[2]-a[2])*(c[0]-b[0]))<0.001&&Math.abs(a[1]-c[1])<0.03)f.path.splice(i,1);
    }
    if(!path.length){f.attempts++;f.job='wait';f.line=W.jobs.wait;f.next=this.time+2;}
  }

  private choose(f: Folk, people: FolkPerson[], blocks: Block[], dusk: boolean): void {
    const close = people.filter(p => Math.abs(p.at[1] - f.at[1]) < 2).sort((a, b) => distance(a.at, f.at) - distance(b.at, f.at))[0];
    const jobs: { job: FolkJob; score: number; goal: P3 }[] = [
      { job: 'nap', score: f.tired, goal: [-12.2 + Math.cos(f.id) * 2.7, 0, 4.2 + Math.sin(f.id) * 2.7] },
      { job: f.id === 5 ? 'travel' : 'sweep', score: 0.22, goal: f.id === 5 ? FOLK_PLACES.fire! : FOLK_PLACES.landing! },
    ];
    if (f.id === 0) jobs.push({ job: 'light', score: dusk && this.lamps.size < 3 ? 0.95 : 0.36, goal: [FOLK_PLACES.lamp!, [-8, 0, -0.5] as P3, [6.8, 0, -3.4] as P3][f.done % 3]! });
    if (f.id === 1) jobs.push({ job: 'carry', score: f.held ? 1.2 : 0.65, goal: f.held ? FOLK_PLACES.pile! : FOLK_PLACES.timber! });
    if (f.id === 3 || f.id === 4) jobs.push({ job: 'fish', score: (Math.floor(this.time/24)+f.id)%3===0 ? 0.85 : 0.6, goal: FOLK_PLACES.bank! }, { job: 'follow', score: 0.7, goal: [this.folk[f.id === 3 ? 0 : 3]!.at[0] + 1.4, this.folk[f.id === 3 ? 0 : 3]!.at[1], this.folk[f.id === 3 ? 0 : 3]!.at[2] + (f.id === 3 ? 0.9 : -0.9)] });
    if (close && distance(close.at, f.at) < 5 && close.mode === 'carry') jobs.push({ job: 'follow', score: 1.1, goal: close.at });
    if (close && ['flop', 'air', 'flail'].includes(close.mode) && distance(close.at, f.at) < 12) jobs.push({ job: 'watch', score: 0.9, goal: f.at });
    if (f.afraid > 0) {
      const choices = Object.values(FOLK_PLACES).filter(p => distance(p, f.at) < 20).sort((a, b) => Math.hypot(b[0], b[2]) - Math.hypot(a[0], a[2]));
      jobs.push({ job: 'flee', score: 3, goal: choices[0] ?? FOLK_PLACES.fire! });
    }
    jobs.sort((a, b) => b.score - a.score); const pick = jobs[f.attempts > 1 && !f.held ? Math.min(jobs.length - 1, 1) : 0]!;
    f.job = pick.job; f.line = W.jobs[pick.job]; f.next = this.time + (pick.job === 'follow' ? 2 : 8 + this.random() * 5); f.work = 0;
    this.route(f, pick.goal, blocks);
  }
  /** Fixed 100 ms steps, only while a real person is here. A caller never catches up an empty night. */
  step(people: FolkPerson[], blocks: Block[], dusk: boolean, bell = false): void {
    if (!people.length) return;
    if (bell !== this.bell) {
      this.bell = bell;
      for (const f of this.folk) {
        if (f.id === 2 && this.game && ['count', 'seek'].includes(this.game.phase)) continue;
        f.afraid = 0; f.next = 0; f.path = []; f.planner = null;
      }
    }
    this.time += 0.1;
    // Stagger expensive decisions: at most one plan per room step.
    const thinker = this.round++ % this.folk.length;
    for (const f of this.folk) {
      f.afraid = Math.max(0, f.afraid - 0.1); f.tired = Math.min(1.5, f.tired + 0.00012);
      const near = people.find(p => distance(p.at, f.at) < 3);
      f.look = near ? Math.atan2(near.at[0] - f.at[0], near.at[2] - f.at[2]) - f.yaw : 0;
      const playing = f.id === 2 && this.game && ['count', 'seek'].includes(this.game.phase);
      if (f.id === thinker && this.time >= f.next && !playing && !f.planner && (!f.path.length || f.afraid > 0 || f.job === 'follow')) {
        if (bell) {
          const angle = Math.PI * (0.19 + f.id * 0.27);
          f.job = 'watch'; f.line = W.jobs.watch; f.next = this.time + 20;
          this.route(f, [Math.sin(angle) * 7, 0, Math.cos(angle) * 10], blocks);
        } else this.choose(f, people, blocks, dusk);
      }
      if(f.planner){const step=f.planner.next();if(step.done)this.planned(f,step.value);continue;}
      if (f.path.length) {
        const p = f.path[0]!, gap = distance(p, f.at), speed = f.job === 'flee' || f.job === 'tag' ? 3.1 : f.id === 5 ? (f.target ? 0.85 : 0.32) : f.id >= 3 ? 1.65 : 1.15;
        const d = Math.min(gap, speed * 0.1), candidate = f.at.map((v, i) => v + (p[i]! - v) * d / (gap || 1)) as P3;
        const crowd = [...people.map(p => p.at), ...this.folk.filter(q => q !== f).map(q => q.at)];
        const occupied = crowd.some(q => Math.abs(q[1] - candidate[1]) < 0.9 && Math.hypot(q[0] - candidate[0], q[2] - candidate[2]) < 0.68 && distance(q, candidate) < distance(q, f.at));
        if (!occupied && !blocked(candidate, blocks)) {
          f.yaw = Math.atan2(p[0] - f.at[0], p[2] - f.at[2]); f.at = candidate; f.stuck = 0;
          if (gap < speed * 0.1 + 0.02) f.path.shift();
        } else {
          f.stuck += 0.1;
          if (f.stuck >= 1.5 && f.id === thinker && !playing) {
            const detour = [...blocks, ...crowd.map(p => ({x:p[0],y:p[1],z:p[2],r:0.45}))];
            f.attempts++; this.route(f,f.goal,detour); f.line = W.jobs.wait;
            if(f.attempts>3) { f.next=0; f.path=[]; f.job='wait'; }
          }
        }
      } else {
        f.doing = true; f.work += 0.1; f.attempts = 0;
        if (f.work > 2) {
          if (f.job === 'light') { this.lamps.add(f.done % 3); f.lit = true; f.done++; f.next = Math.min(f.next,this.time+1); }
          if (f.job === 'carry') { if (f.held) this.movedLogs++; f.held = !f.held; f.next = 0; }
          if (f.job === 'nap') f.tired = Math.max(0, f.tired - 0.3);
          if (f.job === 'sweep') f.done++;
          f.work = 0;
        }
        if (near && f.afraid <= 0 && f.job !== 'hide') f.line = W.near[f.id]!;
      }
    }
    const game = this.game, mole = this.folk[2]!;
    if (game && ['count', 'seek'].includes(game.phase)) {
      const person = people.find(p => p.id === game.owner);
      if (!person) { this.leave(game.owner); return; }
      if (this.time >= game.until && game.phase === 'count') game.phase = 'seek';
      if (game.phase === 'seek' && distance(person.at, mole.at) < (game.kind === 'tag' ? 1 : 2.5) && this.nav.sees(eye(person.at), eye(mole.at), blocks)) game.phase = 'won';
      else if (this.time >= game.end) game.phase = 'lost';
      if (game.phase === 'won' || game.phase === 'lost') { mole.path = []; mole.next = this.time + 4; }
    }
  }
}
