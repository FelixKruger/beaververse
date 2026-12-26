// A* on a walk-map baked from the player's real decks and solids. No rendering, random numbers or clocks.
import { folkSees } from './folk-sight.ts';
import { FOLK_DECKS, FOLK_SOLIDS } from './folk-map.ts';
import { groundHeight, inTown, DAM, CREEK_LEVEL } from './plan.ts';
import type { P3 } from './plan.ts';
import { inPond, POND } from './pond.ts';
import { Walk } from './walk.ts';
import type { Solid } from './walk.ts';

export interface NavGraph { points: P3[]; edges: number[][] }
export interface Block { x: number; z: number; y: number; r: number }
export const distance = (a: P3, b: P3) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
const RADIUS = 0.29;
export function hits(s: Solid, x: number, y: number, z: number, radius = RADIUS): boolean {
  if (y > s.y1 - 0.12 || y + 0.75 < s.y0) return false;
  if (s.hw === undefined || s.hd === undefined) return Math.hypot(x - s.x, z - s.z) < s.r + radius - 0.001;
  const c = Math.cos(s.yaw ?? 0), q = Math.sin(s.yaw ?? 0), dx = x - s.x, dz = z - s.z;
  return Math.abs(dx * c - dz * q) < s.hw + radius && Math.abs(dx * q + dz * c) < s.hd + radius;
}
export function blocked(at: P3, blocks: readonly Block[], r = RADIUS): boolean {
  return blocks.some(b => Math.abs(b.y - at[1]) < 1 && Math.hypot(b.x - at[0], b.z - at[2]) < b.r + r);
}

/** Offline only: 0.8 m ground grid plus samples down every walkable deck. Never runs in a room. */
export function folkDry(x:number,y:number,z:number):boolean {
  if(inPond(x,z,0.12) && y<POND.water+0.05)return false;
  if(Math.hypot(x-DAM.x,z-DAM.z)>DAM.outer-0.2 && Math.abs(Math.atan2(x-DAM.x,-(z-DAM.z)))<1.5 && y<DAM.lake+0.05)return false;
  return !(groundHeight(x,z)<CREEK_LEVEL-0.12 && y<CREEK_LEVEL+0.05);
}
export function bakeGraph(): NavGraph {
  const walk = new Walk(groundHeight); walk.add(FOLK_DECKS, FOLK_SOLIDS);
  const points: P3[] = [], cells = new Map<string, number[]>();
  const key = (x: number, z: number) => `${Math.floor(x)},${Math.floor(z)}`;
  const add = (x: number, y: number, z: number) => {
    y = walk.floor(x, z, y, 0.55).y;
    if (!inTown(x, z) || !folkDry(x,y,z) || y < -0.38 || FOLK_SOLIDS.some(s => hits(s, x, y, z))) return;
    const k = key(x, z), near = cells.get(k) ?? [];
    if (near.some(i => distance(points[i]!, [x, y, z]) < 0.25)) return;
    near.push(points.length); cells.set(k, near);
    points.push([x, y, z].map(n => Math.round(n * 1000) / 1000) as P3);
  };
  for (let x = -43; x <= 43; x += 0.8) for (let z = -39; z < 44; z += 0.8) add(x, groundHeight(x, z), z);
  for (const deck of FOLK_DECKS) {
    if (deck.kind === 'disc') {
      for (let x = deck.x - deck.r; x <= deck.x + deck.r; x += 0.5) for (let z = deck.z - deck.r; z <= deck.z + deck.r; z += 0.5) {
        const r = Math.hypot(x - deck.x, z - deck.z); if (r < deck.r - 0.15 && r > (deck.hole ?? 0) + 0.15) add(x, deck.y, z);
      }
    } else for (let i = 1; i < deck.points.length; i++) {
      const a = deck.points[i - 1]!, b = deck.points[i]!, len = distance(a, b), n = Math.max(1, Math.ceil(len / 0.5));
      for (let j = 0; j <= n; j++) { const t = j / n; add(a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t); }
    }
  }
  const clear = (a: P3, b: P3) => {
    const n = Math.ceil(distance(a, b) / 0.18); let y = a[1];
    for (let i = 1; i <= n; i++) {
      const t = i / n, x = a[0] + (b[0] - a[0]) * t, z = a[2] + (b[2] - a[2]) * t, h = walk.floor(x, z, y, 0.36).y;
      if (Math.abs(h - y) > 0.36 || !folkDry(x,h,z) || h < -0.38 || FOLK_SOLIDS.some(s => hits(s, x, h, z))) return false;
      y = h;
    }
    return Math.abs(y - b[1]) < 0.2;
  };
  const edges = points.map(() => [] as number[]);
  points.forEach((a, i) => {
    for (let x = Math.floor(a[0]) - 2; x <= Math.floor(a[0]) + 2; x++) for (let z = Math.floor(a[2]) - 2; z <= Math.floor(a[2]) + 2; z++) {
      for (const j of cells.get(`${x},${z}`) ?? []) if (j > i) {
        const b = points[j]!; if (distance(a, b) > 1.18 || Math.abs(a[1] - b[1]) > 0.6) continue;
        if (clear(a, b) && clear(b, a)) { edges[i]!.push(j); edges[j]!.push(i); }
      }
    }
  });
  return { points, edges };
}

