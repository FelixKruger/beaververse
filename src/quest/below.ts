// The last stump in the valley. You slap it once, over nothing at all, and count. On eight, something slaps back.
import { DoubleSide, Group, Mesh, MeshBasicMaterial, RingGeometry, Vector3 } from 'three';
import type { Shot } from '../play/eye.ts';
import { glow } from './props.ts';
import type { Act } from './acts.ts';
import type { QuestPlay } from './play.ts';
import { here } from '../../shared/quest.ts';
import { smoothstep } from '../../shared/noise.ts';
import type { P3 } from '../../shared/plan.ts';

const STUMP = here('last-stump/land'), DEEP: P3 = [-13, -20, 667];
export class Below implements Act {
  private readonly p: QuestPlay;
  private readonly group = new Group();
  private readonly rings: Mesh[] = [];
  private readonly light = glow('#ff8a3a', 60, 0);
  private at = -99;
  private beats = 0;
  constructor(p: QuestPlay) {
    this.p = p;
    for (let i = 0; i < 4; i++) { const r = new Mesh(new RingGeometry(0.84, 1, 64), new MeshBasicMaterial({ color: i % 2 ? '#8a4a6e' : '#ff9d3a', transparent: true, opacity: 0, side: DoubleSide, depthWrite: false })); r.rotation.x = -Math.PI / 2; r.position.set(DEEP[0], DEEP[1], DEEP[2]); this.rings.push(r); this.group.add(r); }
    this.light.position.set(DEEP[0], DEEP[1], DEEP[2]); this.group.add(this.light); this.group.visible = false; p.g.town.group.add(this.group);
  }
  scene(what: string): void { if (what === 'below') this.at = this.p.time; }
  tick(): void {
    const { p } = this, { g } = p, t = p.time - this.at, n = Math.floor(p.n.get('count-to-eight') ?? 0), near = p.me.at.distanceTo(new Vector3(...STUMP)) < 12;
    // The slap falls. Every beat it is a little further down.
    if (near && n > this.beats && n < 8) g.ears.log(62 - n * 2, [STUMP[0], STUMP[1] - n * 4, STUMP[2] + n * 3], Math.max(0.12, 0.6 - n * 0.06));
    this.beats = n;
    if (t > 9) { this.group.visible = false; return; }
    this.group.visible = true;
    if (t < 0.1 && this.light.userData.told !== this.at) {
      this.light.userData.told = this.at;
      g.ears.whomp(DEEP, 1.4); g.ears.slap(DEEP, 1.4, 'water'); g.ears.slap(STUMP, 0.9, 'wood'); g.ears.bell(DEEP, 0.5, 0.5); g.eye.jolt = 1.2;
      g.cues.at(g.link.beat + 0.35, () => { if (p.me.at.distanceTo(new Vector3(...STUMP)) < 4) { p.me.hop(5); g.ears.voice(g.p3(p.me.at), 'yelp'); } });
    }
    this.rings.forEach((r, i) => { const u = Math.max(0, t - i * 0.42) / 4.6; r.scale.setScalar(3 + u * 42); (r.material as MeshBasicMaterial).opacity = u > 0 && u < 1 ? 0.75 * (1 - u) ** 1.5 : 0; });
    this.light.material.opacity = 0.85 * smoothstep(0, 0.15, t) * (1 - smoothstep(0.5, 5, t)); this.light.scale.setScalar(26 + t * 8);
  }
  shot(tall: boolean): Shot | null {
    const { p } = this, t = p.time - this.at, n = p.n.get('count-to-eight') ?? 0;
    if (t < 6.5 || (n > 1.2 && p.me.at.distanceTo(new Vector3(...STUMP)) < 5)) { const k = Math.min(1, n / 8); return { at: new Vector3(STUMP[0] - 3.2, STUMP[1] + 4.6 + k * 1.6, STUMP[2] - (tall ? 8 : 6.2)), to: new Vector3(STUMP[0] + 2, STUMP[1] - 7 - k * 7, STUMP[2] + 18), hold: 1.6, wide: 4 }; }
    return null;
  }
}
