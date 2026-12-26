// Making things, from the first grey word to the piece standing in town.
import { Vector3 } from 'three';
import { fitted } from '../../shared/hand.ts';
import { tooBig } from '../../shared/small.ts';
import { ByHand } from './by-hand.ts';
import type { Game } from './game.ts';
import type { Interest } from './interest.ts';
import type { Shot } from '../play/eye.ts';
import type { ComposeKind } from '../ui/contract.ts';
import { lines } from './lines.ts';
import { HAND, MAKERS, TOGETHER, WISHES } from '../ui/words.ts';
import { OFFER, RECIPE, mended } from '../ui/agent-words.ts';
import { copy } from '../ui/dom.ts';
import { recipeAgain } from '../../shared/recipe.ts';
import type { Fix } from '../../shared/mend.ts';
import { ideasLeft, themeCalled } from '../../shared/together.ts';
import { U } from '../engine/uniforms.ts';
import { buildThing } from '../make/build.ts';
import { lookUp } from '../make/book.ts';
import { STARTERS } from '../../shared/sketch-starters.ts';
import type { Sketch } from '../../shared/sketch.ts';
import { readThing } from '../../shared/thing.ts';
import type { Hears, Thing } from '../../shared/thing.ts';
import { onRoad, SPOTS } from '../../shared/plan.ts';
import { GRAVITY, PACE, stumpAt } from '../../shared/pond.ts';
import type { Wave } from '../../shared/pond.ts';
import type { Offer, TownThing } from '../../shared/protocol.ts';

type View = ReturnType<typeof buildThing>;
export interface Place { at: Vector3; yaw: number; size: number; spot: string | null; asks: string }
interface Draft { kind: 'thing' | 'hat'; words: string; sketch: Sketch | null; thing: Thing; seed: number; view: View; from?: string; /** An AI's suggestion, still waiting for a yes or a no. */ offer?: Offer; /** You changed it, so it is yours now. */ mine?: boolean; /** It came by hand from a chat AI. */ pasted?: boolean; /** What to say about it. */ note?: string }

const HAT: Place = { at: new Vector3(0, 2.1, -7), yaw: 0, size: 0.55, spot: null, asks: '' };
const TALK = ['what would you change here?', 'how does this work?', 'pick a gap and make me a log for it', 'make a hat for old plonk that glows at night', 'tell me the oddest thing you can see'];
const placeOf = (id: string): Place | null => { const s = SPOTS.find((x) => x.id === id); return s ? { at: new Vector3(...s.at), yaw: s.yaw, size: s.size, spot: s.id, asks: s.asks } : null; };

export class Making {
  /** The composer is open or something is being looked at. */
  active = false;
  /** Waiting for a person's own agent to answer. */
  waiting = false;
  /** The composer is a line to their agent, not something being made. */
  private talking = false;
  hatName: string | null = null;
  hatTag: string | undefined;
  hatId: string | null = null;
  private place: Place = HAT;
  private draft: Draft | null = null;
  private changing: TownThing | null = null;
  private readonly views = new Map<string, { view: View; thing: TownThing; near: boolean; dark: boolean }>();
  private hatView: View | null = null;
  private hatFly: { vel: Vector3; spin: Vector3; time: number } | null = null;
  private throws = 0;
  private beat = 0;
  private readonly game: Game;
  constructor(game: Game) { this.game = game; }

  // ---- what stands in town ----------------------------------------------------------------------------------------

