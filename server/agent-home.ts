// Tools for a person's own plot. Both doors use this same list and the same chalk consent.
import type { AgentTool, Visit } from './agent-tools.ts';
import type { Grant } from './agents.ts';
import { fields, refuse } from './agent-kit.ts';
import { HOME, PAINTS, PIECES, applyHomeSteps, pieceName, readCell, readHomeStep, showPlot, tall } from '../shared/home.ts';
import type { Cell, HomeStep } from '../shared/home.ts';
import { gate } from '../shared/gates.ts';
import { newKey } from '../shared/room.ts';

const builders = new WeakMap<Grant, string>();
function builder(g: Grant): string {
  let id = builders.get(g);
  if (!id) { id = newKey(); builders.set(g, id); }
  return id;
}
const str = { type: 'string' }, int = { type: 'integer' }, cell = { type: 'array', minItems: 3, maxItems: 3, items: int };
const id = { ...str, description: 'A piece id from plot.' };
const steps = { type: 'array', minItems: 1, maxItems: HOME.job, items: { type: 'object' }, description: 'Paw steps. For example {"do":"place","part":{"piece":"stump","id":"seat","at":[0,0,2],"turn":0}} or {"do":"place","piece":"lantern","beside":"seat","id":"light"}. Coordinates use half metres and turns use 15 degrees.' };

const here = (v: Visit): string | null => v.stand().place ? 'These tools are for your person’s plot in the valley. They are on an island.' : null;
const awake = (v: Visit): string | null => { v.awake(); return here(v); };
function read(v: Visit) {
  const p = v.ledger.homes.fact(v.owner, v.now);
  return p ?? refuse(409, 'Your person needs a plot first. Ask them to find their home.');
}
function instructions(v: Visit, raw: unknown): unknown {
  if (!Array.isArray(raw) || raw.length > HOME.job) return raw;
  const p = v.ledger.homes.own(v.owner);
  let parts = p ? showPlot(p, v.now) : [];
  return raw.map((s, i) => {
    const f = fields(s);
    let parsed: HomeStep | null = readHomeStep(s);
    if (!parsed && f.do === 'place' && pieceName(f.piece)) {
      const relation = (r: unknown) => {
        const a = parts.find(q => q.id === r);
        return a ? { at: a.at, top: tall(a.piece), turn: a.turn } : readCell(r) ? { at: readCell(r)!, top: 0, turn: 0 } : null;
      };
      const piece = f.piece, from = relation(f.on ?? f.beside ?? f.against ?? f.above ?? (Array.isArray(f.between) ? f.between[0] : f.at));
      if (from) {
        const [x, y, z] = from.at, facing = relation(f.facing), second = Array.isArray(f.between) ? relation(f.between[1]) : null;
        const bearings: Cell[] = f.beside !== undefined ? [[x + 2, y, z], [x - 2, y, z], [x, y, z + 2], [x, y, z - 2]] :
          f.against !== undefined ? [[x, y, z - 1], [x, y, z + 1], [x - 1, y, z], [x + 1, y, z]] :
          second ? [[Math.round((x + second.at[0]) / 2), Math.round((y + second.at[1]) / 2), Math.round((z + second.at[2]) / 2)]] :
          [[x, y + (f.on !== undefined || f.above !== undefined ? from.top : 0), z]];
        for (const at of bearings) {
          const turn = facing ? (Math.round(Math.atan2(facing.at[0] - at[0], facing.at[2] - at[2]) * 12 / Math.PI) + 24) % 24 : f.turn ?? from.turn;
          const attempt = readHomeStep({ do: 'place', part: { id: f.id ?? ('piece-' + newKey(5).replaceAll('_', '-') + '-' + i), piece, at, turn, paint: f.paint, thing: f.thing } });
          if (attempt && !applyHomeSteps(parts, [attempt], v.owner, builder(v.g)).refused.length) { parsed = attempt; break; }
          parsed ??= attempt;
        }
      }
    }
    if (!parsed) return s;
    parts = applyHomeSteps(parts, [parsed], v.owner, builder(v.g)).parts;
    return parsed;
  });
}
function job(v: Visit, raw: unknown, label: unknown) {
  return v.ledger.homes.ask(v.owner, builder(v.g), instructions(v, raw), label, 'work-' + newKey(9), v.now);
}
function one(v: Visit, body: Record<string, unknown>, action: 'move' | 'paint' | 'remove') {
  return job(v, [{ ...body, do: action }], 'Change one piece');
}

