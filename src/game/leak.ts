// One Leak Too Many, as one player has it: what the buttons do at the dam, where the camera looks, what is heard, and where Old Plonk is.
// The room decides everything. This side asks, shows, and flies.
import { Vector3 } from 'three';
import type { Game } from './game.ts';
import type { Interest } from './interest.ts';
import { LEAK_WORDS as W } from './leak-words.ts';
import { smoothstep } from '../engine/noise.ts';
import { inTurn } from '../engine/slices.ts';
import { U } from '../engine/uniforms.ts';
import { wear } from '../play/hats.ts';
import type { Shot } from '../play/eye.ts';
import { LeakSound } from '../play/leak-sound.ts';
import type { Hum } from '../play/leak-sound.ts';
import type { LeakScene } from '../town/leak.ts';
import type { GripLook } from '../ui/grip.ts';
import { BEAT_MS, HOLES, LAMPS, LEAK, PLONK_FLIES, PLUG, shotFrom, SPARE, toPlace } from '../../shared/leak.ts';
import type { Deed, Hole, Place } from '../../shared/leak.ts';
import type { LeakNews } from '../../shared/leak-room.ts';
import { BELL, DAM, groundHeight, TREE } from '../../shared/plan.ts';
import type { P3 } from '../../shared/plan.ts';
import { GRAVITY, POND, stumpAt } from '../../shared/pond.ts';

const V = (p: readonly number[]) => new Vector3(p[0], p[1], p[2]);
const ahead = (p: Place, far: number, side = 0, up = 0): Vector3 => new Vector3(p.at[0] + Math.sin(p.yaw) * far + Math.cos(p.yaw) * side, p.at[1] + up, p.at[2] + Math.cos(p.yaw) * far - Math.sin(p.yaw) * side);
/** Where Old Plonk is while he is not on his stump. `from` and `to` are the ends of a throw. */
interface Wood { how: 'in' | 'stuck' | 'bell' | 'pond' | 'drop'; p: Place; from: Vector3; to: Vector3; t: number; time: number; v: Vector3 }

export class LeakGame {
  private readonly g: Game;
  private scene: LeakScene | null = null;
  private readonly sound: LeakSound;
  news: LeakNews | null = null;
  /** The hole under me, and since when. */
  private mine: { p: Place; since: number; sure: boolean; from: Vector3 } | null = null;
  private wood: Wood | null = null;
  private says: { text: string; until: number } | null = null;
  private sayAt = 0;
  private view = 0;
  private known = -1;
  private lit = new Map<number, number>();
  /** What the camera follows for a moment, unless the player walks on. */
  private watch: { shot: () => Shot; until: number } | null = null;
  private groanAt = 0;
  private stepAt = 0;
  private wasSlap = false;
  private readonly bare = new Set<string>();

  constructor(game: Game) { this.g = game; this.sound = new LeakSound(game.ears); }

  /** Fetched once the town stands, so that nobody waits for it at the gate. */
  async build(): Promise<void> {
    const { LeakScene } = await import('../town/leak.ts'), { g } = this, scene = await inTurn(() => new LeakScene());
    scene.words = W.plank;
    scene.hatOf = (by) => (by === g.myId ? g.save.coat.hat : g.others.all.get(by)?.person.coat.hat ?? null);
    scene.warm(true); await g.stage.prepare(scene.group); scene.warm(false);
    await g.stage.prepare((await inTurn(() => scene.brew())).group);
    g.town.group.add(scene.group);
    g.town.pond.unmirrored.push(...scene.unmirrored);
    this.scene = scene;
    if (this.news) { scene.show(this.news, g.link.now); this.catchUp(); }
  }
  private get time(): number { return this.g.now; }
  private get on() { return this.news?.on ?? null; }
  private p3(p: Place): P3 { return p.at; }

  // ---- what the room says