  /** Things still to be put together. A town full of heavy ones would otherwise hold everybody's first ride up. */
  private coming: TownThing[] = [];
  setThings(list: TownThing[]): void {
    if (!this.game.town.built) return;
    const keep = new Set(list.map((t) => t.id));
    for (const [id, v] of this.views) if (!keep.has(id)) { this.takeDown(v.view); this.views.delete(id); }
    // The same thing may have been let in, or changed hands, since it went up.
    for (const t of list) { const v = this.views.get(t.id); if (v) v.thing = t; }
    const me = this.game.me.at, far = (t: TownThing) => placeOf(t.spot)!.at.distanceToSquared(me);
    this.coming = list.filter((t) => placeOf(t.spot) && !this.views.has(t.id)).sort((a, b) => far(a) - far(b));
    // One new thing is there at once. A whole town of them comes a little at a time, the nearest first.
    if (this.coming.length === 1) this.raise(0);
  }
  private raise(ms: number): void {
    for (const until = performance.now() + ms; this.coming.length;) {
      const t = this.coming.shift()!;
      this.views.set(t.id, { view: this.stand(t.thing, placeOf(t.spot)!), thing: t, near: false, dark: false });
      if (performance.now() >= until) return;
    }
  }
  private stand(thing: Thing, place: Place, ghost = false): View {
    const view = buildThing(thing, { ghost });
    view.group.position.copy(place.at);
    if (place.spot && onRoad(place.spot)) view.group.position.y = place.at.y;
    else if (!place.spot || !SPOTS.find((s) => s.id === place.spot)?.hangs) view.group.position.y = this.game.town.walk.floor(place.at.x, place.at.z, place.at.y + 0.4).y;
    else view.group.position.y -= view.height;
    view.group.rotation.y = place.yaw;
    view.onSpit = (at, way) => this.game.town.pond.spray.burst(at, { kind: 'drips', size: 0.6, dir: [way.x, way.z] });
    this.game.stage.lamps.push(...view.lamps);
    view.onNote = (midi, beat) => this.game.ears.log(midi, this.game.p3(view.group.position), 0.55, Math.max(0, (beat - this.beat) * 0.6));
    this.game.stage.scene.add(view.group);
    return view;
  }

  private takeDown(view: View): void { view.group.removeFromParent(); for (const l of view.lamps) { const i = this.game.stage.lamps.indexOf(l); if (i >= 0) this.game.stage.lamps.splice(i, 1); } view.dispose(); }

  /** The town can say what he wears before he has been carved. Then it waits until he stands there. */
  private hatAhead: TownThing | null = null;
  hatAtLast(): void { if (this.hatAhead) this.setHat(this.hatAhead); }
  setHat(hat: TownThing | null): void {
    this.hatAhead = this.game.town.plonk ? null : hat;
    if (!this.game.town.plonk) return;
    this.hatView?.group.removeFromParent(); this.hatView?.dispose(); this.hatView = null;
    this.hatName = hat?.thing.name ?? null; this.hatId = hat?.id ?? null;
    this.throws = 0; this.hatTag = undefined;
    if (!hat) return;
    this.hatView = buildThing(hat.thing);
    this.game.town.plonk.crown.add(this.hatView.group);
  }
  /** The hat always leaves separately. */
  tossHat(): void {
    const v = this.hatView;
    if (!v || this.hatFly) return;
    this.throws++; this.hatTag = `Thrown ${this.throws} ${this.throws === 1 ? 'time' : 'times'} while you watched.`;
    this.game.stage.scene.attach(v.group);
    this.hatFly = { vel: new Vector3(1.4 + Math.random(), 11, -0.4), spin: new Vector3(4, 7, 3), time: 0 };
  }

  hear(on: Hears, at: Vector3): void {
    for (const { view } of this.views.values()) { const d = view.group.position.distanceTo(at); if (d < 14) view.hear(on, this.beat + d / PACE / 2); }
  }
  wave(w: Wave): void {
    const [x, z] = stumpAt(w.from);
    for (const { view } of this.views.values()) view.hear('wave', w.at + Math.min(8, Math.hypot(view.group.position.x - x, view.group.position.z - z) / PACE), w.q);
    this.hatView?.hear('wave', w.at + 7, w.q);
  }

  tick(dt: number, beat: number): void {
    this.beat = beat;
    if (this.coming.length) this.raise(6);
    this.nextIdea(dt);
    const { me } = this.game, dark = U.uNight.value > 0.6;
    for (const v of this.views.values()) {
      v.view.update(dt, beat);
      const near = v.view.group.position.distanceTo(me.at) < 2.6 + v.view.radius * 0.5;
      if (near && !v.near) v.view.hear('near', beat);
      if (dark && !v.dark) v.view.hear('night', beat);
      v.near = near; v.dark = dark;
    }
    if (this.draft && this.chalk < 1) { this.chalk = Math.min(1, this.chalk + dt * 0.75); this.draft.view.fill(Math.max(0, this.chalk * 1.35 - 0.35)); }
    this.draft?.view.update(dt, beat); this.hand?.tick(dt, beat);
    this.hatView?.update(dt, beat);
    const fly = this.hatFly, hat = this.hatView;
    if (fly && hat) {
      fly.time += dt; fly.vel.y -= GRAVITY * 0.8 * dt;
      hat.group.position.addScaledVector(fly.vel, dt);
      hat.group.rotation.x += fly.spin.x * dt; hat.group.rotation.y += fly.spin.y * dt;
      if (hat.group.position.y < 0.7) { hat.group.position.y = 0.72; fly.vel.multiplyScalar(0); fly.spin.multiplyScalar(0.9); }
      if (fly.time > 9) { this.hatFly = null; this.game.town.plonk.crown.add(hat.group); hat.group.position.set(0, 0, 0); hat.group.rotation.set(0, 0, 0); hat.group.scale.setScalar(1); }
    }
  }

