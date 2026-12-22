// One real perch, one visiting heron. Only a diver who stays still gets the close-up.
import { Vector3 } from 'three';
import type { Object3D } from 'three';
import type { Flop } from '../../shared/flop.ts';
import { BOOM } from '../../shared/plan.ts';
import { POND } from '../../shared/pond.ts';
import { clamp, smoothstep } from '../engine/noise.ts';
import type { Town } from './town.ts';
import type { Shot } from '../play/eye.ts';
import type { Sound } from '../play/sound.ts';
import { timber } from '../town/flop-signs.ts';
import { lines } from './lines.ts';

export const splashSize = (flat: number): number => 0.15 + 2.32 * flat ** 5;
const CARD_TIME = 5, BEAT = 1.53;
const ROCK = new Vector3(-1.54, 0.51, -6.23);
const voices = [new Vector3(-1.25, 2.84, -6), new Vector3(0, 3.04, -7), new Vector3(1.1, 2.58, -6)];

/** Read the sign from the last shelf, then swing out over the end of the plank. */
export function boardShot(p: Vector3, tall: boolean, diving: boolean, vy: number): Shot {
  if (diving) {
    const turn = smoothstep(0, 15, -vy);
    const at = p.clone().add(new Vector3((tall ? 3.6 : 4.6) * (1 - 0.68 * turn), 4 - turn * 2.41, -5 + turn * 6.08));
    // Tip over the diver's shoulder as the shadow catches up.
    const drop = smoothstep(9, 2, p.y);
    at.y += drop * 1.35;
    const to = p.clone().add(new Vector3(0, -7 * (1 - turn) ** 2 + 0.29 * turn - drop * 0.38, 5 * (1 - turn) ** 2 + 0.21 * turn));
    return { at, to, hold: 24, wide: 18 - (tall ? 8 : 19) * turn };
  }
  const out = smoothstep(BOOM.from[2] - 0.2, BOOM.from[2] + 4.5, p.z);
  const at = tall ? new Vector3(5.72, 20.4, -10.72) : new Vector3(4.6, 20.05, -12.21);
  at.lerp(p.clone().add(new Vector3(tall ? 3 : 5, 4, -5)), out);
  at.x += 2.9 * Math.sin(Math.PI * out);
  const to = new Vector3(1.1, 18.94, -16.54).lerp(new Vector3(p.x * 0.3, Math.max(0.7, p.y * 0.48), Math.max(-1, p.z + 7)), out);
  return { at, to, hold: 8, wide: 18 * out };
}

export class FlopJudges {
  private bird!: Object3D;
  private bill!: Object3D;
  private home = new Vector3();
  private yaw = 0;
  private flight = 0;
  private called = -99;
  private landed = -99;
  private began = -99;
  private current: Flop | null = null;
  private shown = -1;
  private readonly queue: Flop[] = [];
  // The board is in the opening scene so its lettering shader warms up with the gate.
  readonly board = timber([3.72, 2.56, 6.25], -1.25);
  watching = false;
  quiet = false;
  get visiting(): boolean { return this.flight > 0; }
  get speech() {
    const i = this.shown;
    if (!this.current || i < 0) return null;
    return { at: voices[i]!, name: lines.flop.judges[i]!, text: this.current.lines[i]! };
  }

  splash(now: number, mine: boolean): void {
    this.called = now;
    if (mine) { this.landed = now; this.watching = true; }
  }

  receive(flop: Flop | null, best: Flop[], dusk = false): void {
    this.board.write(best, dusk ? lines.flop.dusk : undefined);
    if (flop) this.queue.push(flop);
  }

  shake(now: number): number {
    const t = now - this.landed;
    return this.watching && t > 0.76 && t < 1.46 ? Math.sin((t - 0.76) * 35) * Math.sin((t - 0.76) * Math.PI / 0.7) : 0;
  }

  shot(now: number, at: Vector3, aspect: number): Shot {
    const t = now - this.landed;
    if (t < 1.64) {
      const close = smoothstep(0.32, 1.02, t);
      return {
        at: new Vector3(at.x - 0.6 + close * 0.96, 4.33 - close * 3.17, at.z + 4.42 - close * 2.76),
        to: new Vector3(at.x, 1.38 - close * 0.4, at.z), hold: 15, wide: (1 - close) * (aspect < 1 ? 24 : 18),
      };
    }
    const distance = Math.max(2.94, (aspect < 1 ? 3.25 : 4.02) / aspect);
    return { at: new Vector3(-0.1, 1.29, -5.92 + distance), to: new Vector3(-0.1, 1.72, -6.32), hold: 6.3 };
  }