  receive(m: LeakNews): void {
    this.news = m;
    this.scene?.show(m, this.g.link.now);
    if (m.on && m.on.id !== this.known) this.begun(m, this.g.link.now - m.on.t0 > 4000);
    this.catchUp();
    for (const d of m.did ?? []) this.deed(d);
    for (const s of m.on?.stretches ?? []) {
      const was = this.lit.get(s.id) ?? 0;
      if (s.lit > was && s.done === undefined) this.sound.count(s.lit, this.middle(s.id));
      this.lit.set(s.id, s.lit);
    }
    if (m.end) this.over(m);
  }
  private middle(stretch: number): P3 { const [a, b] = [LAMPS[stretch * 8 + 3]!, LAMPS[stretch * 8 + 4]!]; return [(a[0] + b[0]) / 2, 8, (a[2] + b[2]) / 2]; }
  private begun(m: LeakNews, late: boolean): void {
    const { g } = this, on = m.on!;
    this.known = on.id; this.lit.clear(); this.says = null;
    if (on.why === 'bell' && !late && g.phase === 'town') for (const [i, s] of [1, 0.8, 0.9].entries()) g.cues.at(g.link.beat + i * 2, () => g.ring(s));
    this.sound.groan(PLUG.at, 1); this.sound.pop(PLUG.at);
    if (this.near(PLUG.at) < 40) g.eye.jolt = Math.max(g.eye.jolt, 0.6);
    if (g.phase === 'gate' || g.phase === 'ride') return;
    const who = on.by === g.myId ? null : g.others.all.get(on.by ?? '')?.person.name;
    g.ui.line(late ? W.going : on.why === 'bell' ? W.bell : who ? W.pulled(who) : W.pulledMine, 9);
    if (g.phase === 'town') g.leadTo(HOLES[on.holes[0]?.p ?? 0]!.stand, 60);
  }
  private over(m: LeakNews): void {
    this.sound.quiet(); this.lit.clear(); this.stand(false);
    if (this.g.phase === 'gate' || this.g.phase === 'ride') return;
    this.g.ui.line(m.end === 'open' ? W.open : m.end === 'flood' ? W.flood : W.quiet, 9);
  }
  /** Whatever this page still believed that is not so any more. */
  private catchUp(): void {
    const me = this.g.myId, mine = this.on?.holes.find((h) => h.k === 'sit' && h.by === me);
    if (this.mine) { if (mine?.p === this.mine.p.id) this.mine.sure = true; else if (this.mine.sure || this.time - this.mine.since > 1.5) this.stand(true); }
    const stuck = this.on?.holes.find((h) => h.k === 'plonk');
    if (stuck && !this.wood && (this.on ? (this.g.link.now - this.on.t0) / BEAT_MS : 0) > (stuck.since ?? 0)) this.wood = { how: 'stuck', p: HOLES[stuck.p]!, from: new Vector3(), to: new Vector3(), t: 0, time: 0, v: new Vector3() };
    if (!this.on && this.wood?.how === 'stuck') this.wood = { ...this.wood, ...this.throwTo('pond', this.wood.p) };
  }
  private near(at: readonly number[]): number { const { me } = this.g; return this.g.phase === 'town' ? Math.hypot(at[0]! - me.at.x, at[1]! - me.at.y, at[2]! - me.at.z) : Infinity; }
  private person(id: string): { at: Vector3; name: string } | null { if (id === this.g.myId) return { at: this.g.me.at, name: '' }; const o = this.g.others.all.get(id); return o ? { at: o.at, name: o.person.name } : null; }

