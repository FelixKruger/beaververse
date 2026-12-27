// A plot uses half-metre coordinates, relative to its lot. The front is +z.
import { gate } from './gates.ts';
import type { Thing } from './thing.ts';

export const HOME = { half: 16, height: 20, pieces: 240, job: 60, stepMs: 500, ornaments: 3 } as const;
export type Cell = [x: number, y: number, z: number];
type Socket = 'ground' | 'top' | 'edge' | 'corner' | 'flat' | 'face' | 'hang' | 'channel';
export const PIECES = {
  footing: ['Footing', 'Stand', 'ground', 'f'],
  deck: ['Deck', 'Stand', 'top', '='],
  'log-wall': ['Log wall', 'Walls', 'edge', 'l'],
  'round-corner': ['Round corner', 'Walls', 'corner', 'c'],
  'round-door': ['Round door', 'Walls', 'edge', 'd'],
  'amber-window': ['Amber window', 'Walls', 'edge', 'w'],
  'stick-dome': ['Stick dome', 'Tops', 'top', '^'],
  chimney: ['Crooked chimney', 'Tops', 'top', 'i'],
  hearth: ['Hearth', 'Home', 'ground', 'h'],
  stump: ['Stump', 'Home', 'flat', 's'],
  lantern: ['Lantern', 'Home', 'hang', '*'],
  rope: ['Rope', 'Home', 'hang', '~'],
  shingle: ['Shingle roof', 'Tops', 'top', '^'],
  turf: ['Turf roof', 'Tops', 'top', '^'],
  steps: ['Steps', 'Stand', 'top', '/'],
  post: ['Post', 'Stand', 'corner', 'p'],
  'low-rail': ['Low rail', 'Walls', 'edge', '-'],
  'woven-wall': ['Woven wall', 'Walls', 'edge', 'v'],
  'stone-wall': ['Stone wall', 'Walls', 'edge', 'b'],
  lookout: ['Lookout', 'Tops', 'top', 'o'],
  bed: ['Nest bed', 'Home', 'flat', 'n'],
  planter: ['Planter', 'Home', 'flat', '+'],
  sign: ['Name sign', 'Home', 'face', '?'],
  awning: ['Leaf awning', 'Tops', 'face', 'a'],
  'branch-store': ['Branch store', 'Home', 'flat', 'x'],
  'plunge-hole': ['Plunge hole', 'Water', 'ground', 'u'],
  'dam-log': ['Dam log', 'Water', 'channel', 'm'],
  gate: ['Water gate', 'Water', 'channel', 'g'],
  flume: ['Flume', 'Water', 'channel', 'v'],
  wheel: ['Wheel', 'Water', 'channel', 'O'],
  spout: ['Spout', 'Water', 'channel', ':'],
  'boat-roof': ['Boat roof', 'Tops', 'top', 'U'],
  'bark-wall': ['Hollow trunk', 'Walls', 'edge', 'B'],
  bank: ['Grassy bank', 'Stand', 'ground', 'b'],
  bridge: ['Rope bridge', 'Stand', 'top', 'H'],
  pool: ['Mill pond', 'Water', 'ground', 'P'],
  ornament: ['Ornament', 'Home', 'flat', '$'],
} as const satisfies Record<string, readonly [string, string, Socket, string]>;
export type Piece = keyof typeof PIECES;
export const PAINTS = ['#a97044', '#815031', '#c49a62', '#7c4435', '#8e8970', '#554338', '#597050', '#af785c', '#4d6b70', '#b9a35d', '#8b5972', '#e2caa2'] as const;
export const WALLS: readonly Piece[] = ['log-wall', 'round-door', 'amber-window', 'woven-wall', 'stone-wall', 'bark-wall'];
export const ROOFS: readonly Piece[] = ['stick-dome', 'shingle', 'turf', 'boat-roof'];
export interface Placement { id: string; piece: Piece; at: Cell; turn: number; paint?: number; thing?: Thing }
export interface HomePiece extends Placement { by: string; agent?: string; job?: string }
export type HomeStep =
  | { do: 'place'; part: Placement }
  | { do: 'move'; id: string; at: Cell; turn: number }
  | { do: 'paint'; id: string; paint: number }
  | { do: 'remove'; id: string };