  // ---- open spots and what people put in them -----------------------------------------------------------------------

  interests(): Interest[] {
    const { game } = this, out: Interest[] = [], turn = game.makers.card();
    // While somebody looks at what they have just made, nothing stands in front of it.
    if (game.makers.busy) return turn ? [turn] : [];
    for (const s of SPOTS) {
      if (this.coming.some((t) => t.spot === s.id)) continue;
      const held = [...this.views.values()].find((v) => v.thing.spot === s.id), at = new Vector3(...s.at);
      if (!held && onRoad(s.id)) { out.push({ id: `spot-${s.id}`, kind: 'spot', at, r: 2.7, text: MAKERS.freeStump, small: MAKERS.freeSmall, choices: [{ id: 'make', label: MAKERS.make }, { id: 'agent', label: MAKERS.withAi }], pick: (c) => { game.dismiss(); if (c === 'agent') game.open('agent'); else this.start('thing', '', s.id); } }); continue; }
      if (!held) { out.push({ id: `spot-${s.id}`, kind: 'spot', at, r: 1.5 + s.size * 0.45, weight: -0.05, text: lines.spot.empty(s.asks), ...(this.theme ? { small: TOGETHER.now(this.theme.name) } : {}), choices: [{ id: 'make', label: lines.spot.make }, { id: 'leave', label: lines.spot.leave, quiet: true }], pick: (c) => (c === 'make' ? this.start('thing', '', s.id) : game.dismiss()) }); continue; }
      const t = held.thing, mine = t.by === game.myId;
      out.push({
        id: `thing-${t.id}`, kind: 'thing', at, r: 1.6 + s.size * 0.5, text: lines.thing.by(t.thing.name, mine, t.maker), small: t.state === 'waiting' && mine ? lines.thing.waiting : t.rings.length > 1 ? `${t.rings.length} makers so far.` : undefined,
        choices: [{ id: 'how', label: MAKERS.watch }, { id: 'change', label: lines.thing.change }, { id: 'poke', label: lines.thing.poke, quiet: true }, { id: 'copy', label: lines.thing.copy, quiet: true }, ...(mine ? [] : [{ id: 'report', label: lines.thing.report, quiet: true }])],
        pick: (c) => {
          if (c === 'poke') { held.view.hear('touch', this.beat); held.view.hear('wave', this.beat); game.ears.ui('yes'); }
          if (c === 'how') game.makers.watch(t.id);
          if (c === 'change') { this.changing = t; this.start('thing', '', s.id); }
          if (c === 'copy') game.ui.line(game.sailing.pack(t.thing) ? lines.thing.copied : lines.thing.noIsle, 6);
          if (c === 'report') { game.link.send({ t: 'report', id: t.id }); held.view.group.visible = false; game.ui.line(lines.thing.reported, 6); }
        },
      });
    }
    if (turn) out.push(turn);
    return out;
  }

  /** Everything that stands in town for everybody. */
  standing(): { view: View; thing: TownThing }[] { return [...this.views.values()].filter((v) => v.thing.state === 'shown' || v.thing.by === this.game.myId); }

  // ---- composing ----------------------------------------------------------------------------------------------------

