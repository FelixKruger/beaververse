import type { Part, Shape, Stuff, Thing } from '../../shared/thing.ts';
import { SCALE } from '../../shared/log.ts';
import { GIFT } from '../game/lines.ts';
import { deedWords } from './taste.ts';
import type { Leaning } from './taste.ts';

// Only actions with an unambiguous cause. A bell can have been struck by somebody else.
export const motives = {
  willow: 'water', sit: 'water', 'ring-log': 'sound', slap: 'water', rally: 'company',
  swim: 'water', chew: 'carving', how: 'how', 'look-close': 'how', compose: 'carving',
  dock: 'far', 'leave-town': 'far', nook: 'water', steward: 'how',
} as const;
type Deed = keyof typeof motives;
type Pattern = keyof typeof GIFT.names;
export type Choice = 'town' | 'island' | 'carry';
export interface Visit {
  counts: Partial<Record<Deed, number>>;
  logs: { id: string; midi: number; count: number }[];
}
export interface Cut {
  motif: Deed; other: Deed; count: number; stitches: number; pitch?: number; same: number;
  seed: number; scarf: string; last?: Choice; egg: boolean;
}
export interface Morning {
  owner: string; left: number; day: number; opened: number; visit: Visit; last?: Choice;
  parcel?: Cut; pocket: Cut[]; shores: string[]; nest?: { where: string; cut: Cut };
}
export const blank = (owner: string): Morning => ({
  owner, left: 0, day: 0, opened: 0, visit: { counts: {}, logs: [] }, pocket: [], shores: [],
});
const valid = (n: number | undefined): n is number => Number.isSafeInteger(n) && n! > 0;
export function notice(v: Visit, key: string, which: string): void {
  if (!Object.hasOwn(motives, key)) return;
  const deed = key as Deed;
  if (deed === 'ring-log') {
    const [id, note] = which.split(':');
    if (!id || !SCALE.some(n => n === Number(note))) return;
    const log = v.logs.find(l => l.id === id);
    if (log) log.count++;
    else if (v.logs.length < 60) v.logs.push({ id, midi: Number(note), count: 1 });
    else return;
  }
  v.counts[deed] = (v.counts[deed] ?? 0) + 1;
}

/** Stopping discards the unfinished visit. Clearing also releases carried gifts and the resident. */
export function forget(m: Morning, all: boolean): Morning {
  return all ? blank(m.owner) : { ...m, left: 0, parcel: undefined, visit: { counts: {}, logs: [] } };
}

export function dayAt(now: number): number {
  const d = new Date(now);
  return d.getFullYear() * 10000 + (d.getMonth() + 1) * 100 + d.getDate();
}
export function arrive(m: Morning, now: number, scarf: string, seed: number, welcome: (id: Leaning) => boolean): void {
  // An unopened parcel must never turn a quick reload into an eligible visit.
  delete m.parcel;
  const past = m.visit;
  const keys = (Object.keys(motives) as Deed[]).filter(k => valid(past.counts[k]) && welcome(motives[k]))
    .sort((a, b) => past.counts[b]! - past.counts[a]!);
  const [motif, other] = keys;
  if (m.left > 0 && now - m.left >= 5 * 3600000 && m.day < dayAt(now) && motif && other) {
    const log = keys.includes('ring-log') ? past.logs.filter(l=>valid(l?.count) && l.count <= past.counts['ring-log']! && SCALE.some(n=>n===l.midi)).sort((a, b) => b.count - a.count)[0] : undefined;
    m.parcel = { motif, other, count: past.counts[motif]!, stitches: Math.min(6, past.counts[other]!),
      pitch: log?.midi, same: motif === 'ring-log' ? log?.count ?? 0 : 0, seed, scarf, last: m.last, egg: m.opened === 6 };
  }
  m.visit = { counts: {}, logs: [] };
  m.left = now;
}
export function unwrap(m: Morning, now: number): Cut | undefined {
  if (!m.parcel || m.day >= dayAt(now)) return;
  const cut = m.parcel;
  delete m.parcel;
  m.opened++;
  m.day = dayAt(now);
  m.last = 'carry';
  m.pocket.push(cut);
  return cut;
}
export function land(m: Morning, where: string): boolean {
  if (m.shores.includes(where)) return false;
  m.shores.push(where);
  const egg = m.pocket.find(c => c.egg);
  if (!egg) return false;
  m.nest = { where, cut: egg };
  m.pocket.splice(m.pocket.indexOf(egg), 1);
  return true;
}
export const reason = (cut: Cut) => GIFT.because(deedWords(cut.motif, cut.count, cut.same));