export class Navigation {
  readonly graph: NavGraph;
  private cells = new Map<string, number[]>();
  constructor(graph: NavGraph) {
    this.graph = graph;
    graph.points.forEach((p, i) => { const k = `${Math.floor(p[0] / 3)},${Math.floor(p[2] / 3)}`; const c = this.cells.get(k) ?? []; c.push(i); this.cells.set(k, c); });
  }
  nearest(at: P3, blocks: readonly Block[] = []): number {
    let best = -1, d = Infinity;
    for (let ring = 0; ring < 5 && best < 0; ring++) for (let x = -ring; x <= ring; x++) for (let z = -ring; z <= ring; z++) {
      for (const i of this.cells.get(`${Math.floor(at[0] / 3) + x},${Math.floor(at[2] / 3) + z}`) ?? []) {
        const p = this.graph.points[i]!, gap = distance(p, at);
        if (gap < d && !blocked(p, blocks)) { d = gap; best = i; }
      }
    }
    return best;
  }
  path(from: P3, to: P3, blocks: readonly Block[] = []): P3[] {
    const search=this.search(from,to,blocks);let step=search.next();while(!step.done)step=search.next();return step.value;
  }
  *search(from: P3, to: P3, blocks: readonly Block[] = []): Generator<void,P3[]> {
    const start = this.nearest(from, blocks), end = this.nearest(to, blocks), { points, edges } = this.graph;
    if (start < 0 || end < 0) return [];
    const g = new Map<number, number>([[start, 0]]), parent = new Map<number, number>(), heap: [number, number][] = [];
    const push = (id: number, score: number) => { let i = heap.length; heap.push([id, score]); while (i) { const p = (i - 1) >> 1; if (heap[p]![1] <= score) break; heap[i] = heap[p]!; i = p; } heap[i] = [id, score]; };
    const pop = () => { const out = heap[0]!, last = heap.pop()!; if (heap.length) { let i = 0; while (i * 2 + 1 < heap.length) { let c = i * 2 + 1; if (c + 1 < heap.length && heap[c + 1]![1] < heap[c]![1]) c++; if (heap[c]![1] >= last[1]) break; heap[i] = heap[c]!; i = c; } heap[i] = last; } return out; };
    push(start, distance(points[start]!, points[end]!));
    let expanded=0;
    while (heap.length) {
      if(++expanded%48===0)yield;
      const [i, score] = pop(); if (score > g.get(i)! + distance(points[i]!, points[end]!) + 0.001) continue;
      if (i === end) { const out: P3[] = []; let p = end; while (p !== start) { out.push(points[p]!); p = parent.get(p)!; } out.push(points[start]!); return out.reverse(); }
      for (const j of edges[i]!) {
        const b = points[j]!, a = points[i]!;
        if (blocked(b, blocks) || blocked([(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2], blocks)) continue;
        const next = g.get(i)! + distance(a, b); if (next >= (g.get(j) ?? Infinity)) continue;
        g.set(j, next); parent.set(j, i); push(j, next + distance(b, points[end]!));
      }
    }
    return [];
  }
  sees(a: P3, b: P3, blocks: readonly Block[] = []): boolean { return folkSees(a,b,blocks); }

}