  start(kind: ComposeKind, words = '', spot?: string): void {
    const { game } = this;
    if (kind === 'isle') { game.open('isle'); return; }
    if (kind === 'wish') { this.wish(spot ?? null); return; }
    if (kind === 'hat') { this.hat(words); return; }
    if (kind === 'tell') { this.talk(words); return; }
    if (kind !== 'thing') return;
    const place = spot ? placeOf(spot) : this.openSpot();
    if (!place) return;
    this.beginAt(place, words);
  }
  /** Make something at any place, for example on your own island. */
  beginAt(place: Place, words = ''): void {
    this.game.pulse.step('opened-making');
    this.place = place; this.active = true;
    this.compose('thing', this.changing ? lines.make.change : lines.make.title(place.asks), this.ideas('thing', place.asks), !this.changing && place.spot && this.theme ? TOGETHER.now(this.theme.name) : undefined);
    if (this.changing) this.look(this.changing.thing, 'thing', '', null);
    if (words) this.submit('thing', words);
  }
  hat(words = ''): void {
    this.game.pulse.step('opened-making');
    this.place = HAT; this.active = true;
    this.compose('hat', lines.make.hat, this.ideas('hat', ''));
    if (words) this.submit('hat', words);
  }
  wish(spot: string | null, draft = ''): void {
    this.active = true;
    this.place = { ...HAT, spot };
    this.compose('wish', lines.wish.title, ['a bridge that remembers who crossed it', 'somewhere to be alone with someone', 'a door that opens on the last note', 'something the lake would be jealous of'], undefined, undefined, false, draft);
  }
  /** A line to your own agent. It stays open, so the two of you can go back and forth. */
  talk(words = ''): void {
    const { game } = this;
    if (!game.hasAgent) { game.open('agent'); return; }
    // Something is standing there waiting for a yes or no. Talking must not answer for them.
    if (this.draft) return;
    this.changing = null; this.place = HAT; this.active = true;
    const name = game.agentName;
    this.compose('tell', lines.agent.talk(name), TALK, lines.agent.only(name));
    if (words) game.submit('tell', words);
  }
  /** Your agent went home, so there is nobody at the other end of the line. */
  hangUp(): void { if (this.talking) this.close(); }
  private openSpot(): Place | null { const s = this.emptySpot(); return s ? placeOf(s.id) : null; }
  /** The nearest spot in town where nothing stands. */
  emptySpot(): (typeof SPOTS)[number] | null {
    const taken = new Set([...this.coming.map((t) => t.spot), ...[...this.views.values()].map((v) => v.thing.spot)]), at = this.game.me.at;
    const s = SPOTS.filter((x) => !taken.has(x.id)).sort((a, b) => Math.hypot(a.at[0] - at.x, a.at[2] - at.z) - Math.hypot(b.at[0] - at.x, b.at[2] - at.z))[0];
    return s ?? null;
  }
  /** What the whole town is making, if this is the town and not an island or a browser playing alone. */
  private get theme() { return this.game.sailing.where ? null : themeCalled(this.game.contributions.data.together?.theme); }
  private ideas(kind: 'thing' | 'hat', asks: string): string[] {
    const lean = this.game.taste.beads()[0]?.id, all = STARTERS.filter((s) => s.kind === kind), fit = all.filter((s) => s.lean === lean);
    const pool = [...fit, ...all].filter((s, i, a) => a.indexOf(s) === i).map((s) => s.words);
    const from = Math.floor(Math.random() * 5);
    const ours = kind === 'thing' && this.place.spot && this.theme ? ideasLeft(this.theme, [...this.views.values()].map((v) => v.thing.thing)).slice(0, 4) : [];
    return [...ours, ...pool.filter((w) => !ours.includes(w)).slice(from, from + 8 - ours.length), ...(asks ? [asks] : [])];
  }
  private compose(kind: ComposeKind, title: string, ghosts: string[], note?: string, choices?: { id: string; label: string; quiet?: boolean }[], plain = false, draft = ''): void {
    this.talking = kind === 'tell';
    this.game.ui.button(null);
    this.game.ui.compose({ kind, title, ghosts, ...(draft ? { draft } : {}), more: (typed) => this.game.finish(kind, typed), note, choices, plain, shareWish: kind === 'wish' && this.game.link.state === 'live' && !this.game.friends ? WISHES.share : undefined });
  }

