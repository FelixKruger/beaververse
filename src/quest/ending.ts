// "Everyone. One bite each." At the great tree, with whoever is there: water inside the wood, six small folk who all thought it was only them, and then
// somebody fetches a prop. Quiet and short. Everybody near sees the same moment at the same time.
import { Group, Vector3 } from 'three';
import type { Mesh } from 'three';
import type { Shot } from '../play/eye.ts';
import type { Tag } from '../ui/contract.ts';
import { Kit } from '../engine/kit.ts';
import { cut, dark, rope, ring, wood } from '../wilds/patches/joinery.ts';
import { glow, mesh } from './props.ts';
import type { QuestPlay } from './play.ts';
import { ENDING } from './people.ts';
import { here } from '../../shared/quest.ts';
import { smoothstep } from '../../shared/noise.ts';
import { TREE, trunkRadius } from '../../shared/plan.ts';

const EAR = here('great-tree'), LINE = 4.1, LISTEN = 8.5, NAMES = ['Wick', 'Peg', 'Muddle', 'Pip', 'Pip too', 'Tansy'];
/** Who speaks each line, or nobody. Quotes are said out loud; the rest is written at the bottom. */
const WHO = ENDING.lines.map((l) => NAMES.findIndex((n) => l.startsWith(n === 'Pip' ? 'Pip looks' : n)));
/** Half a ring, round whoever has their ear to the wood. */
const RING = [0, 1, 2, 3, 4, 5].map((i) => { return new Vector3(EAR[0] + [-3.1, -2.1, -1.25, 1.2, 2.05, 3][i]!, 0, EAR[2] + [1.3, 0.75, 0.5, 0.6, 0.85, 1.4][i]!); });

export class Ending {
  private readonly p: QuestPlay;
  private readonly group = new Group();
  private readonly prop: Mesh;
  private readonly sap = Array.from({ length: 9 }, () => glow('#9fe8ff', 0.7, 0));
  private at = -1;
  private told = -1;
  /** Where each of the six really is while they walk over: the room goes on with its own idea of them meanwhile. */
  private feet: Vector3[] = [];
  private built = false;
  constructor(p: QuestPlay) {
    this.p = p;
    const k = new Kit(81); k.log([0, 0, 0], [0, 5.4, 0], 0.21, 0.15, wood, 9); k.log([0, 5.36, 0], [0, 5.44, 0], 0.15, 0.145, cut, 9); ring(k, 0, 4.6, 0, 0.17, 0.03, rope); ring(k, 0, 0.7, 0, 0.22, 0.03, rope); k.log([0, 3.6, 0], [0.4, 4.1, 0.1], 0.06, 0.03, dark, 6);
    this.prop = mesh(k); this.group.add(this.prop, ...this.sap); this.group.visible = false;
  }
  get on(): boolean { return this.at >= 0; }
  /** The evening holds its breath. */
  get hour(): number | null { return this.on ? 0.56 : null; }
  private get t(): number { return (this.p.now - this.at) / 1000; }
  start(at: number): void { if (!this.built) { this.built = true; this.p.g.town.group.add(this.group); } this.at = at; this.told = -1; this.p.me.sitting = true; this.feet = RING.map((r, n) => { const b = this.p.g.folk.bodies[n]?.group.position; return b && b.distanceTo(r) < 14 ? b.clone() : r.clone().add(new Vector3(r.x < EAR[0] ? -7 : 7, 0, 4)); }); }