  private deed(d: Deed): void {
    const { g, sound, scene } = this, p = 'p' in d ? HOLES[d.p]! : null, far = p ? this.near(p.at) : Infinity, spray = g.town.pond?.spray;
    switch (d.d) {
      case 'open': scene?.pop(d.p); sound.pop(p!.at); if (far < 12) { g.ears.creak(p!.at, 0.5); g.eye.jolt = Math.max(g.eye.jolt, 0.25); } if (d.by && d.by !== g.myId && this.mine) g.ui.line(W.joined, 5); break;
      case 'cork': sound.squeak(p!.at); if (d.left && this.mine) g.ui.line(W.left, 5); break;
      case 'sit': if (d.by !== g.myId) sound.sit(p!.at); break;
      case 'log': g.ears.thunk(p!.at, 1); sound.squeak(p!.at); spray?.burst(V(p!.at), { kind: 'drips', size: 2, dir: [Math.sin(p!.yaw) * 2, Math.cos(p!.yaw) * 2] }); if (d.by === g.myId) { g.ui.line(W.fits, 6); g.usedLog(); } break;
      case 'wrong': {
        scene?.wrong(d.p); sound.pop(p!.at); g.ears.voice(p!.at, 'huh'); spray?.burst(V(p!.at), { kind: 'drips', size: 3, dir: [Math.sin(p!.yaw) * 4, Math.cos(p!.yaw) * 4] });
        // It comes down out on the grass, and can be picked up there.
        if (d.by === g.myId) { g.ui.line(d.fat ? W.fat : W.thin, 7); const to = ahead(p!, 7.5); to.y = groundHeight(to.x, to.z); g.lostLog(to, p!.yaw); }
        break;
      }
      case 'hat': this.dress(d.by, false); g.ears.slap(p!.at, 0.4, 'wood'); if (d.by === g.myId) g.ui.line(W.hat, 5); break;
      case 'hat-off': sound.pop(p!.at); g.cues.at(g.link.beat + 3, () => this.dress(d.by, true)); break;
      case 'plonk-in': this.wood = { p: p!, ...this.throwTo('in', p!), v: new Vector3() }; g.ears.whomp([0, POND.water, -POND.f], 0.5); g.town.pond?.column('B', 3); this.says = null;
        // Look up in time to see him go over.
        if (this.near([0, 0, 0]) < 60 && !this.mine) this.look(() => this.up(), 3.2);
        break;
      case 'plonk-out': this.wood = { p: p!, ...this.throwTo('pond', p!), v: new Vector3() }; sound.pop(p!.at); break;
      case 'chord': {
        const notes = HOLES.filter((h) => h.stretch === d.s).map((h) => h.note);
        sound.chord(notes, this.middle(d.s), d.together); scene?.chord(d.s); scene?.windUp(d.p); sound.groan(p!.at, 1);
        g.town.tree?.shiver(0.8);
        if (far > 60) break;
        g.eye.jolt = Math.max(g.eye.jolt, 0.5); g.ui.line(d.together > 1 ? W.together : W.chord, 6);
        if (this.wood?.how === 'stuck') { this.speak(W.plonk.soon); this.sayAt = this.time + 99; }
        g.ears.closing(p!.at, 2.1);
        // Everybody gets a look at the hole that is about to go off, unless they run for it.
        if (far < 34) this.look(() => ({ at: this.eyeFor(p!, 8.5, 3.2), to: ahead(p!, 0.4, 0, 0.5), hold: 3.2, wide: 4 }), 2.6);
        break;
      }
      case 'wind-up': scene?.windUp(d.p); if (far < 40) { sound.groan(p!.at, 0.6); g.ears.closing(p!.at, 1.7); } break;
      case 'shot': this.shoot(d, p!, far); break;
      case 'up': break;
    }
  }
  private dress(id: string, on: boolean): void {
    const o = this.g.others.all.get(id), mine = id === this.g.myId;
    if (on) this.bare.delete(id); else this.bare.add(id);
    if (mine) wear(this.g.beaver, on ? this.g.save.coat.hat : null); else if (o) wear(o.beaver, on ? o.person.coat.hat : null);
  }
  private shoot(d: Extract<Deed, { d: 'shot' }>, p: Place, far: number): void {
    const { g, scene, sound } = this;
    scene?.shoot(d.p); sound.blast(p.at);
    const spray = g.town.pond?.spray, out = ahead(p, 1);
    for (const size of [1.3, 0.9]) spray?.burst(out, { kind: 'sheet', size, dir: [Math.sin(p.yaw) * 2.2, Math.cos(p.yaw) * 2.2] });
    spray?.burst(out, { kind: 'mist', size: 1.6, dir: [Math.sin(p.yaw) * 2, Math.cos(p.yaw) * 2] });
    if (far < 30) g.eye.jolt = 1;
    if (d.plonk) {
      this.wood = { p, ...this.throwTo('bell', p), v: new Vector3() };
      this.says = null;
      if (far < 45) {
        // The blast from close by. Then right beside him, all the way to the bell.
        const cut = this.time + 0.95, beside = new Vector3(); let there = false;
        this.look(() => {
          if (this.time < cut) return { at: this.eyeFor(p, 11, 5), to: this.woodAt(), hold: 6.5, wide: 8 };
          if (!there) { there = true; g.eye.cut(); }
          const w = this.woodAt();
          if (this.wood?.how === 'bell') beside.set(w.x - 3.4, Math.max(2.6, w.y + 0.7), w.z + 4.6);
          return { at: beside.clone(), to: w.add(new Vector3(0, 0.3, 0)), hold: 26 };
        }, 5.6);
        g.cues.at(g.link.beat + 8, () => g.ui.line(W.plonkFlies, 8));
      }
      return;
    }
    const i = d.who.indexOf(g.myId);
    if (i >= 0 && g.phase === 'town' && !g.chewing) {
      this.stand(false); this.watch = null;
      g.me.shoot(shotFrom(p, d.n * 5 + i)); g.beaver.group.visible = true;
      g.ears.voice(g.p3(g.me.at), 'yelp'); g.note('leak-flight'); g.done('leak-flight');
      g.cues.at(g.link.beat + 8, () => g.ui.line(W.splash, 6));
    } else if (d.who.length && far < 45) {
      // Watch them go.
      const id = d.who.find((q) => q !== g.myId)!;
      this.look(() => ({ at: this.eyeFor(p, 13, 5), to: (this.person(id)?.at ?? V(p.at)).clone().add(new Vector3(0, 0.6, 0)), hold: 6, wide: 6 }), 3.8);
    } else if (!d.who.length && far < 40) g.cues.at(g.link.beat + 1.5, () => g.ui.line(W.next, 7));
  }
  /** Over the shoulder and up, at whatever is flying past. */
  private up(): Shot {
    const { me, eye } = this.g, to = this.woodAt(), d = new Vector3().subVectors(to, me.at).setY(0), far = d.length();
    // Once he is overhead, keep looking the way we looked.
    if (far > 4) eye.yaw = Math.atan2(d.x, d.z); d.set(Math.sin(eye.yaw), 0, Math.cos(eye.yaw));
    const at = me.at.clone().addScaledVector(d, -3.4).add(new Vector3(0, 1.2, 0)), r = Math.hypot(at.x - DAM.x, at.z - DAM.z), most = DAM.foot - 1.6;
    if (r > most && at.y < DAM.crest) { at.x = DAM.x + ((at.x - DAM.x) * most) / r; at.z = DAM.z + ((at.z - DAM.z) * most) / r; }
    return { at, to: to.lerp(me.at.clone().add(new Vector3(0, 1.2, 0)), 0.18), hold: 6, wide: 8 };
  }
  private look(shot: () => Shot, seconds: number): void { this.watch = { shot, until: this.time + seconds }; }
  /** In front of a hole, a little to one side, with the dam rising behind it. */
  private eyeFor(p: Place, back: number, side: number): Vector3 {
    // From the side the tree is not on, and never from inside its roots.
    const tall = this.g.stage.camera.aspect < 0.8 ? 1.25 : 1, at = ahead(p, back * tall, side * (p.yaw > 0 ? -1 : 1), 0.7), dx = at.x - TREE.x, dz = at.z - TREE.z, r = Math.hypot(dx, dz);
    if (r < 13 && at.y < 12) { at.x = TREE.x + (dx / r) * 13; at.z = TREE.z + (dz / r) * 13; }
    if (p.pitch < 1 && p.stretch !== 2) at.y = Math.max(groundHeight(at.x, at.z) + 0.9, p.at[1] + 0.3);
    return at;
  }