  submit(kind: ComposeKind, text: string, share = false): void {
    const { game } = this;
    if (kind === 'alter') { void this.altered(text); return; }
    if (kind === 'wish') { game.link.send({ t: 'wish', spot: this.place.spot, text, share }); game.ui.line(share ? lines.wish.shared : lines.wish.hung, 8); this.close(); return; }
    if (kind !== 'thing' && kind !== 'hat') return;
    lookUp((book) => this.sketched(kind, text, book?.sketch));
  }
  private sketched(kind: 'thing' | 'hat', text: string, sketch?: typeof import('../../shared/sketch.ts').sketch): void {
    const { game } = this;
    const seed = Math.floor(Math.random() * 1e9), found = sketch?.(text, { kind, size: this.place.size, seed }) ?? null;
    if (!found || found.missed.length) game.pulse.misses(found ? found.missed.join(' ') : text);
    if (!found) {
      if (this.draft) this.takeDown(this.draft.view);
      this.draft = null; this.words = text;
      this.compose(kind, text, this.ideas(kind, this.place.asks), lines.make.lost, [...(game.hasAgent ? [{ id: 'ask', label: lines.make.ask }] : []), { id: 'night', label: lines.make.night }]);
      return;
    }
    this.look(found.thing, kind, text, found, seed);
  }
  private words = '';
  /** Changed piece by piece, before it is kept. */
  private hand: ByHand | null = null;
  private byHand(): void {
    const { game } = this;
    this.hand ??= new ByHand(game, () => (this.draft && this.place !== HAT ? { thing: this.draft.thing, view: this.draft.view } : null), (thing) => {
      const d = this.draft; if (!d) return;
      this.takeDown(d.view); d.view = this.stand(thing, this.place, true); d.view.fill(1); this.chalk = 1;
      // What was changed by hand is theirs, whoever or whatever drew it first.
      d.thing = thing; d.sketch = null; d.mine = true; delete d.pasted;
    }, (c) => { this.game.ui.compose({ kind: 'thing', ghosts: [], plain: true, ...c }); });
    if (this.draft) { this.draft.view.fill(1); this.chalk = 1; }
    this.hand.start();
  }
  /** A sketch arrives as chalk and fills with colour from the ground up. */
  private chalk = 1;

  /** Stand a pale version in place and ask what they think. */
  private look(thing: Thing, kind: 'thing' | 'hat', words: string, found: Sketch | null, seed = 1, from: Pick<Draft, 'offer' | 'mine' | 'pasted' | 'note'> = {}): void {
    const { game } = this;
    this.altering = false;
    if (this.draft) this.takeDown(this.draft.view);
    const view = this.stand(thing, this.place, true);
    this.chalk = 0;
    view.fill(0);
    if (kind === 'hat') { view.group.removeFromParent(); game.town.plonk.crown.add(view.group); view.group.position.set(0, 0, 0); view.group.rotation.set(0, 0, 0); if (this.hatView) this.hatView.group.visible = false; }
    this.draft = { kind, words, sketch: found, thing, seed, view, ...from, ...(this.changing ? { from: this.changing.id } : {}) };
    const old = this.changing && this.views.get(this.changing.id);
    if (old) old.view.group.visible = false;
    for (const on of ['touch', 'wave'] as const) view.hear(on, this.beat + 0.5);
    game.ears.ui('ghost');
    if (from.offer || from.pasted) { this.judge(); return; }
    const note = found?.missed.length ? lines.make.missed(found.missed) : found ? lines.make.sketch : undefined;
    this.offerKeep(this.draft, note);
  }
  /** It stands there. Keep it, or go on with it. */
  private offerKeep(d: Draft, note?: string): void {
    const { game } = this, { kind, words, thing, sketch: found } = d;
    this.compose(kind, words || thing.name, this.ideas(kind, this.place.asks), note, [
      { id: 'keep', label: lines.make.keep },
      ...(kind === 'thing' ? [{ id: 'hand', label: HAND.start }] : []),
      ...(found ? [{ id: 'another', label: lines.make.another }] : []),
      { id: 'bigger', label: lines.make.bigger, quiet: true }, { id: 'wonkier', label: lines.make.wonkier, quiet: true }, { id: 'glow', label: lines.make.glow, quiet: true },
      ...(game.hasAgent ? [{ id: 'ask', label: lines.make.ask }] : []),
      ...(words ? [{ id: 'night', label: lines.make.night, quiet: true }] : []),
      { id: 'drop', label: lines.make.drop, quiet: true },
    ]);
  }