  tick(dt: number, time: number): void {
    const { g, world } = this.p, pegs = world.marks['ear-to-the-tree']?.n ?? 0;
    if (!this.on) {
      // What stays: a prop against the tree, from everybody who ever listened.
      this.group.visible = pegs > 0 && this.p.me.at.z < 60; if (pegs && !this.built) { this.built = true; g.town.group.add(this.group); }
      if (pegs) this.lean(1); for (const s of this.sap) s.visible = false;
      return;
    }
    const t = this.t, i = Math.floor((t - LISTEN) / LINE), last = ENDING.lines.length, over = LISTEN + (last + 1) * LINE;
    this.group.visible = true;
    // Water climbing. You hear it first, and then you see where it goes.
    this.sap.forEach((s, j) => { const u = (time * 0.11 + j / 9) % 1, y = 0.6 + u * 14, a = 0.5 + j * 2.4, r = trunkRadius(y) + 0.12; s.visible = true; s.position.set(TREE.x + Math.sin(a * 0.2 - 0.35) * r, y, TREE.z + Math.cos(a * 0.2 - 0.35) * r); s.material.opacity = 0.7 * Math.sin(u * Math.PI) * smoothstep(1, 4, t); });
    g.ears.beds({ water: 0.55 * smoothstep(0, 3, t), falls: 0, night: 0.15, wind: 0, ride: 0, under: 0.25 });
    for (let n = 0; n < 6; n++) { const b = g.folk.bodies[n]?.group; if (!b) continue; const at = this.feet[n]!, to = RING[n]!, far = at.distanceTo(to); if (t > 1.5 + n * 0.45 && far > 0.02) at.lerp(to, Math.min(1, (1.9 * dt) / far)); b.position.copy(at); b.position.y = far > 0.1 ? Math.abs(Math.sin(time * 9 + n)) * 0.08 : 0; b.rotation.y = far > 0.1 ? Math.atan2(to.x - at.x, to.z - at.z) : Math.atan2(EAR[0] - at.x, EAR[2] + 1.6 - at.z) + (this.line?.who === n ? Math.sin(time * 6) * 0.12 : 0); }
    this.lean(smoothstep(LISTEN + LINE * 9.3, LISTEN + LINE * 11.4, t));
    if (i !== this.told) {
      this.told = i;
      if (i < 0) g.ui.line(ENDING.sound, LISTEN - 1);
      else if (i < last) {
        const text = ENDING.lines[i]!, who = WHO[i]!, said = /(?:^|\s)'(.+)'$/.exec(text)?.[1], p = who >= 0 ? g.folk.bodies[who]?.group.position : null;
        g.ui.line(said ? text.slice(0, text.indexOf(`'${said}`)).trim().replace(/[,.]$/, '') + '.' : text, LINE - 0.4);
        if (said && p) this.line = { text: said, who, until: t + LINE - 0.3 };
        if (p) g.ears.voice([p.x, 0.6, p.z], who === 3 || who === 4 ? 'happy' : 'huh');
        if (i === 9) for (const [j, n] of [38, 45, 50].entries()) g.ears.log(n, [EAR[0], 1, EAR[2]], 0.4, j * 0.2);
        if (i === last - 1) g.ears.chord(0.7);
      }
    }
    if (t > over) { this.at = -1; this.line = null; this.p.me.sitting = false; }
  }
  private line: { text: string; who: number; until: number } | null = null;
  /** The new prop comes up and finds its place under the bite. */
  private lean(k: number): void { this.prop.visible = k > 0.01; const top = new Vector3(TREE.x - 2.6, 5.1, TREE.z + trunkRadius(5.1) - 0.5), foot = new Vector3(EAR[0] - 3.4, 0, EAR[2] + 2.1), a = Math.atan2(top.z - foot.z, top.y); this.prop.position.copy(foot).setY(-0.1 - (1 - k) * 0.2); this.prop.rotation.set(a * k + (1 - k) * 1.5, 0, -Math.atan2(top.x - foot.x, 5.4) * k); }
  tags(add: (id: string, at: Vector3, up: number, name: string, kind: Tag['kind'], says?: string) => void): void { const l = this.line; if (!this.on || !l || this.t > l.until) return; const p = this.p.g.folk.bodies[l.who]?.group.position; if (p) add(`end-${l.who}`, p, l.who === 0 ? 2.1 : 1.3, NAMES[l.who]!, 'town', l.text); }
  shot(): Shot | null {
    if (!this.on) return null;
    const t = this.t, tall = this.p.g.stage.camera.aspect < 0.8, last = LISTEN + ENDING.lines.length * LINE;
    if (t < LISTEN) { const k = smoothstep(2, LISTEN, t); return { at: new Vector3(EAR[0] + 3.4 - k * 0.5, 1.5 + k * 0.7, EAR[2] + (tall ? 5.6 : 4.2)), to: new Vector3(EAR[0] + 0.4, 1.2 + k * 3.6, EAR[2] - 2.5), hold: 1.1 }; }
    if (t > last - LINE * 0.6) { const k = smoothstep(last - LINE, last + LINE, t); return { at: new Vector3(EAR[0] + 5.5 + k, 3.2 + k * 1.6, EAR[2] + 8.5 + k * 3), to: new Vector3(TREE.x, 3 + k * 13, TREE.z + 4), hold: 0.9 }; }
    const u = (t - LISTEN) / (last - LISTEN); const who = this.line && t < this.line.until ? RING[this.line.who]! : null, k = tall ? 0.85 : 0.3, x = who ? (who.x - EAR[0]) * k : 0;
    // Old Plonk sits just behind the eye, so it keeps to one side of him.
    return { at: new Vector3(EAR[0] + 3.9 - u * 1.2, 1.9, EAR[2] + 4.7), to: new Vector3(EAR[0] - 0.1 + x, 0.9, EAR[2] + 0.5), hold: 1.3, wide: 6 };
  }
}