  // ---- sitting on it

  /** The hole a press would stop now, if there is one. */
  private get within(): { p: Place; h: Hole } | null {
    const { me } = this.g;
    if (!this.on || this.g.phase !== 'town' || me.state !== 'free' || me.inWater || this.mine) return null;
    const at = this.g.p3(me.at), done = new Set(this.on.stretches.filter((s) => s.done !== undefined).map((s) => s.id));
    let best: { p: Place; h: Hole } | null = null, near = 2.5;
    for (const h of this.on.holes) { const p = HOLES[h.p]!; if (done.has(p.stretch) || h.k === 'sit' || h.k === 'log' || h.k === 'plonk') continue; const d = toPlace(at, p); if (d < near) { near = d; best = { p, h }; } }
    return best;
  }
  private sit(p: Place): void {
    const { g } = this;
    g.link.send({ t: 'leak', do: 'sit', p: p.id });
    this.mine = { p, since: this.time, sure: false, from: g.me.at.clone() };
    g.me.state = 'held'; g.me.mode = 'plug'; g.me.sitting = false; g.me.vel.set(0, 0, 0);
    this.sound.sit(p.at); g.ears.voice(p.at, 'effort'); g.note('sit');
    g.town.pond?.spray.burst(V(p.at), { kind: 'crown', size: 0.5 });
    g.eye.jolt = 0.35; this.view = 0; this.watch = null; g.leadTo(null, 0);
    const n = g.save.done.filter((d) => d.startsWith('leak-sat')).length;
    if (!n) { g.done('leak-sat'); g.ui.line(W.goal, 8); } else g.ui.line(W.sitting[Math.floor(this.time) % W.sitting.length]!, 5);
  }
  /** Off the hole again. `hop` when it was not our own idea. */
  private stand(tell: boolean): void {
    const m = this.mine;
    if (!m) return;
    this.mine = null;
    const { me, link } = this.g, f = [Math.sin(m.p.yaw), Math.cos(m.p.yaw)] as const, up = m.p.pitch > 1;
    if (tell) link.send({ t: 'leak', do: 'up' });
    if (me.state !== 'held' || me.mode !== 'plug') return;
    me.place(m.p.seat[0] + f[0] * (up ? 0.9 : 0.45), up ? m.p.stand[1] : m.p.seat[1], m.p.seat[2] + f[1] * (up ? 0.9 : 0.45), m.p.yaw);
    this.g.eye.yaw = m.p.yaw + Math.PI;
    me.hop(2.6);
  }