export interface HomeWork { id: string; name: string; agent?: string; steps: HomeStep[]; start: number; every: number }
export interface HomePlot {
  owner: string; name: string; row: number; lot: string; rev: number; parts: HomePiece[];
  work?: HomeWork; gap?: Cell; present?: HomePiece; from?: string; hedge?: true;
}
export const sameCell = (a: Cell, b: Cell) => a[0] === b[0] && a[1] === b[1] && a[2] === b[2];
export const integer = (v: unknown, lo: number, hi: number): v is number => typeof v === 'number' && Number.isInteger(v) && v >= lo && v <= hi;
export const pieceName = (v: unknown): v is Piece => typeof v === 'string' && Object.hasOwn(PIECES, v);
const idOk = (v: unknown): v is string => typeof v === 'string' && /^[a-zA-Z0-9-]{1,42}$/.test(v);
export function readCell(v: unknown): Cell | null {
  return Array.isArray(v) && v.length === 3 && integer(v[0], -HOME.half, HOME.half) &&
    integer(v[1], 0, HOME.height - 1) && integer(v[2], -HOME.half, HOME.half) ? [v[0], v[1], v[2]] : null;
}
export const homeFields = (v: unknown): Record<string, unknown> => v && typeof v === 'object' && !Array.isArray(v) ? v as Record<string, unknown> : {};
export function readHomeStep(raw: unknown): HomeStep | null {
  const s = homeFields(raw);
  if (s.do === 'place') {
    const p = homeFields(s.part), at = readCell(p.at);
    if (!idOk(p.id) || !pieceName(p.piece) || !at || !integer(p.turn, 0, 23) || (p.paint !== undefined && !integer(p.paint, 0, PAINTS.length - 1))) return null;
    const checked = p.piece === 'ornament' ? gate(p.thing, null, []) : null;
    if (p.piece === 'ornament' && (!checked?.thing || checked.why.length)) return null;
    return { do: 'place', part: { id: p.id, piece: p.piece, at, turn: p.turn, paint: p.paint, ...(checked?.thing ? { thing: checked.thing } : {}) } };
  }
  if (!idOk(s.id)) return null;
  if (s.do === 'move') { const at = readCell(s.at); return at && integer(s.turn, 0, 23) ? { do: 'move', id: s.id, at, turn: s.turn } : null; }
  if (s.do === 'paint' && integer(s.paint, 0, PAINTS.length - 1)) return { do: 'paint', id: s.id, paint: s.paint };
  return s.do === 'remove' ? { do: 'remove', id: s.id } : null;
}
export const space = (p: Piece) => WALLS.includes(p) ? 'wall' : ROOFS.includes(p) ? 'roof' : p;
const heights: Record<string, number> = { wall: 4, 'round-corner': 4, post: 4, roof: 3, chimney: 2, lookout: 3, steps: 4 };
export const tall = (p: Piece) => heights[space(p)] ?? 1;
function inside(p: Placement): boolean {
  const socket = PIECES[p.piece][2], reach = socket === 'edge' || socket === 'ground' || socket === 'top' ? 2 : 1;
  const [x, y, z] = p.at, xReach = socket === 'edge' && p.turn % 12 === 6 ? 1 : reach, zReach = socket === 'edge' && p.turn % 12 === 0 ? 1 : reach;
  return Math.abs(x) + xReach <= HOME.half && Math.abs(z) + zReach <= HOME.half && y + tall(p.piece) <= HOME.height;
}
export function supported(p: Placement, parts: readonly HomePiece[]): boolean {
  const [x, y, z] = p.at;
  if (y === 0 || p.piece === 'deck' || p.piece === 'post' || p.piece === 'steps' || p.piece === 'bridge') return true;
  return parts.some(q => {
    if (q.id === p.id) return false;
    // A deck is a floor at its own level. Its legs reach the ground independently.
    if (q.piece === 'deck' && q.at[1] === y) return Math.abs(q.at[0] - x) <= 2 && Math.abs(q.at[2] - z) <= 2;
    if (q.at[1] >= y) return false;
    const dx = Math.abs(q.at[0] - x), dz = Math.abs(q.at[2] - z), top = q.at[1] + tall(q.piece);
    if (p.piece === 'chimney' && ROOFS.includes(q.piece)) return dx <= 2 && dz <= 2 && y - q.at[1] <= 4;
    const reach = ROOFS.includes(p.piece) && WALLS.includes(q.piece) ? 6 : 2;
    return dx <= reach && dz <= reach && top === y;
  });
}
export function applyHomeSteps(before: readonly HomePiece[], steps: readonly HomeStep[], by: string, agent?: string, job?: string) {
  let parts = [...before];
  const refused: { step: number; why: string }[] = [];
  for (const [i, step] of steps.entries()) {
    const id = step.do === 'place' ? step.part.id : step.id, old = parts.find(p => p.id === id);
    let why = '';
    const opening = step.do === 'place' && (step.part.piece === 'round-door' || step.part.piece === 'amber-window') ? step.part : null;
    const wall = opening && parts.find(q => ['log-wall', 'woven-wall', 'stone-wall', 'bark-wall'].includes(q.piece) && sameCell(q.at, opening.at));
    const replace = wall && (!agent || wall.by === by && wall.agent === agent) ? wall.id : null;
    const next = step.do === 'place' ? { ...step.part, by, ...(agent ? { agent } : {}), ...(job ? { job } : {}) } :
      !old || step.do === 'remove' ? null : step.do === 'paint' ? { ...old, paint: step.paint } : { ...old, at: step.at, turn: step.turn };
    if (step.do === 'place' && old) why = 'That piece already has a place.';
    else if (step.do !== 'place' && !old) why = 'That piece is gone.';
    else if (agent && old && (old.by !== by || old.agent !== agent)) why = 'That piece belongs to a paw. Leave a note and ask.';
    else if (step.do === 'place' && parts.length >= HOME.pieces) why = 'The woodpile is empty.';
    else if (step.do === 'place' && step.part.piece === 'ornament' && parts.filter(p => p.piece === 'ornament').length >= HOME.ornaments) why = 'This plot has room for three ornaments.';
    else if (next && !inside(next)) why = 'That piece would stick out of the plot.';
    else if (next && parts.some(q => q.id !== id && q.id !== replace && sameCell(q.at, next.at) && space(q.piece) === space(next.piece))) why = 'Something stands in that socket.';
    else if (next && !supported(next, parts)) why = 'This needs something to hang on to below.';
    else {
      const changed = parts.filter(q => q.id !== id && q.id !== replace);
      if (next) changed.push(next);
      if (old && step.do !== 'paint' && changed.some(q => q.id !== id && supported(q, parts) && !supported(q, changed))) why = 'A piece above still leans on that.';
      else parts = changed;
    }
    if (why) refused.push({ step: i + 1, why });
  }
  return { parts, refused };
}
export function workCount(work: HomeWork, now: number): number {
  return Math.max(0, Math.min(work.steps.length, Math.floor((now - work.start) / work.every)));
}
export function showPlot(plot: HomePlot, now: number): HomePiece[] {
  const w = plot.work;
  return w ? applyHomeSteps(plot.parts, w.steps.slice(0, workCount(w, now)), plot.owner, w.agent, w.id).parts : plot.parts;
}
export function letters(parts: readonly HomePiece[]): { y: number; plan: string }[] {
  const layers = new Map<number, string[][]>();
  for (const p of parts) {
    const [x, y, z] = p.at;
    let grid = layers.get(y);
    if (!grid) layers.set(y, grid = Array.from({ length: 9 }, () => Array<string>(9).fill('.')));
    grid[Math.round(z / 4) + 4]![Math.round(x / 4) + 4] = PIECES[p.piece][3];
  }
  return [...layers].sort(([a], [b]) => a - b).map(([y, cells]) => ({ y, plan: cells.map(row => row.join('')).join('\n') }));
}