  choose(kind: ComposeKind, choice: string): void {
    const { game } = this, d = this.draft;
    if (choice === 'hand') { this.byHand(); return; }
    if (choice === 'hand-done') {
      this.hand?.stop();
      if (!d) return;
      // A piece that sticks out makes the whole a little too wide. Then all of it gets a little smaller, and nobody has to start again.
      const { spot } = this.place, fits = spot ? fitted(d.thing, (t) => tooBig(t, spot)) : d.thing;
      if (fits !== d.thing) { this.takeDown(d.view); d.thing = fits; d.view = this.stand(fits, this.place, true); d.view.fill(1); }
      this.offerKeep(d); return;
    }
    if (this.hand?.choose(choice)) return;
    if (choice === 'no') { this.refuse(); return; }
    if (choice === 'alter') { this.alter(); return; }
    if (choice === 'judge') { this.judge(); return; }
    if (choice === 'drop') { this.close(); return; }
    if (choice === 'night') { const text = d?.words || this.words, spot = this.place.spot; this.close(); if (text) this.wish(spot, text); return; }
    if (choice === 'ask') { this.waiting = true; game.tell(d?.words || this.words || 'What would you put here?'); game.ui.line(lines.make.asked, 6); return; }
    if (!d) return;
    if (choice === 'keep') {
      const { offer } = d;
      if (game.link.state === 'lost') { game.ui.line(lines.thing.away, 7); return; }
      // What you changed is not what they suggested. Then it goes up as your own, and the suggestion is answered with a no.
      if (offer) { delete d.offer; if (!d.mine && this.place.spot) game.placed(); game.answerOffer(!d.mine, offer.id); if (!d.mine) return; }
      if (kind === 'hat') game.link.send({ t: 'plonk-hat', thing: d.thing });
      else if (this.place.spot) game.placed(), game.link.send({ t: 'thing', spot: this.place.spot, thing: d.thing, ...(d.from ? { from: d.from } : {}), how: d.pasted ? 'ai' : d.sketch ? 'words' : 'hands' });
      else { game.sailing.keepThing(d.thing, this.place); this.finish(); }
      return;
    }
    const seed = d.seed + 1;
    lookUp((book) => {
    if (!book || this.draft !== d) return;
    const next = choice === 'another' && d.sketch ? book.vary(d.sketch, seed) : { thing: book.tweak(d.thing, choice === 'bigger' ? 'bigger' : choice === 'wonkier' ? 'wonkier' : 'add glow'), got: d.sketch?.got ?? [], missed: d.sketch?.missed ?? [] };
    if (next) this.look(next.thing, d.kind, d.words, next, seed, d.offer || d.pasted ? { offer: d.offer, pasted: d.pasted, mine: true } : {});
    });
  }


  // ---- what an AI suggests ------------------------------------------------------------------------------------------

  /** Suggestions nobody has answered yet. `held`: they have seen it and put it aside, so it does not come back by itself. */
  private later: { offer: Offer; held: boolean }[] = [];
  private quietFor = 0;
  private altering = false;
  /** Their own sketch, while they look at what their AI made of it. */
  private aside: { place: Place; kind: 'thing' | 'hat'; words: string; found: Sketch | null; thing: Thing; seed: number; changing: TownThing | null } | null = null;
  /** How many wait, besides the one they are looking at. */
  get ideasWaiting(): number { return this.later.length; }
  /** Its AI has gone, and every suggestion with it. */
  forget(): void { this.later = []; if (this.draft?.offer) this.finish(); }

  offered(o: Offer, back = false): void {
    if (this.later.some((q) => q.offer.id === o.id) || this.draft?.offer?.id === o.id || this.game.asksAbout(o.id)) return;
    this.later.push({ offer: o, held: false });
    if (!back && !this.mayShow(o)) {
      const { game } = this, elsewhere = o.what === 'isle' && !game.sailing.standsOn(o.island);
      game.ears.companion(game.p3(game.light.group.position), 'glad');
      game.ui.line(elsewhere ? OFFER.isleWaits(game.agentName, game.sailing.called(o.island)) : OFFER.waits(game.agentName, this.later.length), 8);
    } else this.quietFor = 1;
    this.waiting = this.waiting && !!this.draft;
    this.game.bringing.tell();
  }
  /** Taken back by its AI, or it had to make room. An outline that is being looked at stays, and is then simply theirs. */
  offerGone(id: string): void {
    this.later = this.later.filter((q) => q.offer.id !== id);
    if (this.draft?.offer?.id === id) { delete this.draft.offer; this.draft.mine = true; this.draft.pasted = true; this.orphan = true; }
    this.game.bringing.tell();
  }
  private orphan = false;
  private putAside(offer: Offer): void { if (!this.later.some((q) => q.offer.id === offer.id)) this.later.push({ offer, held: true }); this.game.bringing.tell(); }
  /** Put aside from somewhere else: a question about an island that was left open. */
  asideFor(offer: Offer): void { this.putAside(offer); }