  /** The round button. */
  button(): GripLook | null {
    if (this.mine) return { label: W.hole.up, icon: 'hop', now: true, charge: this.count };
    const w = this.within;
    return w ? { label: this.g.heldLog ? W.hole.log : W.hole.sit, icon: this.g.heldLog ? 'drop' : 'tail', now: true } : null;
  }
  private get count(): number | undefined { const s = this.on?.stretches.find((q) => q.id === this.mine?.p.stretch); return s ? s.lit / LEAK.hold : undefined; }
  /** True if the press was ours. */
  press(): boolean {
    // Two quick taps are one thumb that meant it.
    if (this.mine) { if (this.time - this.mine.since > 0.5) this.stand(true); return true; }
    const w = this.within;
    if (!w) return false;
    this.stop(w.p, this.g.heldLog ? 'log' : 'sit');
    return true;
  }
  jump(): boolean { if (!this.mine) return false; this.stand(true); return true; }
  private stop(p: Place, how: string): void {
    const { g } = this, log = g.heldLog;
    if (how === 'log' && log) { g.me.yaw = p.yaw + Math.PI; g.ears.voice(g.p3(g.me.at), 'effort'); g.link.send({ t: 'leak', do: 'log', p: p.id, log }); }
    else if (how === 'hat') g.link.send({ t: 'leak', do: 'hat', p: p.id });
    else this.sit(p);
  }
  refused(): void { if (this.mine && !this.mine.sure) this.stand(false); }

