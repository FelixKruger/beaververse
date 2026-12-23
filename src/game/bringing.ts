// Your own AI, as the game sees it: who is at the door, the moment it arrives, what to say to it, and a page that falls asleep while you talk to it elsewhere.
import { Vector3 } from 'three';
import type { Game } from './game.ts';
import { aiCalled } from '../../shared/ais.ts';
import { FAR_PLACES } from '../../shared/far-places.ts';
import { PLACES, SPOTS } from '../../shared/plan.ts';
import { POND } from '../../shared/pond.ts';
import type { AgentNews } from '../../shared/protocol.ts';
import { readAnswer } from '../../shared/mend.ts';
import { zoneAt } from '../../shared/wilds.ts';
import { currentTown } from '../net/town.ts';
import type { Shot } from '../play/eye.ts';
import { SPARK, Spark } from '../play/spark.ts';
import { FIRST, LIGHT, OFFER, RECIPE } from '../ui/agent-words.ts';
import type { AgentBench, AgentCard } from '../ui/contract.ts';

const TOWN_LIGHT = { wings: 4, hue: 42, beat: 4, live: false };

export class Bringing {
  card: AgentCard = { state: 'none', meet: false, friends: false, alone: false, address: currentTown() ?? location.origin, first: [], bench: { kind: 'hat', spot: null, where: '', size: 0.9 } };
  private readonly game: Game;
  /** The first thing the town tells a page that has just loaded is how things stand, not something that happened. */
  private told = false;
  private look: { wings: number; hue: number; beat: number } | null = null;
  private due = false;
  private spark: Spark | null = null;
  private landed = 0;
  /** Somebody knocks, or they were in the middle of the steps: the paper comes out as soon as there is ground to stand on. */
  private reopen = false;

  constructor(game: Game) {
    this.game = game;
    document.addEventListener('visibilitychange', () => {
      // Sit down before the page goes to sleep, so nobody finds a beaver frozen in the middle of a step.
      if (document.hidden && (this.card.state !== 'none' || this.card.door)) game.settleDown();
    });
  }
  get arriving(): boolean { return this.due || !!this.spark; }

  news(m: AgentNews): void {
    const { game, card } = this, was = card.state, first = !this.told, c = m.companion, here = m.state === 'here' || m.state === 'quiet';
    this.told = true;
    this.card = {
      ...card, state: m.state, code: m.code, invitation: m.invitation, left: m.left, remembered: m.remembered, listens: m.listens, door: m.door,
      ...(here && c ? { name: c.name, hue: c.hue, ai: m.ai } : here ? {} : { name: undefined, hue: undefined, ai: undefined }),
    };
    if (here && c) this.look = { wings: c.wings, hue: c.hue, beat: c.beat };
    const name = c?.name ?? '';
    if (m.door?.match && m.door.match !== card.door?.match) { game.ears.companion(game.p3(game.me.at), 'hello'); this.reopen = true; }
    // The page was loaded again in the middle of it. Straight back to where they were.
    if (first && (m.door || (m.code && !here))) { this.reopen = true; game.straightIn(); }
    if (m.state === 'here' && m.fresh) { this.due = true; game.ui.bring.arrived(); }
    if (here && !this.arriving && c) {
      // Opened again after a nap or a reload: nobody has to be asked, and nobody rides the flume twice.
      if (first || was === 'none' || was === 'invited' || was === 'knocking') { game.light.set({ ...this.look!, live: c.live }); game.light.group.visible = true; }
      else game.light.set({ ...this.look!, live: c.live });
      if (m.back) {
        game.straightIn();
        if (m.back.waiting) game.ui.line(OFFER.back2(name, m.back.waiting), 8);
        m.back.said.forEach((text, i) => setTimeout(() => game.lightTalk(text), 1200 + i * 6500));
      }
    }
    if (!here && (was === 'here' || was === 'quiet')) {
      this.due = false; this.end(); game.making.hangUp(); game.making.forget();
      game.light.set(TOWN_LIGHT); game.ears.companion(game.p3(game.me.at), 'bye');
      if (!m.door) game.ui.line(LIGHT.home, 5);
    }
    this.tell();
  }
  /** The lantern in the corner always knows, whether a paper is open or not. */
  tell(): void { this.game.tellUi(); }