  /** Is there room on the screen for it now? Never in the middle of something, but a talk with that very AI is the right moment. */
  private mayShow(o: Offer): boolean {
    const { game } = this;
    if ((game.phase !== 'town' && game.phase !== 'isle') || game.hands || game.askingNow || game.bringing.arriving) return false;
    if (game.panelOpen && game.panelOpen !== 'agent') return false;
    if (this.active && !this.talking && !this.waiting && !this.orphan) return false;
    return o.what !== 'isle' || game.sailing.standsOn(o.island);
  }
  private nextIdea(dt: number): void {
    if (!this.later.some((q) => !q.held)) return;
    const n = this.later.findIndex((q) => !q.held && this.mayShow(q.offer));
    this.quietFor = n < 0 ? 0 : this.quietFor + dt;
    if (n >= 0 && this.quietFor > 0.9) this.showIdea(n);
  }
  /** They asked for it: the first one that can be seen from here, or the way to it. */
  see(): void {
    const n = this.later.findIndex((q) => this.mayShow(q.offer)), o = this.later[n < 0 ? 0 : n];
    if (!o) return;
    if (n >= 0) { this.showIdea(n); return; }
    o.held = false;
    if (o.offer.what === 'isle' && o.offer.island) void this.game.sailing.sail(o.offer.island);
  }
  private showIdea(n: number): void {
    const { game } = this, [{ offer: o } = { offer: null }] = this.later.splice(n, 1);
    if (!o) return;
    if (game.panelOpen) game.open(null);
    if (this.talking) this.finish();
    if (this.draft && !this.draft.offer && !this.orphan) { const d = this.draft; this.aside = { place: this.place, kind: d.kind, words: d.words, found: d.sketch, thing: d.thing, seed: d.seed, changing: this.changing }; }
    this.waiting = false; this.orphan = false; this.changing = null;
    game.ui.line('');
    game.bringing.tell();
    if (o.what === 'log') {
      game.lightTalk(o.why);
      game.putQuestion({ id: `offer${o.id}`, kind: 'gap', at: game.me.at, r: 60, text: OFFER.log(game.agentName, (o.slot ?? 0) + 1), small: o.why, choices: [{ id: 'keep', label: OFFER.keep }, { id: 'no', label: OFFER.no, quiet: true }], pick: (c) => { if (c === 'back') this.putAside(o); else game.answerOffer(c === 'keep', o.id); } });
      return;
    }
    if (o.what === 'isle') { game.sailing.offered(o); return; }
    if (!o.thing) { game.answerOffer(false, o.id); return; }
    this.place = o.what === 'hat' ? HAT : (o.spot ? placeOf(o.spot) : null) ?? this.openSpot() ?? HAT;
    // Something may stand there already, and this carries on with it.
    this.changing = o.what === 'thing' ? game.things.find((t) => t.spot === o.spot) ?? null : null;
    this.active = true;
    game.ears.companion(game.p3(game.light.group.position), 'glad');
    this.look(o.thing, o.what === 'hat' ? 'hat' : 'thing', '', null, 1, { offer: o, note: o.why });
  }
  /** Something a chat AI wrote, brought here by hand. */
  pasted(thing: Thing, did: readonly Fix[], why: readonly string[], spot: string | null): void {
    this.changing = null;
    if (this.game.phase === 'isle' && thing.kind === 'thing') this.place = this.game.sailing.ahead();
    else this.place = thing.kind === 'hat' ? HAT : (spot ? placeOf(spot) : null) ?? this.openSpot() ?? HAT;
    this.active = true;
    this.look(thing, thing.kind, '', null, 1, { pasted: true, note: [mended(did), why.length ? OFFER.held : ''].filter(Boolean).join(' ') });
  }
  /** An outline and three answers. Nothing to type, and nothing else to choose from. */
  private judge(): void {
    const d = this.draft;
    if (!d) return;
    this.altering = false;
    const title = d.offer ? OFFER.by(this.game.agentName, d.thing.name) : OFFER.pasted(d.thing.name);
    this.compose(d.kind, title, [], d.note || undefined, [{ id: 'keep', label: OFFER.keep }, { id: 'alter', label: OFFER.change }, { id: 'no', label: OFFER.no }], true);
  }
  private refuse(): void {
    const d = this.draft, back = this.aside;
    this.aside = null;
    if (d?.offer) this.game.answerOffer(false, d.offer.id);
    this.showOld();
    this.finish();
    // What they were making themselves is still there.
    if (back) { this.place = back.place; this.changing = back.changing; this.active = true; this.look(back.thing, back.kind, back.words, back.found, back.seed); }
  }
  private alter(): void {
    const d = this.draft;
    if (!d) return;
    this.altering = true;
    this.compose('alter', OFFER.ask, RECIPE.changeGhosts, undefined, [{ id: 'bigger', label: OFFER.bigger, quiet: true }, { id: 'wonkier', label: OFFER.wonkier, quiet: true }, { id: 'glow', label: OFFER.glow, quiet: true }, { id: 'judge', label: OFFER.back, quiet: true }]);
  }
  private async altered(text: string): Promise<void> {
    const { game } = this, d = this.draft;
    if (!d) return;
    if (d.offer) {
      const { offer } = d;
      this.putAside(offer); this.showOld(); this.finish();
      game.tell(OFFER.changeWords(offer.thing?.name ?? '', text, offer.id), true);
      game.ui.line(game.bringing.writeTo ? OFFER.askedChat(game.bringing.writeTo) : OFFER.asked(game.agentName), 9);
      return;
    }
    // By hand again: the change is copied, they take it to the same chat, and bring the answer back here.
    const ok = await copy(recipeAgain(d.thing, text));
    this.showOld(); this.finish();
    game.ui.bring.borrow(ok ? RECIPE.changed : ''); game.open('agent');
  }
  private showOld(): void { const old = this.changing && this.views.get(this.changing.id); if (old) old.view.group.visible = true; }