  interests(): Interest[] {
    const { g } = this, list: Interest[] = [];
    if (!this.scene || g.phase !== 'town' || this.mine) return list;
    if (!this.on) {
      const rest = Math.ceil(((this.news?.rest ?? 0) - g.link.now) / 60_000), left = this.news?.left;
      if (!g.heldLog) list.push({ id: 'leak-plug', kind: 'plug', at: new Vector3(PLUG.stand[0], PLUG.stand[1] + 0.4, PLUG.stand[2]), r: 2.7, weight: 0.2, text: rest > 0 ? W.plug.rest(rest) : W.plug.text, ...(rest > 0 ? {} : { small: W.plug.small }), choices: rest > 0 ? [] : [{ id: 'pull', label: W.plug.pull }, { id: 'no', label: 'Not now', quiet: true }], pick: (c) => { if (c === 'pull') g.link.send({ t: 'leak', do: 'pull' }); else g.dismiss(); } });
      if (left && !g.heldLog) { const p = HOLES[left.p]!; list.push({ id: 'leak-left', kind: 'waterfall', at: ahead(p, 1.6, 1.5, -0.6), r: 1.7, text: W.waterfall(left), choices: [], pick: () => undefined }); }
      return list;
    }
    const w = this.within, hat = g.save.coat.hat && !this.bare.has(g.myId);
    // The round button says "Sit on it" already. On a phone a paper with the same words would only lie on top of it.
    if (w && !this.watch && (hat || g.heldLog || !matchMedia('(pointer: coarse)').matches)) list.push({ id: `leak-${w.p.id}`, kind: 'leak', at: V(w.p.at), r: 2.9, weight: 0.8, text: W.hole.text, choices: g.heldLog ? [{ id: 'log', label: W.hole.log }] : [{ id: 'sit', label: W.hole.sit }, ...(hat && !w.h.k ? [{ id: 'hat', label: W.hole.hat, quiet: true }] : [])], pick: (c) => this.stop(w.p, c) });
    if (!g.heldLog && !g.chewing) list.push({ id: 'leak-spare', kind: 'log', at: V(SPARE).setY(SPARE[1] + 0.3), r: 1.9, weight: 0.3, text: W.spare.text, small: W.spare.small, choices: [{ id: 'chew', label: W.spare.chew }], pick: () => g.startChew(Math.floor(Math.random() * 6)) });
    return list;
  }

  // ---- Old Plonk

  private throwTo(how: 'in' | 'bell' | 'pond', p: Place): { from: Vector3; to: Vector3; t: number; time: number } & { how: Wood['how'] } {
    const [x, z] = stumpAt('B'), hole = V(p.at);
    if (how === 'in') return { how, from: new Vector3(x, POND.water + 0.25, z), to: hole, t: 0, time: (PLONK_FLIES * BEAT_MS) / 1000 };
    if (how === 'bell') return { how, from: hole, to: new Vector3(BELL.x, BELL.lip - 0.7, BELL.z), t: 0, time: 3.1 };
    return { how, from: hole, to: new Vector3(1.4, POND.water, -2), t: 0, time: 2.6 };
  }
  private woodAt(): Vector3 {
    const w = this.wood;
    if (!w) return V([0, POND.water, -POND.f]);
    if (w.how === 'stuck') return ahead(w.p, 0.35, 0, 0.3);
    if (w.how === 'drop') return w.to.clone();
    const u = Math.min(1, w.t / w.time), high = (GRAVITY * w.time * w.time) / 8;
    return w.from.clone().lerp(w.to, u).setY(w.from.y + (w.to.y - w.from.y) * u + 4 * high * u * (1 - u));
  }
  private speak(text: string): void { this.says = { text, until: this.time + 2.5 + text.length * 0.05 }; }
  get speech(): { at: Vector3; text: string } | null { return this.says && this.wood && this.says.until > this.time && this.near(this.g.p3(this.woodAt())) < 26 ? { at: this.woodAt().add(new Vector3(0, 1.0, 0)), text: this.says.text } : null; }