  tick(dt: number, now: number, town: Town, sound: Sound, mine: string, leave: boolean, here: boolean): void {
    if (!town.built) return;
    const { jury } = town.flop, { pad, head, cards, lick } = jury;
    if (!this.bird) {
      this.bird = town.village.group.getObjectByName('steward')!;
      this.bill = this.bird.getObjectByName('head')!;
      this.home.copy(this.bird.position); this.yaw = this.bird.rotation.y;
    }
    if (this.current && now - this.began >= CARD_TIME) {
      if (this.current.by === mine) this.watching = false;
      this.current = null;
      for (const c of cards) c.group.visible = false;
      lick.visible = false;
    }
    const age = now - this.landed;
    if (leave || !here || age > 8.1 || (age > 3.3 && this.current?.by !== mine && !this.queue.some(f => f.by === mine))) this.watching = false;
    if (!this.current && this.queue.length) {
      // Two can land on the same beat. Let each see their own marks before the other set.
      const next = this.watching ? this.queue.findIndex(f => f.by === mine) : 0;
      if (next >= 0) {
        this.current = this.queue.splice(next, 1)[0]!; this.began = now; this.shown = -1;
        cards.forEach((c, i) => c.write(this.current!.cards[i]!));
      }
    }
    this.quiet = this.watching && age > 1.32 && age < 2.64;
    // She leaves the ledgers behind. While she is away there is nobody to ask at the desk.
    const t = now - this.began, come = this.current || now - this.called < 3.4;
    if (come || this.flight > 0) {
      this.flight = clamp(this.flight + dt * (come ? 0.68 : -0.58));
      const f = smoothstep(0, 1, this.flight);
      this.bird.position.lerpVectors(this.home, ROCK, f);
      const arc = Math.sin(Math.PI * this.flight);
      this.bird.position.y += 4.1 * arc;
      this.bird.rotation.x = arc * (0.65 + 0.09 * Math.sin(22 * this.flight));
      this.bird.rotation.y = this.yaw + (1.28 - this.yaw) * f;
      // Hold a profile even if she was following somebody at the workshop.
      if (f === 1) {
        const nod = this.current ? 1 - smoothstep(-0.04, 0.32, t) : 1;
        this.bill.parent!.parent!.rotation.y = this.bill.parent!.rotation.y = 0;
        this.bill.rotation.set(0.39 + 0.62 * nod, 0, 0);
      }
    }
    pad.position.set(1.05, (town.pond.surface(1.05, -5.93) ?? POND.water) + 0.039, -5.93);
    pad.rotation.z = 0.037 * Math.sin(now * 2.4);
    head.rotation.y = -0.25;
    if (!this.current) return;
    const beat = Math.min(2, Math.floor(t / BEAT));
    if (beat !== this.shown) {
      this.shown = beat;
      if (here) {
        if (beat === 0) sound.log(81, [-1.1, 2, -6], 0.55);
        if (beat === 1) sound.thunk([0, 2, -7], 1);
        if (beat === 2) { sound.slap([1, 1, -6], 0.4, 'water'); sound.frog([1, 1, -6]); }
      }
    }
    // A single correction, by the corner of the sheet.
    const paper = cards[0]!.group, slab = cards[1]!.group, leaf = cards[2]!.group;
    paper.visible = true;
    const rise = smoothstep(0, 0.31, t);
    paper.rotation.set(-1.42 * (1 - rise), 0.05, -0.22 * (1 - smoothstep(0.47, 0.57, t)));
    this.bill.localToWorld(paper.position.set(0, 0.01, 0.48));
    paper.position.add(new Vector3(0, -0.315, 0).applyQuaternion(paper.quaternion));

    const lift = smoothstep(BEAT, BEAT + 0.31, t);
    slab.visible = beat >= 1;
    if (slab.visible) {
      town.plonk.lift(lift);
      const grip = town.plonk.crown;
      grip.localToWorld(slab.position.set(0, 0.02 + lift * 0.45, 0.55 - lift * 0.36));
      grip.getWorldQuaternion(slab.quaternion);
      slab.rotateX(-1.53 * (1 - lift));
    }
    const wait = t - 2 * BEAT, slap = smoothstep(0, 0.145, wait);
    head.rotation.y += 1.77 * smoothstep(-0.69, -0.38, wait) * (1 - smoothstep(-0.16, 0, wait));
    leaf.visible = lick.visible = beat === 2;
    if (leaf.visible) {
      head.localToWorld(lick.position.set(0, -0.02, 0.26));
      lick.rotation.z = -1.5 * (1 - slap) + 0.26 * Math.sin(wait * 25) * Math.exp(-6 * wait);
      lick.localToWorld(leaf.position.set(0.26, 0.66, 0.08));
      leaf.rotation.set(-1.5 * (1 - slap), -0.12, lick.rotation.z - 0.12);
      if (wait < dt) town.pond.spray.burst(leaf.position, { kind: 'drips', size: 1 });
    }
  }
}