  kept(what: string, id: string): void {
    if (!this.active) return;
    const { game } = this, waits = game.things.some((t) => t.id === id && t.state === 'waiting');
    const mine = what === 'thing' && this.place.spot ? game.things.find((t) => t.id === id) : null;
    game.ears.ui('yes'); if (!mine) game.ui.line(waits ? lines.thing.waits : lines.thing.kept, 7); game.done('made');
    // Stay for a moment to see him wear it.
    if (what === 'plonk-hat') game.look([1.5, 2.6, -3.9], [0, 1.75, -7], 2);
    else if (this.place.spot && this.shot) game.look(game.p3(this.shot.at), game.p3(this.shot.to), 4.5);
    this.finish();
    if (mine) game.makers.kept(mine, waits);
  }
  refused(what: string): void { if (what === 'thing' || what === 'plonk-hat') { this.showOld(); if (this.draft && !this.draft.offer && !this.draft.words && !this.draft.sketch) this.draft.mine = this.draft.pasted = true; } }

  close(): void {
    const old = this.changing && this.views.get(this.changing.id);
    if (old) old.view.group.visible = true;
    // Putting the paper away is not a no. What their AI made goes on waiting.
    if (this.draft?.offer) this.putAside(this.draft.offer);
    this.finish();
  }
  private finish(): void {
    this.hand?.stop();
    if (this.draft) this.takeDown(this.draft.view);
    this.draft = null; this.changing = null; this.active = false; this.waiting = false; this.talking = false; this.altering = false;
    if (this.hatView) this.hatView.group.visible = true;
    this.game.ui.compose(null);
    this.quietFor = 0;
  }

  get shot(): Shot | null {
    if (!this.active || (!this.draft && this.place === HAT)) return this.active && this.place === HAT && this.draft ? null : this.hatShot();
    if (this.place === HAT) return this.hatShot();
    const p = this.place, r = Math.max(1.1, p.size), f = new Vector3(Math.sin(p.yaw + 0.35), 0, Math.cos(p.yaw + 0.35)), tall = innerWidth < innerHeight;
    // Leave the lower third for the words.
    return { at: p.at.clone().addScaledVector(f, r * (tall ? 3.4 : 2.3) + 1.6).add(new Vector3(0, r * 0.9 + 0.9, 0)), to: p.at.clone().add(new Vector3(0, r * (tall ? 0.05 : 0.18), 0)), hold: 3.5 };
  }
  private hatShot(): Shot | null { return this.active && this.place === HAT && this.draft?.kind === 'hat' ? { at: new Vector3(1.5, 2.6, -3.9), to: new Vector3(0, 1.75, -7), hold: 3.5 } : null; }
}