  /** True while he is somewhere else than in his own story. */
  private tickWood(dt: number): void {
    const { g } = this, w = this.wood, act = g.plonkAct;
    act.elsewhere = !!w;
    if (!w || !g.town.plonk) return;
    const { group, update } = g.town.plonk;
    w.t += dt;
    const at = this.woodAt(), press = this.scene?.press(w.p.id) ?? 0.5;
    if (w.how === 'stuck') {
      const s = Math.sin(this.time * 63) * 0.02 * (0.4 + press);
      group.position.set(at.x + Math.sin(w.p.yaw) * -0.35 + s, w.p.at[1] - 0.12 + s, at.z + Math.cos(w.p.yaw) * -0.35);
      // Leaning out over the water he is supposed to stop, arms going round.
      group.rotation.set(0.95 + Math.sin(this.time * 2.3) * 0.05, w.p.yaw, Math.sin(this.time * 51) * 0.035 * (0.5 + press), 'YXZ');
      update(dt, { flying: false, judging: true, spin: 0, bob: 0 }); g.town.plonk.lift(0.35 + 0.3 * Math.sin(this.time * 17));
      if (this.time > this.sayAt && this.near(w.p.at) < 24) { const views = W.plonk.views; this.speak(this.sayAt ? views[Math.floor(this.time / 7) % views.length]! : W.plonk.first); this.sayAt = this.time + 7.5; }
      return;
    }
    if (w.how === 'drop') { w.v.y -= GRAVITY * dt; w.to.addScaledVector(w.v, dt); if (w.to.y < POND.water - 0.05) { act.land(w.to); g.town.pond.splash(w.to.x, w.to.z, 1.2); g.ears.splash(g.p3(w.to), 1); this.wood = null; act.elsewhere = false; } }
    const u = Math.min(1, w.t / Math.max(0.01, w.time)), yaw = Math.atan2(w.to.x - w.from.x, w.to.z - w.from.z);
    group.position.copy(at); group.rotation.set(0, w.how === 'in' ? yaw + Math.PI * u : yaw, 0, 'YXZ');
    update(dt, { flying: true, spin: w.how === 'in' ? 1.6 : 2.6, bob: 0 });
    if (w.how === 'drop' || u < 1) return;
    if (w.how === 'in') {
      w.how = 'stuck'; w.t = 0; g.ears.thunk(w.p.at, 1); g.ears.creak(w.p.at, 0.7); this.sayAt = 0;
      g.town.pond.spray.burst(V(w.p.at), { kind: 'crown', size: 0.7 }); if (this.near(w.p.at) < 25) g.eye.jolt = Math.max(g.eye.jolt, 0.5);
    } else if (w.how === 'bell') { g.ring(1); w.how = 'drop'; w.from.copy(at); w.to.copy(at); w.v.set(0.9, 1.5, 2.2); }
    else { act.land(w.to); g.town.pond.splash(w.to.x, w.to.z, 1.2); g.ears.splash(g.p3(w.to), 1); this.wood = null; act.elsewhere = false; }
  }

  // ---- every frame