  /** What only matters while the screen is open. */
  fresh(): AgentCard {
    const { game } = this;
    this.card = { ...this.card, alone: game.link?.state === 'alone', waiting: game.making?.ideasWaiting ?? 0, bench: this.bench(), first: this.first() };
    return this.card;
  }

  ask(what: string, text?: string): void {
    const { game } = this, { link } = game;
    if (what === 'remember') link.send({ t: 'agent-remember' });
    if (what === 'invite') link.send({ t: 'agent-invite' });
    if (what === 'mine') link.send({ t: 'agent-mine', yes: true });
    if (what === 'not-mine') link.send({ t: 'agent-mine', yes: false });
    if (what === 'home') link.send({ t: 'agent-home' });
    if (what === 'talk') { game.open(null); game.making.talk(); }
    if (what === 'say' && text) game.tell(text);
    if (what === 'see') { game.open(null); game.making.see(); }
    if (what === 'sketch') { game.open(null); game.making.start('thing'); }
    if (what === 'wish') { game.open(null); game.making.wish(null); }
    if (what === 'meet-on' || what === 'meet-off') { this.card = { ...this.card, meet: what === 'meet-on' }; link.send({ t: 'agent-allow', meet: this.card.meet }); this.tell(); }
  }
  /** Something a chat AI wrote, pasted by hand. */
  borrow(text: string, hat: boolean): { say: string; fix: string[] } | null {
    const b = this.bench(), kind = hat || b.kind === 'hat' ? 'hat' as const : 'thing' as const, spot = kind === 'thing' ? SPOTS.find((s) => s.id === b.spot) ?? null : null;
    const r = readAnswer(text, { kind, spot }, []);
    if (!r.ok) return { say: r.why === 'empty' ? RECIPE.empty : r.why === 'none' ? RECIPE.nothing : RECIPE.broken(r.say), fix: r.why === 'empty' ? [] : [r.why === 'none' ? 'There was no JSON with parts in it.' : r.say] };
    this.game.open(null);
    this.game.making.pasted(r.thing, r.did, r.why, spot?.id ?? null);
    return null;
  }

  // ---------------------------------------------------------------- where they are, for the words

  /** Where the next thing would go: in front of you on your own island, else the nearest empty spot in town, else on Old Plonk's head. */
  bench(): AgentBench {
    const { game } = this;
    if (game.phase === 'isle' && game.sailing.onMine) return { kind: 'isle', spot: null, where: '', size: 2 };
    const s = game.making?.emptySpot();
    return s ? { kind: 'spot', spot: s.id, where: FIRST.spots[s.id] ?? '', size: s.size, asks: s.asks, ...(s.hangs ? { hangs: true } : {}) } : { kind: 'hat', spot: null, where: '', size: 0.9 };
  }
  private first(): string[] {
    const { game } = this, { at } = game.me, b = this.bench();
    if (b.kind === 'isle') return [FIRST.isle, FIRST.look, FIRST.hat];
    const far = game.phase !== 'isle' && zoneAt(at.x, at.z) ? FAR_PLACES.map((p) => ({ p, d: Math.hypot(p.x - at.x, p.z - at.z) })).sort((q, r) => q.d - r.d)[0] : null;
    return [far && far.d < 60 ? FIRST.look : FIRST.build(b.where || 'in town'), far && far.d < 60 ? FIRST.build(b.where || 'in town') : FIRST.look, FIRST.hat];
  }
  /** Something true that is right here. Said by the town, never put into the AI's mouth. */
  private sees(): string | null {
    const { game } = this, { at } = game.me, near = (x: number, z: number) => Math.hypot(x - at.x, z - at.z);
    if (game.phase === 'isle') return game.sailing.onMine ? LIGHT.sees.isle : null;
    if (zoneAt(at.x, at.z)) { const p = FAR_PLACES.map((q) => ({ q, d: near(q.x, q.z) })).sort((a, b) => a.d - b.d)[0]!; return p.d < 40 ? `${p.q.name[0]!.toLowerCase()}${p.q.name.slice(1)}` : null; }
    const spot = game.making.emptySpot(), pond = near(0, 0) < POND.a + 9, fire = near(PLACES.fire.x, PLACES.fire.z) < 9;
    const place = pond ? LIGHT.sees.pond : fire ? LIGHT.sees.fire : null, empty = spot && near(spot.at[0], spot.at[2]) < 30 ? LIGHT.sees.spot(spot.asks) : null;
    return place && empty ? LIGHT.sees.and(place, empty) : place ?? empty;
  }