// The first action cuts the silhouette. The second supplies the inlay and its number of studs.
// The last destination changes the joinery: skids to carry, pontoons for an island, stone in town.
export function carveGift(cut: Cut, hatched = false): Thing {
  const pattern: Pattern = hatched ? 'hatch' : cut.egg ? 'egg' : cut.motif;
  const parts: Part[] = [];
  // Two cuts from the same tree can differ in grain, nail spacing and the angle of the hand tool.
  const stain = (base: number, shift: number) => (base + shift % 31 - 15).toString(16);
  const wood = '#'+stain(190,cut.seed)+stain(112,cut.seed>>>5)+stain(56,cut.seed>>>10), dark = '#673c2c', gold = '#f5b447', milk = '#ffdf9e', ink = '#241824';
  const paint = ['#519787', '#d25a3a', '#ebac34', '#498cb4', '#e08851', '#5aaf9b'][['water','carving','sound','far','how','company'].indexOf(motives[cut.other])]!;
  const trim = /^#[a-f0-9]{6}$/i.test(cut.scarf) ? cut.scarf : dark;
  const tilt = (cut.seed % 15) - 7;
  function put(s: Shape, x: number, y: number, z: number, w: number, h: number, d: number, c: string, m: Stuff = 'wood', turn = 0, limb = 0) {
    parts.push({ s, p: [x,y,z], z: [w,h,d], c, m, ...(turn ? { r: [0,0,turn] as Part['p'] } : {}), limb });
  }
  const eyes = (y: number, z: number, gap: number) => {
    for (const x of [-gap,gap]) put('ball', x,y,z, .067,.082,.065, ink,'brass',0,1);
  };
  if (hatched) {
    // It leaves the packing behind. The seed determines its ears, gait and coat markings.
    const spread = 28 + cut.seed % 31;
    for (const x of [-.19,.19]) {
      put('egg',x,.12,.08,.29,.24,.46,gold,'glow');
      put('leaf',x,.79,0,.32,.81,.095,paint,'leaf',-Math.sign(x)*spread+tilt,1);
      put('ball',x*1.69,.37,.04,.17,.23,.23,wood,'fur',x*120,1);
    }
    put('egg',0,.46,0,.75,.69,.59,trim,'fur',0,1);
    put('egg',0,.39,.188,.51,.43,.25,milk,'fur',0,1);
    eyes(.56,.267,.128);
    put('star',0,.439,.321,.139,.14,.051,dark,'brass',tilt,1);
    return { v:1,kind:'thing',name:GIFT.names.hatch,parts,habits:[
      {on:'near',do:'hop',n:.3+(cut.seed%30)*.01},
      {on:'touch',do:'note',n:cut.pitch ?? 64},
    ] };
  }
  const feet = cut.last === 'town' ? 'stone' : 'bark';
  for (const x of [-.32,.32]) put(cut.last === 'carry' ? 'block' : 'rod', x,.09,0, .18,.18,cut.last === 'island' ? .86 : .65, feet === 'stone' ? '#73777d' : dark,feet);
  put('block', 0,.216,0, 1.14,.154,.61, wood);
  put('block', 0,.22,.302, .84,.108,.065, paint,'cloth');
  for (let i=0;i<cut.stitches;i++) put('rod', (i-(cut.stitches-1)/2)*(.112+(cut.seed%24)/1000),.22,.343, .054,.054,.04, milk,'brass');
  switch (pattern) {
    case 'sit':
      for (const x of [-.39,.39]) {
        put('block', x,.54,-.22, .095,.56,.1,dark);
        put('block', x*.85,.68,-.18, .49,.28,.1,paint,'wood',x*9);
        put('block', x*.84,.34,0, .51,.1,.52,trim,'cloth');
      }
      put('cup',.48,.46,.1,.16,.16,.16,milk,'clay');
      put('ring',.56,.47,.1,.12,.12,.03,milk,'clay');
      break;
    case 'ring-log':
      for(let i=-2;i<=2;i++) {
        const h = .46+.16*(2-Math.abs(i)) + ((cut.seed >> (i+2)) & 3)*.042;
        put('rod', i*.205,.29+h/2,0, .182,h,.182,i===0 ? trim : wood,'bark',0,1);
        put('rod', i*.205,.29+h,0, .187,.055,.187,milk,'wood',0,1);
        put('rod', i*.205,.319+h,0, .115,.02,.115,dark,'wood',0,1);
        put('ring', i*.205,.22+h,0,.19,.035,.19,gold,'brass',0,1);
      }
      put('block',0,.42,.14,1.08,.16,.12,paint);
      put('star',0,.42,.21,.22,.22,.04,gold,'brass',tilt);
      break;
    case 'willow':
    case 'compose': {
      const willow = pattern === 'willow';
      put('cup',0,.43,0,.55,.32,.55,willow ? trim : ink,'clay');
      put('rod',0,.57,0,.5,.05,.5,willow ? '#638944' : trim,'moss');
      put('rod',0,.86,0,.085,.68,.085,wood,'wood',tilt,1);
      for(let i=-2;i<=2;i++) put('leaf',i*.119,1.08-Math.abs(i)*.062,Math.abs(i)*.061,.24,.61,.087, i%2 ? '#72a14b' : paint,'leaf',i*(willow ? 32 : 19),1);
      put('drop',.22,.54,.2,.093,.17,.093,gold,'glow');
      break;
    }
    case 'slap':
      put('rod',0,.56,0,.72,.55,.72,trim);
      for (const y of [.34,.82]) put('rod',0,y,0,.8,.08,.8,milk);
      for(const x of [-.19,.19]) {
        put('rod',x,.97,0,.045,.51,.045,wood,'wood',x*265,1);
        put('ball',x*2,1.13,0,.15,.15,.15,gold,'cloth',0,1);
        put('drop',x,.57,.31,.16,.29,.08,paint);
      }
      break;
    case 'swim':
      put('ball',0,.54,0,.75,.53,.6,gold,'wood',0,1);
      put('ball',0,.89,.07,.55,.54,.52,gold,'wood',0,1);
      put('ball',0,.83,.34,.32,.125,.24,'#db602c','wood',0,1);
      eyes(.96,.295,.11);
      put('ring',0,.47,0,1.03,.19,.92,trim,'cloth');
      break;
    case 'how':
    case 'look-close':
    case 'rally':
      put('rod',0,.62,-.1,.12,.7,.12,dark);
      put('rod',0,.91,.02,.14,.14,.37,gold,'brass');
      put('ring',0,.91,.14,.72,.72,.105,paint,'brass',0,1);
      if (pattern === 'how') {
        for(let i=0;i<5;i++) put('block',0,.91,.14,.084,.84,.09,i===0 ? trim : wood,'wood',i*36,1);
        put('star',0,.91,.217,.23,.23,.067,gold,'brass',tilt,1);
      } else if (pattern === 'look-close') {
        put('ball',0,.91,.14,.57,.56,.25,milk,'clay',0,1);
        put('ball',.07,.92,.26,.26,.29,.09,ink,'brass',0,1);
        put('ball',.12,.98,.3,.065,.065,.05,milk,'glow',0,1);
      } else {
        for(let i=0;i<3;i++) put('block',0,.91,.14,.13,.72,.085,wood,'wood',60*i,1);
        put('ball',.24,1.1,.22,.21,.21,.21,trim,'cloth',0,1);
      }
      break;
    case 'chew':
      put('rod',0,.65,0,.39,.74,.39,paint);
      put('cone',0,1.15,0,.39,.34,.39,milk);
      put('cone',0,1.285,0,.12,.13,.12,ink);
      eyes(.84,.174,.075);
      for(const x of [-.044,.044]) put('block',x,.68,.193,.08,.134,.05,milk);
      break;
    case 'dock':
      put('cup',0,.45,0,1,.38,.59,trim);
      put('rod',0,.9,0,.062,.81,.062,dark,'wood',tilt,1);
      put('cloth',.15,.98,0,.37,.48,.05,milk,'cloth',-6,1);
      put('star',.156,.98,.044,.22,.22,.04,paint,'cloth',tilt,1);
      break;
    case 'leave-town':
      put('rod',0,.65,0,.41,.74,.41,milk);
      for(const y of [.46,.76]) put('rod',0,y,0,.42,.13,.42,trim);
      put('rod',0,1.01,0,.59,.09,.59,dark);
      put('ball',0,1.14,0,.3,.31,.3,gold,'glow');
      put('cone',0,1.37,0,.59,.26,.59,paint);
      break;
    case 'nook':
      for(const x of [-.29,.29]) put('egg',x,.63,0,.45,.78,.55,'#73777d','stone');
      put('block',0,1,0,.88,.18,.5,'#669345','moss');
      put('cloth',0,.66,.21,.4,.77,.075,'#68c5cf','cloth',0,1);
      put('ball',0,.37,.24,.58,.17,.27,milk,'clay');
      break;
    case 'steward':
      for(const x of [-.38,.38]) put('ring',x,.72,0,.36,.44,.092,gold,'brass',-x*44);
      put('egg',0,.65,0,.81,.79,.68,paint,'clay');
      put('rod',0,.99,0,.43,.08,.43,trim);
      put('ball',0,1.08,0,.14,.15,.14,gold,'brass');
      eyes(.76,.29,.12);
      put('cup',0,.59,.326,.19,.16,.19,milk,'clay');
      break;
    case 'egg':
      put('ring',0,.34,0,.8,.145,.74,trim,'cloth');
      put('egg',0,.82,0,.84,1.1,.8,'#ce8546','clay',0,1);
      for(let i=-2;i<=2;i++) put('drop',i*.127,.78+.07*(i%2),.396-i*i*.02,.09,.16,.064,milk,'glow',i*19,1);
      break;

  }
  return { v: 1, kind: 'thing', name: GIFT.names[pattern], parts,
    habits: [{ on: 'touch', do: cut.pitch ? 'note' : 'hop', n: cut.pitch ?? .38 },
      { on: 'near', do: pattern === 'how' ? 'spin' : 'sway', n: .25, ...(parts.some(p => p.limb) ? { limb: 1 } : {}) }] };
}