  tick(dt: number, moving: boolean): void {
    const { g, scene, mine } = this, { me } = g, there = g.phase === 'town' || g.phase === 'ride' || g.phase === 'gate';
    if (mine) {
      const { seat, yaw, pitch } = mine.p, k = Math.min(1, (this.time - mine.since) / 0.16), press = scene?.press(mine.p.id) ?? 0.4;
      // On the walk they blow straight up, and whoever sits there goes up and down with it.
      const lift = pitch > 1 ? (0.12 + 0.42 * press) * (0.6 + 0.4 * Math.sin(this.time * 7.3)) : Math.sin(Math.PI * k) * 0.25 * (1 - k);
      me.at.set(mine.from.x + (seat[0] - mine.from.x) * k, mine.from.y + (seat[1] - mine.from.y) * k + lift, mine.from.z + (seat[2] - mine.from.z) * k); me.yaw = yaw; me.wet = 1;
      if (me.state !== 'held') { me.state = 'held'; me.mode = 'plug'; }
      if (moving && this.time - mine.since > 0.45) this.stand(true);
      else if (Math.random() < dt * 9 * press) g.town.pond.spray.burst(V(mine.p.at), { kind: 'drips', size: 0.8, dir: [Math.sin(yaw) * 2 + (Math.random() - 0.5) * 5, Math.cos(yaw) * 2 + (Math.random() - 0.5) * 5] });
    }
    if (moving) this.watch = null;
    if (scene) { scene.tick(dt); this.hums(); if (there) this.wade(dt); }
    this.tickWood(dt);
    if (this.on && this.time > this.groanAt) {
      this.groanAt = this.time + 3.5 + Math.random() * 3;
      const h = this.on.holes[Math.floor(Math.random() * this.on.holes.length)];
      if (h) { const p = HOLES[h.p]!; if (this.near(p.at) < 45) this.sound.groan(p.at, 0.35 + 0.5 * (scene?.press(h.p) ?? 0)); }
    }
  }
  private hums(): void {
    const list: Hum[] = [], { scene, g } = this;
    if (g.phase === 'town') for (const s of scene!.shown.values()) if (s.gone === Infinity && s.k !== 'log' && s.k !== 'hat') list.push({ p: s.p.id, at: s.p.at, midi: s.p.note, press: s.press, held: s.k === 'sit' || s.k === 'plonk', choke: s.choke, calm: s.idle });
    this.sound.hum(list, this.time);
  }
  /** Ankle deep. It splashes, and that is all it is for. */
  private wade(dt: number): void {
    const { g, scene } = this, { me } = g, wet = scene!.wet;
    if (wet < 0.4 || g.phase !== 'town') return;
    const deep = scene!.deep(me.at.x, me.at.z) > 0.03 && me.at.y < 0.45 && !me.inAir && !me.inWater, slap = me.mode === 'slap';
    if (deep && slap && !this.wasSlap) { g.town.pond.spray.burst(me.at.clone().setY(0.2), { kind: 'crown', size: 0.9 }); g.ears.slap(g.p3(me.at), 0.8, 'water'); for (let i = 0; i < 2; i++) scene!.ring(me.at.x, me.at.z); }
    this.wasSlap = slap;
    if (!deep || me.speed < 0.6) return;
    this.stepAt -= dt * me.speed;
    if (this.stepAt > 0) return;
    this.stepAt = 1.05; scene!.ring(me.at.x, me.at.z); g.ears.step(g.p3(me.at), 'water', me.speed);
    if (me.speed > 3) g.town.pond.spray.burst(me.at.clone().setY(0.2), { kind: 'drips', size: 1.1, dir: [Math.sin(me.yaw) * 1.6, Math.cos(me.yaw) * 1.6] });
  }

  /** Where to look, or null for the ordinary view. */
  shot(dt: number, sinceLook: number): Shot | null {
    const { g, mine } = this, { me } = g, tall = g.stage.camera.aspect < 0.8, s = me.slung;
    if (s && s.q.sling.id.startsWith('leak-') && s.t < 0.75) {
      // From in front and below: everything the lake has, with a beaver on the end of it.
      const p = HOLES[Number(s.q.sling.id.slice(5))]!;
      return { at: this.eyeFor(p, 9, 4.6), to: me.at.clone().add(new Vector3(0, 0.4, 0)), hold: 9, wide: 14 };
    }
    if (mine && sinceLook > 2.5) {
      const lit = this.on?.stretches.find((q) => q.id === mine.p.stretch)?.lit ?? 0;
      this.view += (smoothstep(1, 7, lit) - this.view) * (1 - Math.exp(-1.6 * dt));
      // Close enough for the cheeks. As the lamps come on it drops back and looks up, until the whole wall is in the picture.
      const v = this.view, back = (tall ? 3.5 : 2.6) + (tall ? 3.2 : 2.7) * v, at = ahead(mine.p, back, 1.0 + 1.0 * v, mine.p.pitch > 1 ? 1.25 : 0.4 - 0.25 * v), to = V(mine.p.seat).add(new Vector3(0, 0.62 + 1.15 * v, 0));
      if (mine.p.pitch < 1 && mine.p.stretch !== 2) at.y = Math.max(at.y, groundHeight(at.x, at.z) + 0.45);
      g.eye.yaw = mine.p.yaw + Math.PI;
      return { at, to, hold: 4.2, wide: 12 * v };
    }
    if (!this.watch) return null;
    if (this.time > this.watch.until) { this.watch = null; if (g.stage.camera.position.distanceTo(me.at) > 16) g.eye.cut(); return null; }
    return this.watch.shot();
  }
  /** Where the round button's friends should look, for tests and pictures. */
  get state(): object { return { on: this.on, left: this.news?.left ?? null, mine: this.mine?.p.id ?? null, wood: this.wood?.how ?? null, wet: this.scene?.wet ?? 0, built: !!this.scene, clock: U.uTime.value }; }
}