export const HOME_TOOLS: readonly AgentTool[] = [
  { name: 'plot', title: 'Read your person’s plot', about: 'Read the pieces, floor plans in letters, the woodpile, the current job and what your person pointed at.', route: 'GET /a/home/plot', pace: [18, 1], reads: true, takes: {}, where: here, run: read },
  { name: 'pieces', title: 'Read the home shelf', about: 'Read the fixed catalogue. Each size and position is in half metres. There are 24 turns in a circle.', route: 'GET /a/home/pieces', pace: [6, .25], reads: true, takes: {}, where: here,
    run: () => ({ pieces: Object.entries(PIECES).map(([piece, [name, tray, socket]]) => ({ piece, name, tray, socket, example: { do: 'place', piece, at: [0, 0, 0] } })), stains: PAINTS, maximum: HOME.pieces }) },
  { name: 'plan', title: 'Check a lodge plan', about: 'Check up to 60 steps without changing the world. Use relations such as on, beside, against, above, between or facing, or give a cell.', route: 'POST /a/home/plan', pace: [12, .5], reads: true, takes: { steps }, needs: ['steps'], where: here,
    run(v, b) { const p = v.ledger.homes.plan(v.owner, builder(v.g), instructions(v, b.steps), v.now); return 'why' in p ? p : { steps: p.ready, fit: p.fits, refused: p.refused, rev: p.rev }; } },
  { name: 'build', title: 'Ask to build on this plot', about: 'Show a whole job as chalk on your person’s own plot. They say yes once for that job of up to 60 steps. They can stop it at any time and take it back in one tap.', route: 'POST /a/home/build', pace: [4, .1], takes: { name: str, steps }, needs: ['name', 'steps'], where: awake,
    run: (v, b) => job(v, b.steps, b.name) },
  { name: 'place', title: 'Suggest one piece by relation', about: 'Find a socket by relation to a piece id or a cell and ask before placing. Use plan and build for several pieces.', route: 'POST /a/home/place', pace: [4, .1], takes: { piece: str, id, at: cell, on: {}, beside: {}, against: {}, above: {}, between: { type: 'array' }, facing: {}, turn: int, paint: int }, needs: ['piece'], where: awake,
    run: (v, b) => job(v, [{ ...b, do: 'place' }], 'Place one piece') },
  { name: 'move', title: 'Suggest moving one of your pieces', about: 'Ask before moving a piece you placed. For a piece placed by a paw, use point to leave a note.', route: 'POST /a/home/move', pace: [4, .1], takes: { id, at: cell, turn: int }, needs: ['id', 'at', 'turn'], where: awake, run: (v, b) => one(v, b, 'move') },
  { name: 'paint', title: 'Suggest staining one of your pieces', about: 'Ask before staining a piece you placed. The stain numbers are in pieces.', route: 'POST /a/home/paint', pace: [4, .1], takes: { id, paint: int }, needs: ['id', 'paint'], where: awake, run: (v, b) => one(v, b, 'paint') },
  { name: 'remove', title: 'Suggest lifting one of your pieces', about: 'Ask before lifting a piece you placed. For a piece placed by a paw, use point to leave a note.', route: 'POST /a/home/remove', pace: [4, .1], takes: { id }, needs: ['id'], where: awake, run: (v, b) => one(v, b, 'remove') },
  { name: 'undo', title: 'Ask to take back your build', about: 'Ask to lift the pieces still standing from your last job. A person can undo the whole job themselves at any time.', route: 'POST /a/home/undo', pace: [4, .1], takes: { id }, where: awake,
    run(v, b) {
      const p = v.ledger.homes.own(v.owner);
      const all = p?.parts.filter(q => q.agent === builder(v.g)) ?? [];
      const newest = all.at(-1)?.job;
      const parts = (b.id ? all.filter(q => q.id === b.id) : all.filter(q => q.job === newest)).sort((a, b) => b.at[1] - a.at[1]);
      return parts.length ? job(v, parts.map(q => ({ do: 'remove', id: q.id })), 'Take back my pieces') : { why: 'You have no pieces there to take back.' };
    } },
  { name: 'point', title: 'Leave a note on a piece', about: 'Point to a piece and privately say what you notice. This changes nothing in the lodge.', route: 'POST /a/home/point', pace: [8, .4], takes: { id, text: str }, needs: ['id', 'text'], where: awake,
    run(v, b) {
      const p = read(v);
      const part = p.parts.find(x => x.id === b.id);
      if (!part) return refuse(404, 'That piece is gone.');
      const text = typeof b.text === 'string' ? b.text.trim().slice(0, 140) : '';
      if (!text) return refuse(400, 'Give a short note.');
      return { said: v.agents.speak(v.g, PIECES[part.piece][0] + ' · ' + text) };
    } },
  { name: 'carve', title: 'Suggest an ornament on a socket', about: 'Check and ask to place one carved Thing. Up to three ornaments fit on a plot. Give a Thing and a flat socket or cell.', route: 'POST /a/home/carve', pace: [3, .05], takes: { thing: { type: 'object' }, on: {}, at: cell }, needs: ['thing'], where: awake,
    run(v, b) { const checked = gate(b.thing, null, []); return checked.why.length ? { why: checked.why } : job(v, [{ ...b, do: 'place', piece: 'ornament' }], 'Set out an ornament'); } },
];