  // ---------------------------------------------------------------- the moment it arrives

  /** Called each frame before the light is drawn. True while the spark is on its way and the light is not there yet. */
  tick(dt: number, home: Vector3): boolean {
    const { game } = this;
    if (this.reopen && (game.phase === 'town' || game.phase === 'isle') && !game.hands) { this.reopen = false; if (game.panelOpen !== 'agent') game.open('agent'); }
    if (this.due && !this.spark && (game.phase === 'town' || game.phase === 'isle') && !game.me.inAir && !game.hands) {
      this.due = false;
      game.open(null); game.ui.line('');
      game.light.group.visible = false;
      this.spark = new Spark(game.me.at, this.look?.hue ?? 45, game.phase === 'town');
      game.stage.scene.add(this.spark.mesh);
      game.ears.companion(game.p3(this.spark.at), 'chirp');
    }
    const s = this.spark;
    if (!s) { if (this.landed && (this.landed -= dt) <= 0) { this.landed = 0; if (this.card.state === 'here' && !game.making.active && !game.busyWithPaper) game.open('agent'); } return false; }
    if (!s.tick(dt, game.me.at, home)) return true;
    this.end();
    game.light.group.visible = true;
    game.light.set({ ...TOWN_LIGHT, ...this.look }); game.light.group.position.copy(s.at); game.light.set({ ...TOWN_LIGHT, ...this.look, live: true });
    game.ears.companion(game.p3(s.at), 'glad'); game.ears.chord(0.35);
    game.done('light');
    game.ui.line(LIGHT.here(this.card.name ?? '', this.sees()), 9);
    this.landed = 2.6;
    return false;
  }
  private end(): void { this.spark?.dispose(); this.spark = null; }
  /** Look up from behind the beaver, so tree, spark and shoulder are all in the picture. */
  get shot(): Shot | null {
    const s = this.spark, { game } = this;
    if (!s || game.eye.steady) return null;
    const me = game.me.at, tall = innerWidth < innerHeight, to = s.at.clone().sub(me), away = Math.hypot(to.x, to.z), k = Math.min(1, away / 14), dir = new Vector3(to.x, 0, to.z).normalize();
    this.view ??= dir.clone();
    if (away > 3) this.view.lerp(dir, 0.05).normalize();
    return { at: me.clone().addScaledVector(this.view, -(tall ? 4.6 : 4)).add(new Vector3(0, 1.5, 0)), to: me.clone().add(new Vector3(0, 1.4, 0)).lerp(s.at, 0.2 + 0.35 * k), hold: 5, wide: 6 };
  }
  private view: Vector3 | null = null;
  static readonly seconds = SPARK.fall + SPARK.round;
  /** Where to write to it, when it is not sitting on an open line. */
  get writeTo(): string | null { return this.card.listens ? null : aiCalled(this.card.ai)?.name ?? this.card.name ?? null; }
}
