// The small stories of the valley, as one player sees and does them. The room decides; this file asks, shows, leads the way and lets things talk.
// It arrives after the town, together with the valley itself, so nobody waits for it at the gate.
import { Vector3 } from 'three';
import type { Object3D } from 'three';
import type { Game } from '../game/game.ts';
import type { Interest } from '../game/interest.ts';
import type { Shot } from '../play/eye.ts';
import type { GripLook } from '../ui/grip.ts';
import type { Tag } from '../ui/contract.ts';
import { Banner, Guide } from '../ui/banner.ts';
import type { Meter } from '../ui/banner.ts';
import { Journal } from '../ui/journal.ts';
import { ValleyMap } from '../ui/map.ts';
import type { MapData, Pin } from '../ui/map.ts';
import { FOLK, KNOWS, SECRETS, ZONES } from './people.ts';
import { BOOK_WORDS, MAP_WORDS, Q, SAYS } from './words.ts';
import { Aim, PropDraw, STANDS_FOR } from './props.ts';
import type { Drawn } from './props.ts';
import { BESIDE_BURT, bucket, Door, LOOSE_LOGS, SPRINGS_UP, SPRINGY, stands, Stands } from './scenery.ts';
import type { Air } from './scenery.ts';
import { Ending } from './ending.ts';
import { Trinkets } from './trinkets.ts';
import { buildThing } from '../make/build.ts';
import type { ThingView } from '../make/build.ts';
import { ACTS } from './acts.ts';
import type { Act } from './acts.ts';
import { VALLEY_WORDS, SPOT_WORDS } from '../game/valley-words.ts';
import { FAR_PLACES, SLINGS } from '../../shared/far-places.ts';
import { CROSSING, HATCH, PEOPLE } from '../../shared/far-solids.ts';
import { humOf } from '../../shared/log.ts';
import { groundHeight, inTown } from '../../shared/plan.ts';
import type { P3 } from '../../shared/plan.ts';
import { slopeOf } from '../../shared/slope.ts';
import { flight, gustAt, slapSpeed, slosh, swing, under, wayAt, wayLength } from '../../shared/props.ts';
import type { Mark, PropRule, PropView, Slosh, Under } from '../../shared/props.ts';
import { FIRES, LAMP, nameOfProp, ownRule, PROPS, ROOF_DOOR } from '../../shared/prop-list.ts';
import { aimOf, BEAT, blank, cluesIn, CLUES_NEEDED, gap, here, newLog, whereIs } from '../../shared/quest.ts';
import type { Quest, QuestLog, Step } from '../../shared/quest.ts';
import { BOOK, DAM_LOGS, lakeFill, openBook } from '../../shared/quest-room.ts';
import type { Oops, QuestAct, QuestNews, WorldView } from '../../shared/quest-room.ts';
import type { Mode, ToYou } from '../../shared/protocol.ts';
import { ROADS, ZONES as PARTS, zoneAt } from '../../shared/wilds.ts';
import type { ZoneId } from '../../shared/wilds.ts';

const touch = () => matchMedia('(pointer: coarse)').matches;
const P = (v: Vector3): P3 => [v.x, v.y, v.z];
const pick = <T>(list: readonly T[], n: number): T => list[((n % list.length) + list.length) % list.length]!;
interface Say { at: () => Vector3 | null; name: string; text: string; until: number; up: number }

export class QuestPlay {
  readonly g: Game;
  log: QuestLog = newLog();
  world: WorldView = { marks: {}, fires: [], lamp: null, knock: { beats: [0, 1, 3], name: 'Old Plonk' }, echo: { beats: [0, 1, 2, 3], name: '' }, door: 0, dam: [], lake: null };
  readonly props: PropDraw;
  readonly stands: Stands;
  private readonly door: Door;
  private readonly aimer = new Aim();
  private readonly banner = new Banner();
  readonly guide = new Guide();
  private readonly journal: Journal;
  private readonly map: ValleyMap;
  readonly trinkets: Trinkets;
  private readonly ending: Ending;
  readonly acts: Act[];
  private readonly under: Under;
  private ready = false;
  time = 0;
  /** How far I am with a step, and how far somebody near me is. */
  readonly n = new Map<string, number>();
  private readonly near = new Map<string, { who: string; s: number; n: number; at: number }>();
  private readonly says = new Map<string, Say>();
  private lines = 0;
  /** What I hold a tail at, and since when. */
  private aim: { id: string; t: number; way: Mark[]; until: number; good: boolean; at: number } | null = null;
  private watching: { id: string; until: number } | null = null;
  private stare: { shot: () => Shot; until: number } | null = null;
  seat: string | null = null;
  lying = false;
  private readonly slosh: Slosh = { swing: 0, level: 1 };
  private stepAt = 0;
  private stepKey = '';
  private lookAt = 0;
  private slow = 0;
  private known = new Set<string>();
  private boxed = false;
  private readonly bucket = bucket();
  private worn: Object3D | null = null;
  private wasAir = false;
  private lakeAt = 0;

  constructor(g: Game) {
    this.g = g;
    const { stage, town } = g, root = document.getElementById('ui')!;
    if (!document.querySelector('link[data-quests]')) { const l = document.createElement('link'); l.rel = 'stylesheet'; l.href = './quests.css'; l.dataset.quests = ''; document.head.append(l); }
    this.under = under(town.walk);
    this.props = new PropDraw(stage, (x, z, y) => town.walk.floor(x, z, y).y, (x, z) => slopeOf((a, b) => groundHeight(a, b), x, z, 1.1));
    const set = stands(() => town.wilds?.patches.group.getObjectByName('third-plank') ?? null);
    this.door = set.door; this.stands = new Stands(stage, set.stands);
    this.acts = ACTS.map((A) => new A(this));
    for (const a of this.acts) for (const s of a.stands?.() ?? []) this.stands.add(s);
    town.group.add(this.props.group, this.stands.group, this.aimer.group);
    root.append(this.banner.el, this.guide.el);
    this.trinkets = new Trinkets(g);
    this.ending = new Ending(this);
    this.journal = new Journal(() => this.pages(), (what, id) => this.bookDo(what, id), () => g.ui.redraw());
    this.map = new ValleyMap(() => this.chart(), (pin) => this.leadTo(pin));
    g.ui.sheet('journal', () => this.journal.view()); g.ui.sheet('map', () => this.map.open());
    town.wilds!.onEnter = (zone) => this.entered(zone);
    void this.fetchBook();
  }
  private async fetchBook(): Promise<void> {
    try { const r = await fetch('./quests.json'); for (const why of openBook((await r.json()) as unknown[])) console.warn('A quest was left out:', why); } catch (error) { console.warn('No quests today.', error); return; }
    // Somebody new, drawn in a file.
    for (const q of BOOK.values()) if (q.body) { const at = here(q.at); let view: ThingView | null = null; this.stands.add({ id: `body-${q.id}`, at, r: 60, build: () => { view = buildThing(q.body!); view.group.position.set(...at); return view.group; }, tick: (a) => { const near = Math.hypot(a.me.x - at[0], a.me.z - at[2]) < 4; view!.update(a.dt, a.now / BEAT); if (near) view!.hear('near', a.now / BEAT); view!.group.rotation.y = near ? Math.atan2(a.me.x - at[0], a.me.z - at[2]) : 0; } }); }
    this.ready = true; this.hello();
  }
  /** Said again after every welcome: the room knows nobody until they say that they can see. */
  hello(): void { if (this.ready) this.g.link.send({ t: 'quest', do: 'hello' }); }
  send(m: QuestAct): void { this.g.link.send({ t: 'quest', ...m }); }
  get now(): number { return this.g.link.now; }
  get me() { return this.g.me; }

  // ------------------------------------------------------------ news from the room

  hear(m: Extract<ToYou, { t: 'quest' }>): void {
    const news = m as QuestNews;
    switch (news.k) {
      case 'book': {
        this.log = news.log; this.props.clear(); for (const p of news.props) this.props.set(p);
        this.known = new Set(news.log.been); this.setWorld(news.world); this.trinkets.wear(this.log.wear); this.g.ui.redraw(); break;
      }
      case 'log': this.log = news.log; this.trinkets.wear(this.log.wear); this.g.ui.redraw(); break;
      case 'props': for (const p of news.props) this.prop(p); break;
      case 'world': this.setWorld(news.world); break;
      case 'now': this.happened(news); break;
      case 'also': this.near.set(news.id, { who: news.who, s: news.s, n: news.n, at: this.time }); break;
      case 'know': { const text = { shells: Q.shells, giant: Q.giant, drinking: Q.drinking }[news.id]; if (text) this.g.ui.line(text, 10); this.clue(); break; }
      case 'scene': this.scene(news.what, news.at, news.name); break;
      case 'oops': this.oops(news.what, news.id, news.who); break;
    }
  }
  private setWorld(w: WorldView): void {
    this.world = w;
    const { places } = this.g.town.wilds!;
    places.setDoor(this.g.town.walk, w.door > this.now); places.lit = !!w.lamp; places.mend(this.g.town.walk, w.dam.length / DAM_LOGS);
    this.lakeAt = 0;
  }
  private prop(v: PropView): void {
    const was = this.props.all.get(v.id)?.v, d = this.props.set(v), me = this.g.myId;
    if (v.gone || !d) { return; }
    const near = d.at.distanceTo(this.me.at) < 60, at = v.now.s === 'go' ? ([v.now.way[0]![1], v.now.way[0]![2], v.now.way[0]![3]] as P3) : P(d.at);
    if (near && was && v.now.s === 'go' && JSON.stringify(was.now) !== JSON.stringify(v.now)) {
      if (v.now.how === 'fly') { this.g.ears.thunk(at, 0.9); this.g.ears.voice(at, 'yelp'); this.speak(v.id, 'fly', 1.6); this.onHigh(v.id); }
      if (v.now.how === 'ride') { this.g.ears.voice(at, 'happy'); this.speak(v.id, 'ride', 3); }
      if (v.now.how === 'sling') this.g.ears.twang(at);
      if (v.now.how === 'back') this.speak(v.id, 'back', 2.4);
    }
    if (near && was?.now.s === 'go' && v.now.s === 'rest') { const e = P(new Vector3(...v.now.at)); if (v.inside) { this.g.ears.log(62, e, 0.8); this.g.ears.log(69, e, 0.7, 0.12); this.speak(v.id, 'inside', 3.2, new Vector3(150, 22.4, 187.6)); } else if (was.now.how === 'fly') { this.g.ears.heap(e); this.speak(v.id, 'land', 3); this.g.feet.flurry.puff(...e, 'leaves', 0.8); } }
    if (was && was.now.s !== 'held' && v.now.s === 'held' && v.now.by === me) this.speak(v.id, 'take', 3.4);
    if (was?.now.s === 'held' && was.now.by === me && v.now.s === 'rest') this.speak(v.id, 'put', 3);
    if (this.seat === v.id && !v.riders.includes(me)) this.unseat(was?.now.s === 'go');
    if (!this.seat && v.riders.includes(me)) { this.seat = v.id; this.me.state = 'held'; this.me.sitting = false; }
  }

  private happened(m: Extract<QuestNews, { k: 'now' }>): void {
    const q = BOOK.get(m.id);
    if (!q) return;
    const { ui, ears, link } = this.g, at = P(this.me.at);
    this.stepAt = this.time;
    if (m.say === 'open') { this.n.set(q.id, m.n ?? 0); ears.ui('yes'); ui.line(Q.opened(q.name), 5); }
    if (m.say === 'aside') this.g.cues.at(link.beat + 9, () => ui.line(Q.aside(q.name), 6));
    if (m.say === 'n') {
      const was = this.n.get(q.id) ?? 0; this.n.set(q.id, m.n ?? 0);
      const step = q.steps[m.s];
      if (step?.do === 'hush' && step.folk) { this.secret(m.n ?? 0); return; }
      if ((m.n ?? 0) > was && step?.do !== 'hush' && step?.do !== 'pose') ears.log(57 + Math.floor(m.n ?? 0) * 2, at, 0.3);
    }
    if (m.say === 'missed') { this.n.set(q.id, 0); this.asWho(q, pick(q.missed, m.miss === 'second' ? 1 : m.miss === 'third' ? 2 : 0)); ears.voice(at, 'huh'); if (q.id === 'worst-singer' && this.g.hands) this.stepAt = this.time; }
    if (m.say === 'nearly') this.asWho(q, q.almost);
    if (m.say === 'step' || m.say === 'done') {
      this.n.set(q.id, 0); this.near.delete(q.id);
      for (const [i, note] of [62, 66, 69, ...(m.say === 'done' ? [74, 78] : [])].entries()) ears.log(note, at, 0.55, i * 0.11);
      if (m.with) this.g.cues.at(link.beat + 2, () => ui.line(Q.helped(m.with!), 5));
      this.g.town.wilds!.places.moods.set(q.who ?? '', 'pleased'); setTimeout(() => this.g.town.wilds?.places.moods.delete(q.who ?? ''), 9000);
    }
    if (q.id === 'worst-singer' && !m.with && this.g.log && (m.say === 'done' || m.say === 'step' || (m.say === 'n' && (m.n ?? 0) > 0))) this.g.dropLog();
    for (const a of this.acts) a.happened?.(q, m);
    if (m.say === 'step') this.stepped(q, m.s);
    if (m.say === 'done') this.finished(q);
  }
  /** Said by whoever asked, if they are near enough to be heard. */
  asWho(q: Quest, text: string): void {
    if (q.body && !q.who) { const at = new Vector3(...here(q.at)); if (at.distanceTo(this.me.at) < 16) { this.say(`who-${q.id}`, () => at, q.body.name, text, 5.5, 1.6); return; } }
    const p = q.who ? this.body(q.who) : null; if (p && p.distanceTo(this.me.at) < 16) this.say(`who-${q.who}`, () => p, FOLK[q.who!]?.name ?? '', text, 5.5, 1.9); else this.g.ui.line(text, 6); }
  private body(who: string): Vector3 | null { for (const a of this.acts) { const at = a.where?.(who); if (at) return at; } const prop = Object.entries(STANDS_FOR).find(([, w]) => w === who)?.[0], d = prop ? this.props.all.get(prop) : null; return d ? d.at : PEOPLE[who] ? new Vector3(...PEOPLE[who]) : null; }
  private stepped(q: Quest, s: number): void {
    const { me } = this;
    if (q.id === 'hill-jetty' && s === 1) this.lookTo(new Vector3(182, 15.6, 253.5), 9, -6);
    if (q.id === 'door-in-the-bridge' && s === 1) this.lookTo(new Vector3(13.4, 0.4, 188.4), 3, 0);
    if (q.id === 'the-sofa' && s === 1) this.speak('the-sofa', 'top', 4);
    if (q.id === 'boat-in-the-tree' && s === 1) { this.send({ do: 'put' }); this.g.cues.at(this.g.link.beat + 1, () => me.sitting = false); }
  }
  private finished(q: Quest): void {
    const { ui, cues, link } = this.g, b = link.beat;
    this.asWho(q, q.done); ui.line(q.done, 8);
    this.stepAt = -99;
    this.lying = false;
    this.g.dismissed.set(`ask-${q.id}`, this.g.clock + 180);
    cues.at(b + 13, () => { ui.line(Q.got(q.gives.souvenir.name), 6); this.g.ears.ui('yes'); });
    if (q.gives.know && KNOWS[q.gives.know]) cues.at(b + 22, () => this.clue());
    if (q.id === 'door-in-the-bridge') cues.at(b + 1, () => { if (this.me.at.y < 0.6) { this.me.hop(12.5); this.g.ears.voice(P(this.me.at), 'yelp'); } });
    if (q.id === 'fish-and-stars') this.lookTo(new Vector3(this.me.at.x - 40, this.me.at.y + 46, this.me.at.z - 60), 9, -4);
    if (q.id === 'one-match') this.lookTo(new Vector3(...LAMP).add(new Vector3(0, 6, 0)), 7, 6);
    if (q.id === 'tooth-marks') this.stare = null;
  }
  private clue(): void { this.g.ui.line(cluesIn(this.log) >= CLUES_NEEDED && !this.log.done['ear-to-the-tree'] ? Q.enough : Q.clue, 7); this.g.ears.companion(P(this.g.light.group.position), 'glad'); }
  private secret(who: number): void {
    const f = this.g.folk.bodies[who]?.group.position;
    SECRETS[who]?.forEach((text, i) => this.g.cues.at(this.g.link.beat + 0.5 + i * 8, () => this.say(`folk-${who}`, () => f ?? null, ['Wick', 'Peg', 'Muddle', 'Pip', 'Pip too', 'Tansy'][who]!, text, 5.2, who === 0 ? 2.2 : 1.35)));
    for (const [i, n] of [57, 62].entries()) this.g.ears.log(n, P(this.me.at), 0.4, i * 0.15);
  }
  private scene(what: 'ending' | 'below' | 'lake', at: number, name: string): void {
    if (what === 'ending') this.ending.start(at);
    for (const a of this.acts) a.scene?.(what, at, name);
  }
  private oops(what: Oops, id: string, who?: string): void {
    const d = this.props.all.get(id), at = d ? P(d.at) : P(this.me.at), { ears, ui } = this.g;
    for (const a of this.acts) if (a.oops?.(what, id)) return;
    if (what === 'fire') { const f = FIRES[Number(id)]?.at; if (f) { ears.leafOpen(f); for (const [i, n] of [50, 57, 62].entries()) ears.log(n, f, 0.5, i * 0.1); } if (who === this.g.myId) ears.ui('yes'); return; }
    if (what === 'spill') { ears.splash(at, 0.35); this.g.feet.splash({ x: at[0], y: at[1], z: at[2] }, 0.3); this.slosh.level = d?.v.level ?? 0.5; this.slosh.swing = 0.5; this.g.eye.jolt = Math.max(this.g.eye.jolt, 0.2); }
    if (what === 'spring') ears.splash(at, 0.2);
    if (what === 'out' || what === 'gust' || what === 'wet' || what === 'lit') {
      if (what === 'lit') ears.leafOpen(at); else ears.slap(at, 0.3, 'water');
      const q = BOOK.get('one-match'); if (q && what !== 'lit' && d?.v.kind === 'torch') { ui.line(q.missed[what === 'wet' ? 1 : what === 'gust' ? 0 : 2]!, 6); this.stepAt = this.time; return; }
    }
    if (what === 'melt') { const q = BOOK.get('tooth-marks'); if (q) ui.line(q.missed[0]!, 7); this.stepAt = this.time; return; }
    if (d) this.speak(id, what, 3.2);
  }

  // ------------------------------------------------------------ things that talk

  say(key: string, at: () => Vector3 | null, name: string, text: string, seconds: number, up = 1.4): void {
    this.says.set(key, { at, name, text, until: this.time + seconds, up });
  }
  /** Whoever is up there long enough has time for a remark. */
  private onHigh(prop: string): void {
    const list = SAYS[prop]?.high, d = this.props.all.get(prop);
    if (!list || d?.v.now.s !== 'go' || wayLength(d.v.now.way) < 2600) return;
    this.g.cues.at(this.g.link.beat + 1.5, () => { if (d.v.now.s === 'go') this.says.set(prop, { at: () => d.at, name: this.nameOf(prop), text: pick(list, this.lines++), until: this.time + 3.2, up: 1.4 }); });
  }
  private nameOf(prop: string): string { return prop === 'the-sofa' ? 'The Sofa' : prop === 'fish-bowl' ? 'Mina' : Q.names[prop] ?? ''; }
  /** One of the lines a thing has for this. */
  speak(prop: string, event: Oops | 'take' | 'fly' | 'land' | 'put' | 'slow' | 'ride' | 'top' | 'inside', seconds: number, at?: Vector3): void {
    const d = this.props.all.get(prop), list = SAYS[d?.v.kind === 'torch' ? 'torch' : prop]?.[event];
    if (!list || !d || d.at.distanceTo(this.me.at) > 45) return;
    this.says.set(prop, { at: () => at ?? d.at, name: this.nameOf(prop), text: pick(list, this.lines++), until: this.time + seconds, up: d.v.kind === 'sofa' ? 2.3 : 1.3 });
  }
  tags(add: (id: string, at: Vector3, up: number, name: string, kind: Tag['kind'], says?: string) => void): void {
    if (this.g.phase !== 'town' || this.ending.on) { this.ending.tags(add); return; }
    for (const [k, s] of this.says) { const at = s.at(); if (s.until < this.time || !at) { this.says.delete(k); continue; } if (at.distanceTo(this.me.at) < 60) add(`say-${k}`, at, s.up, s.name, 'town', s.text); }
    // Whoever lives here has something to say while you stand about, one of them at a time.
    if (this.g.current && this.g.current.id.startsWith('ask-')) return;
    let best: string | null = null, near = 7.5;
    for (const [id, p] of Object.entries(PEOPLE)) { if (Object.values(STANDS_FOR).includes(id) || !FOLK[id]) continue; const d = Math.hypot(p[0] - this.me.at.x, p[2] - this.me.at.z); if (d < near && Math.abs(p[1] - this.me.at.y) < 4 && !this.says.has(`who-${id}`)) { near = d; best = id; } }
    const { moods } = this.g.town.wilds!.places;
    if (best) { const beat = Math.floor(this.time / 7), on = this.time % 7 < 5; if (on && this.g.stillFor > 0.8) { add(`idle-${best}`, new Vector3(...PEOPLE[best]!), 1.9, FOLK[best]!.name, 'town', pick(FOLK[best]!.idle, beat)); if (this.time % 7 < 1.6) moods.set(best, 'talking'); else if (moods.get(best) === 'talking') moods.delete(best); } }
    for (const [id, m] of moods) if (m === 'talking' && id !== best) moods.delete(id);
  }

  // ------------------------------------------------------------ what is in reach

  step(id: string): Step | null { const o = this.log.on[id]; return (o && !o.aside && BOOK.get(id)?.steps[o.s]) || null; }
  get hands(): Drawn[] { return [...this.props.all.values()].filter((d) => d.v.now.s === 'held' && (d.v.now.by === this.g.myId || d.v.now.two === this.g.myId)); }
  /** Both arms full, so that nothing else can be picked up. A stick or a lump of clay does not count. */
  get full(): boolean { return this.hands.some((d) => !['torch', 'clay', 'bees'].includes(d.v.kind)); }
  rule(id: string): PropRule | null { const [q = '', name = ''] = id.split(':'), own = BOOK.get(q)?.props?.[name]; return PROPS[id] ?? (own ? ownRule(own) : null); }
  accept(id: string): void { this.send({ do: 'accept', id }); }

  interests(): Interest[] {
    const list: Interest[] = [], { me, g } = this, at = me.at, close = (p: readonly number[], r: number) => Math.hypot(p[0]! - at.x, p[2]! - at.z) < r && Math.abs(p[1]! - at.y) < 5;
    if (!this.ready || this.ending.on || me.state !== 'free' || me.beingTowed || this.acts.some((a) => a.busy)) return this.seat ? this.seated() : list;
    if (this.lying) return list;
    for (const a of this.acts) list.push(...(a.interests?.() ?? []));
    if (this.full) { const oars = this.hands.every((d) => ['oar', 'torch', 'clay'].includes(d.v.kind)); return oars ? [...list, ...this.things().filter((i) => i.id.startsWith('prop-oar'))] : list; }
    // Somebody in trouble.
    for (const q of BOOK.values()) {
      if (q.quiet && !q.ask.length) continue;
      const open = this.log.on[q.id], first = q.steps[0]!, spots = [q.id === 'the-sofa' ? null : whereIs(q.at), first.do === 'reach' && gap(here(first.at), here(q.at)) > 60 ? here(first.at) : null].filter((p): p is P3 => !!p);
      if (q.id === 'the-long-log' || (open && !open.aside) || (q.needs && cluesIn(this.log) < q.needs) || q.id === 'everybodys-secret') continue;
      const done = !!this.log.done[q.id];
      for (const p of spots) if (close(p, 6) && (!done || (g.stillFor > 2 && close(p, 2.6)))) list.push({ id: `ask-${q.id}`, kind: 'quest', at: new Vector3(p[0], p[1] + 0.3, p[2]), r: done ? 2.6 : 4.6, weight: done ? -0.35 : 0.4, text: done ? q.name : open?.aside ? q.name : q.ask.join(' '), small: q.do, choices: [{ id: 'yes', label: open?.aside ? Q.carryOn : done ? Q.again : Q.yes, ...(done ? { quiet: true } : {}) }, ...(done ? [] : [{ id: 'no', label: Q.no, quiet: true }])], pick: (c) => (c === 'yes' ? this.accept(q.id) : g.dismiss()) });
    }
    list.push(...this.things(), ...this.doing());
    return list;
  }
  private seated(): Interest[] {
    const d = this.props.all.get(this.seat!); if (!d || d.v.now.s === 'go') return [];
    const high = d.at.y > 30 && this.g.town.walk.hill(d.at.x, d.at.z) > 30;
    return [{ id: 'on-the-sofa', kind: 'seat', at: d.at.clone(), r: 9, weight: 2, text: Q.sofa.text, small: this.world.marks['the-sofa'] ? undefined : undefined, choices: [...(high ? [{ id: 'go', label: Q.sofa.go }] : []), { id: 'up', label: Q.sofa.up, quiet: high }], pick: (c) => (c === 'go' ? this.send({ do: 'ride', what: this.seat! }) : this.getUp()) }];
  }
  /** Things that can be taken hold of. */
  private things(): Interest[] {
    const list: Interest[] = [], { g, me } = this;
    for (const d of this.props.all.values()) {
      const { v } = d, far = d.at.distanceTo(me.at), rule = this.rule(v.id);
      if (v.inside || far > 6 || !rule?.carry || rule.carry.how === 'follow' || v.now.s === 'go') continue;
      const held = v.now.s === 'held', base = { id: `prop-${v.id}`, kind: 'prop', at: d.at.clone().add(new Vector3(0, 0.4, 0)), r: rule.reach + 0.5 };
      if (v.kind === 'sofa') {
        const quest = !this.log.on[v.id] && !this.log.done[v.id], q = BOOK.get(v.id);
        if (held && ((v.now as { two?: string }).two || (v.now as { by: string }).by === g.myId)) continue;
        list.push({ ...base, weight: this.log.on[v.id] ? 0.7 : 0.35, text: quest && q ? q.ask.join(' ') : Q.sofa.text, small: Q.sofa.small(v.helped.length), choices: [quest ? { id: 'yes', label: Q.yes } : { id: 'push', label: held ? Q.sofa.end : Q.sofa.push }, ...(held ? [] : [{ id: 'sit', label: Q.sofa.sit }]), { id: 'under', label: Q.sofa.under, quiet: true }],
          pick: (c) => { if (c === 'yes') { this.accept(v.id); this.take(v.id); } if (c === 'push') this.take(v.id); if (c === 'sit') this.send({ do: 'sit', what: v.id }); if (c === 'under') g.ui.line(v.helped.length ? Q.sofa.names(v.helped) : Q.sofa.none, 9); } });
        continue;
      }
      if (held) continue;
      const wants = this.wanted(v.id);
      list.push({ ...base, weight: wants ? 0.3 : -0.2, text: v.kind === 'bowl' ? 'Mina, in her bowl' : v.kind === 'oar' ? 'An oar' : BOOK.get(v.id.split(':')[0]!)?.props?.[v.id.split(':')[1]!]?.look.name ?? '', choices: [{ id: 'take', label: v.kind === 'bowl' ? Q.take.bowl : v.kind === 'oar' ? Q.take.oar : Q.take.thing, ...(wants ? {} : { quiet: true }) }], pick: () => this.take(v.id) });
    }
    return list;
  }
  private wanted(prop: string): boolean { for (const id of Object.keys(this.log.on)) { const q = BOOK.get(id), s = this.step(id); if (q && s && 'what' in s && s.what && [s.what].flat().some((w) => nameOfProp(q, w as string, this.g.myId) === prop)) return true; } return false; }
  private take(id: string): void {
    this.send({ do: 'take', what: id }); this.g.ears.ui('yes'); this.g.ears.voice(P(this.me.at), 'effort');
    const how = id === 'the-sofa' ? (touch() ? Q.pushTouch : Q.pushKeys) : id === 'fish-bowl' ? Q.bowlHow : null, key = `how-${id}`;
    if (how && !this.g.save.done.includes(key)) { this.g.done(key); this.g.ui.line(how, 9); }
  }
  /** What the open steps offer to do right here. */
  private doing(): Interest[] {
    const list: Interest[] = [], { me, g } = this, at = P(me.at), beside = (p: P3, r: number) => Math.hypot(p[0] - at[0], p[2] - at[2]) < r && Math.abs(p[1] - at[1]) < 3.5;
    const offer = (id: string, p: P3, r: number, label: string, text: string, go: () => void, weight = 0.55, small?: string) => { if (beside(p, r + 2)) list.push({ id, kind: 'quest', at: new Vector3(p[0], p[1] + 0.5, p[2]), r, weight, text, small, choices: [{ id: 'yes', label }], pick: go }); };
    for (const id of Object.keys(this.log.on)) {
      const s = this.step(id), q = BOOK.get(id);
      if (!s || !q) continue;
      // Once the race is on, the card would only be in the way of the snails.
      if (s.do === 'hush' && !s.folk && !me.sitting && !(id === 'the-race' && (this.n.get(id) ?? 0) > 0.5)) offer(`do-${id}`, here(s.at), s.r, id === 'hill-jetty' ? Q.fish : id === 'ear-to-the-tree' ? Q.listen : Q.sit, s.say, () => this.sit(here(s.at), id));
      if (s.do === 'show' && !s.what && !me.sitting) offer(`do-${id}`, here(s.at), s.r, Q.sit, s.say, () => this.sit(here(s.at), id));
      if (s.do === 'pose' && !this.boxed) offer(`do-${id}`, here(s.at), s.r, s.as === 'flat' ? Q.lie : s.wear ? Q.bucket : Q.yes, s.say, () => { if (s.as === 'flat') this.lie(); else { this.boxed = true; g.ears.bonk(at, 3); me.yaw = 0; this.stepAt = this.time; } });
      if (s.do === 'fit' && s.press) offer(`do-${id}`, here(s.at), s.r, Q.take.clay, s.say, () => { this.send({ do: 'press' }); g.ears.dig(at, 'sand'); g.ears.voice(at, 'effort'); });
      if (s.do === 'fit' && !s.press && !g.hands) offer(`do-${id}`, LOOSE_LOGS, 3.4, Q.chew, Q.logs, () => { g.startChew(Math.floor(this.time) % 6); g.ui.line(Q.humNow, 6); });
      if (s.do === 'lineup' && !this.stare) offer(`do-${id}`, here(s.at), s.r, s.say.startsWith('Hold') ? 'Hold it up' : 'Look', s.say, () => { if (id === 'tooth-marks') this.beside(); else this.lookTo(new Vector3(...here(s.look)), 7, id === 'boat-in-the-tree' ? 10 - (g.stage.camera.aspect < 1 ? 66 : 52) : -8); });
    }
    const lump = this.hands.find((d) => d.v.kind === 'clay');
    if (lump && lump.v.level < 0.5 && !me.inWater) list.push({ id: 'do-press', kind: 'quest', at: me.at.clone(), r: 9, weight: 0.8, text: BOOK.get('tooth-marks')?.missed[0] ?? '', choices: [{ id: 'yes', label: Q.take.clay }], pick: () => { this.send({ do: 'press' }); g.ears.voice(at, 'effort'); } });
    // A stick for whoever wants one, at any fire that burns.
    const fire = FIRES.findIndex((f, i) => (f.always || (this.world.fires[i] ?? 0) > this.now) && beside(f.at, 4.2));
    if (fire >= 0 && !this.hands.some((d) => d.v.kind === 'torch') && (this.log.on['one-match'] || this.log.done['one-match'])) offer('do-torch', FIRES[fire]!.at, 3.8, Q.take.torch, Q.fire.text, () => { this.send({ do: 'take', what: 'torch' }); const key = 'how-torch'; if (!g.save.done.includes(key)) { g.done(key); g.ui.line(touch() ? Q.torchTouch : Q.torchHow, 9); } }, 0.6, Q.fire.small);
    // The six who have something to tell.
    if (!this.log.done['everybodys-secret'] && g.save.done.includes('light') && g.save.done.includes('valley-shown') && !me.sitting) {
      const told = this.log.on['everybodys-secret']?.n ?? 0;
      for (const f of g.folk.views) if (!(told & (1 << f.id)) && f.job !== 'hide' && f.job !== 'tag') { const b = g.folk.bodies[f.id]?.group.position; if (b && b.distanceTo(me.at) < 4) list.push({ id: `secret-${f.id}`, kind: 'townsfolk', at: b, r: 2.7, weight: this.log.on['everybodys-secret'] ? 0.45 : -0.05, text: 'Psst. Sit down a moment. Nobody is listening.', choices: [{ id: 'sit', label: Q.sit }], pick: () => { if (!this.log.on['everybodys-secret']) this.accept('everybodys-secret'); g.sit(); } }); }
    }
    for (const [clue, place, r] of [['shells', 'shell-bank', 6], ['giant', 'giant-carving', 6], ['drinking', 'echo-step', 5]] as const) if (!this.log.know.includes(clue)) { const night = (this.now % 2_400_000) / 2_400_000 > 0.4; if (clue === 'drinking' && (!night || this.log.on['bored-echo'])) continue; offer(`clue-${clue}`, here(place), r, clue === 'drinking' ? 'Keep still' : Q.look, clue === 'shells' ? 'Shells, in a meadow' : clue === 'giant' ? 'An old carving' : 'The echo is asleep. It is very quiet up here.', () => { this.send({ do: 'know', id: clue }); if (clue === 'drinking') me.sitting = true; }, 0.2); }
    return list;
  }
  sit(p: P3, id: string): void {
    const { me } = this, q = BOOK.get(id), s = q && this.step(id), look = q?.steps[(this.log.on[id]?.s ?? 0) + 1];
    me.sitting = true; this.stepAt = this.time;
    if (id === 'ear-to-the-tree') me.yaw = Math.atan2(2.2 - me.at.x, -23 - me.at.z);
    if (id === 'hill-jetty') { me.yaw = 0; this.lookTo(new Vector3(me.at.x + 1.5, me.at.y - 0.6, me.at.z + 7), 5, 0); }
    if (look?.do === 'lineup' && id === 'boat-in-the-tree') me.yaw = Math.atan2(here(look.look)[0] - me.at.x, here(look.look)[2] - me.at.z);
    this.g.note('sit'); void p; void s;
  }
  private lie(): void { this.lying = true; this.me.vel.set(0, 0, 0); this.g.ears.heap(P(this.me.at)); this.stepAt = this.time; }
  private getUp(): void { this.send({ do: 'up' }); this.unseat(false); }
  private unseat(tossed: boolean): void {
    const d = this.seat ? this.props.all.get(this.seat) : null, { me } = this; this.seat = null;
    if (me.state === 'held') me.state = 'free';
    if (!d) return;
    const a = d.yaw + (tossed ? Math.PI : 0), x = d.at.x + Math.sin(a) * 1.5, z = d.at.z + Math.cos(a) * 1.5;
    me.place(x, this.g.town.walk.floor(x, z, d.at.y + 0.8).y, z, a); if (tossed) { me.hop(6.5); this.g.ears.voice(P(me.at), 'yelp'); this.g.eye.jolt = 0.9; }
  }

  // ------------------------------------------------------------ while a chewed log is in your paws

  /** The stumps beside Burt want it. */
  whileCarrying(): Interest[] {
    const { g } = this, log = g.log, s = this.step('worst-singer');
    if (!log || s?.do !== 'fit') return [];
    return BESIDE_BURT.map((p, i) => ({ id: `stand-${i}`, kind: 'quest', at: new Vector3(p[0], p[1] + 0.4, p[2]), r: 2.4, weight: 0.5, text: Q.standText, choices: [{ id: 'stand', label: Q.stand }, { id: 'more', label: 'Chew it some more', quiet: true }], pick: (c: string) => { if (c === 'more') { g.rechew(); return; } g.ears.thunk(p, 0.8); g.ears.log(humOf(log.cut), p, 0.8, 0.15); this.send({ do: 'fit', log }); } }));
  }

  // ------------------------------------------------------------ the tail, and the big button

  jump(): boolean { if (this.acts.some((a) => a.jump?.())) return true; if (this.seat) { const d = this.props.all.get(this.seat); if (d?.v.now.s !== 'go' || d.v.now.how !== 'ride') this.getUp(); return true; } if (this.lying) { this.lying = false; return true; } return false; }
  /** True when the press meant something of ours. */
  press(): boolean {
    if (this.ending.on) return true;
    if (this.acts.some((a) => a.press?.())) return true;
    if (this.seat) { const d = this.props.all.get(this.seat); if (d && d.v.now.s !== 'go' && d.at.y > 30) this.send({ do: 'ride', what: this.seat }); return true; }
    if (this.full) { this.send({ do: 'put' }); this.g.ears.slap(P(this.me.at), 0.3, 'ground'); return true; }
    // With a flame in your paw and the wind on its way, the tail is for the flame and not for sliding.
    if (this.shields) { this.me.holding = 0; this.me.sitting = false; return true; }
    const t = this.target();
    if (t && this.me.state === 'free' && !this.me.inAir && !this.me.inWater && !this.me.sliding) { this.aim = { id: t.v.id, t: 0, way: [], until: 0, good: false, at: -1 }; this.me.holding = 0; this.me.sitting = false; this.teach('aim', touch() ? Q.aimTouch : Q.aimKeys); return true; }
    return false;
  }
  private get shields(): boolean { const { me } = this; return me.state === 'free' && !me.inAir && !me.inWater && !me.sliding && gustAt(this.now, me.at.y, me.at.x, me.at.z) !== 'calm' && this.hands.some((d) => d.v.kind === 'torch' && d.v.level > 0); }
  private teach(key: string, line: string): void { if (this.g.save.done.includes(`how-${key}`)) return; this.g.done(`how-${key}`); this.g.ui.line(line, 9); }
  /** What a tail could send flying from here. */
  private target(): Drawn | null {
    let best: Drawn | null = null, near = Infinity;
    for (const d of this.props.all.values()) { const r = this.rule(d.v.id); if (!r?.slap || d.v.inside || d.v.now.s !== 'rest' || d.v.riders.includes(this.g.myId)) continue; const far = Math.hypot(d.at.x - this.me.at.x, d.at.z - this.me.at.z); if (far < r.reach + 0.4 && Math.abs(d.at.y - this.me.at.y) < 1.6 && far < near) { near = far; best = d; } }
    return best;
  }
  slapped(hold: number): void {
    const a = this.aim, { me } = this;
    if (a) { this.send({ do: 'slap', what: a.id, yaw: this.g.eye.yaw, power: swing(a.t * 1000) }); this.watching = { id: a.id, until: this.time + 12 }; this.aim = null; this.aimer.hide(); return; }
    if (this.g.phase !== 'town') return;
    // Slapping where somebody knocks is an answer, whether you have said yes to anything or not.
    if (!this.log.on['door-in-the-bridge'] && !this.log.done['door-in-the-bridge'] && gap(P(me.at), here('crossroads-bridge/giver')) < 5) this.accept('door-in-the-bridge');
    const last = here('last-stump/land'); if (!this.log.on['count-to-eight'] && !this.log.done['count-to-eight'] && gap(P(me.at), last) < 3.4) this.accept('count-to-eight');
    this.send({ do: 'slap', yaw: me.yaw, power: Math.min(1, 0.22 + hold * 0.9) });
    for (const act of this.acts) act.slapped?.(hold);
    for (const [id, p] of Object.entries(PEOPLE)) if (FOLK[id] && !Object.values(STANDS_FOR).includes(id) && Math.hypot(p[0] - me.at.x, p[2] - me.at.z) < 4.2 && Math.abs(p[1] - me.at.y) < 2.5) { const at = new Vector3(...p); this.say(`who-${id}`, () => at, FOLK[id]!.name, FOLK[id]!.slap, 3.6, 1.9); }
  }
  button(): GripLook | null {
    for (const a of this.acts) { const b = a.button?.(); if (b) return b; }
    if (this.seat) { const d = this.props.all.get(this.seat); return d && d.v.now.s !== 'go' && d.at.y > 30 ? { label: 'Push off', icon: 'tail', now: true } : { label: '', icon: 'none' }; }
    if (this.full) return { label: this.hands[0]?.v.kind === 'sofa' ? Q.letGo : Q.down, icon: 'drop' };
    if (this.aim) return { label: this.aim.good ? 'Now!' : 'Aim', icon: 'tail', charge: swing(this.aim.t * 1000), now: this.aim.good };
    const t = this.me.state === 'free' && !this.me.inWater && !this.me.sliding ? this.target() : null;
    if (t) return { label: t.v.kind === 'guest' ? Q.slapUp(Q.names[t.v.id] ?? '') : Q.slapIt, icon: 'tail', charge: this.me.holding === null ? undefined : this.me.charge };
    if (this.shields || (this.hands.some((d) => d.v.kind === 'torch') && this.me.holding !== null)) return { label: Q.shield, icon: 'tail', charge: this.me.holding === null ? undefined : 1, now: gustAt(this.now, this.me.at.y, this.me.at.x, this.me.at.z) !== 'calm' };
    return null;
  }
  /** How the body looks to everybody while we have it. */
  mode(m: Mode): Mode { for (const a of this.acts) { const own = a.mode?.(); if (own) return own; } if (this.seat) return 'lounge'; if (this.lying) return 'lie'; if (m === 'carry' && this.hands.some((d) => d.v.kind === 'sofa')) return this.me.speed > 0.3 ? 'shove' : 'carry'; return m; }

  // ------------------------------------------------------------ every frame

  /** Before the body moves. */
  before(dt: number, axis: { x: number; y: number }): void {
    const { me, g } = this;
    if (!this.ready || g.phase !== 'town') return;
    const held = this.hands, big = held.find((d) => !['torch', 'clay', 'bees'].includes(d.v.kind));
    if (!g.hands) me.carrying = !!big;
    const rule = big ? this.rule(big.v.id) : null;
    me.pace = big && rule?.carry ? (big.v.now.s === 'held' && big.v.now.two ? rule.carry.two : rule.carry.pace) ?? 0 : 0;
    if (Math.hypot(axis.x, axis.y) > 0.2 || me.inAir) { if (this.lying) { this.lying = false; } if (this.boxed && !this.ending.on) { this.boxed = false; } }
    if (this.lying) me.vel.set(0, 0, 0);
    if (this.boxed && gap(P(me.at), here('scarecrow-field/land')) > 6) this.boxed = false;
    if (me.holding !== null && me.holding > 1.3 && this.hands.some((d) => d.v.kind === 'torch')) me.holding = 1.1;
    const a = this.aim;
    if (a) {
      if (me.holding === null || me.state !== 'free') { this.aim = null; this.aimer.hide(); }
      else {
        a.t += dt; me.holding = Math.min(1.1, 0.4 + a.t * 0.2);
        g.eye.yaw -= axis.x * dt * 1.7; me.yaw += Math.atan2(Math.sin(g.eye.yaw - me.yaw), Math.cos(g.eye.yaw - me.yaw)) * Math.min(1, dt * 9);
        const d = this.props.all.get(a.id), r = this.rule(a.id);
        if (d && r) {
          if (this.time - a.at > (touch() ? 0.09 : 0.03)) {
            a.at = this.time;
            const goal = r.kind === 'guest' ? ROOF_DOOR : this.goal(a.id), from: P3 = [d.at.x, d.at.y + 0.05, d.at.z], f = flight(from, slapSpeed(r, from, g.eye.yaw, swing(a.t * 1000), goal), this.under, r.slap?.light ?? 1, goal, r.kind === 'sofa');
            a.way = f.way; a.good = f.inside;
            // Only as far as the first time it comes down.
            let end = f.way.length - 1; for (let i = 3; i < f.way.length; i++) if (f.way[i]![2] <= this.under.floor(f.way[i]![1], f.way[i]![3], f.way[i]![2] + 0.3) + 0.06) { end = i; break; }
            a.until = f.way[end]![0];
          }
          this.aimer.show(a.way, a.until, a.good, this.time, r.kind === 'sofa' ? 0.8 : 0.35);
        }
      }
    }
    // A stump with a spring in it.
    const spring = !me.inAir && me.state === 'free' ? SPRINGS_UP.find(({ at }) => Math.hypot(me.at.x - at[0], me.at.z - at[2]) < 0.75 && Math.abs(me.at.y - at[1]) < 1.2) : null;
    if (spring) { const s = Math.max(3.4, Math.min(6, me.speed)); me.hop(spring.up); const k = spring.at === SPRINGY ? s : 1.6; me.vel.x = Math.sin(me.yaw) * k; me.vel.z = Math.cos(me.yaw) * k; g.ears.twang(spring.at); g.ears.voice(spring.at, 'yelp'); this.teach('spring', Q.spring); }
    for (const act of this.acts) act.before?.(dt, axis);
    if (this.seat) this.ride();
  }
  private goal(prop: string): { at: P3; r: number } | null { for (const id of Object.keys(this.log.on)) { const q = BOOK.get(id), s = this.step(id); if (q && s?.do === 'slap' && nameOfProp(q, s.what, this.g.myId) === prop) return { at: here(s.to), r: s.near }; } return null; }
  private seatOf(d: Drawn, i: number): Vector3 { return new Vector3([-0.74, 0.74, 0][i] ?? 0, 0.78, 0.16).applyEuler(d.group.rotation).add(d.group.position); }
  private ride(): void {
    const d = this.props.all.get(this.seat!), { me } = this;
    if (!d) { this.unseat(false); return; }
    me.state = 'held'; me.vel.set(0, 0, 0); me.sitting = false;
    me.at.copy(this.seatOf(d, Math.max(0, d.v.riders.indexOf(this.g.myId)))); me.yaw = d.yaw; me.mode = 'lounge';
  }
  private holder = (id: string) => { if (id === this.g.myId) return { at: this.me.at, yaw: this.me.yaw, speed: this.me.speed }; const o = this.g.others.all.get(id); return o && !o.person.place ? { at: o.at, yaw: o.yaw, speed: o.speed } : null; };

  /** After everybody has moved. */
  tick(dt: number, time: number): void {
    this.time = time;
    const { g, me } = this, town = g.phase === 'town', wilds = g.town.wilds;
    this.props.group.visible = this.stands.group.visible = town;
    if (!this.ready || !wilds) return;
    g.ui.outside(town && !inTown(me.at.x, me.at.z));
    if (!town) { this.guide.show(null, null); this.banner.hide(); return; }
    for (const [prop, who] of Object.entries(STANDS_FOR)) { const o = wilds.places.props.get(who); if (o && this.props.all.has(prop)) o.visible = false; }
    if (this.world.door && this.world.door <= this.now) { this.world.door = 0; wilds.places.setDoor(g.town.walk, false); }
    if ((this.lakeAt -= dt) <= 0) { this.lakeAt = 0.5; const fill = lakeFill(this.world.lake, this.now); if (Math.abs(fill - wilds.lakeFill) > 1e-4) wilds.setLake(fill); if (this.world.lamp && this.world.lamp.until < this.now) wilds.places.lit = false; }
    const bowl = this.hands.find((d) => d.v.kind === 'bowl');
    if (bowl) { const s = slosh(this.slosh, dt, me.speed, 0, me.mode === 'glide'); if (this.slosh.swing > 0.78 && this.slow < time) { this.slow = time + 6; this.speak('fish-bowl', 'slow', 2.4); } if (s.slopped) this.slosh.level = Math.max(this.slosh.level, bowl.v.level); } else this.slosh.swing = 0;
    this.props.update(dt, time, this.now, g.stage.camera.position, this.holder, this.slosh.swing);
    // Whoever sits on something goes where it goes, and so do the others on it.
    for (const d of this.props.all.values()) d.v.riders.forEach((id, i) => { const o = id === g.myId ? null : g.others.all.get(id); if (o?.shown) { o.at.copy(this.seatOf(d, i)); o.beaver.group.position.copy(o.at); o.beaver.group.rotation.set(0, d.yaw, 0); } });
    if (this.seat) { this.ride(); g.beaver.group.position.copy(me.at); }
    const air: Air = { dt, time, now: this.now, me: me.at, world: this.world, ears: g.ears, at: (q) => this.who(q), mine: (q) => (this.log.on[q] ? this.log.on[q]!.s : null) };
    this.stands.tick(air);
    const s = this.log.on['door-in-the-bridge'];
    this.door.tick(air, (!!s && s.s > 0) || this.slapping());
    for (const a of this.acts) a.tick?.(dt, time, air);
    this.trinkets.tick(dt, time);
    this.wearBucket();
    this.ending.tick(dt, time);
    this.outside(); this.announce(); this.lead(); this.say_(); this.look();
    this.wasAir = me.inAir;
  }
  private slapAt = -9;
  slapping(): boolean { if (this.me.mode === 'slap') this.slapAt = this.time; return this.time - this.slapAt < 2.6; }
  private who(quest: string): { who: Vector3; n: number; step: number; mine: boolean } | null {
    const o = this.log.on[quest], n = this.n.get(quest) ?? 0, other = this.near.get(quest);
    if (o && !o.aside) { const q = BOOK.get(quest)!, s = q.steps[o.s]!; if (gap(P(this.me.at), aimOf(s, () => null)) < 30) return { who: this.me.at, n: s.do === 'fit' ? Math.max(n, o.n ?? 0) : n, step: o.s, mine: true }; }
    if (!other || this.time - other.at > 6) { if (other) this.near.delete(quest); return null; }
    const b = this.g.others.all.get(other.who);
    return b ? { who: b.at, n: other.n, step: other.s, mine: false } : null;
  }
  private wearBucket(): void {
    const s = this.near.get('scarecrow'), o = s && this.time - s.at < 4 ? this.g.others.all.get(s.who) : null, on = this.boxed ? this.g.beaver.crown : o ? o.beaver.crown : null;
    if (on === this.worn) return;
    this.worn = on; this.bucket.removeFromParent(); if (on) on.add(this.bucket);
  }

  // ------------------------------------------------------------ being led, and being told

  private aimFor(id: string): P3 | null {
    const q = BOOK.get(id), s = this.step(id), mine = this.g.myId;
    if (!q || !s) return null;
    if (s.do === 'hush' && s.folk) { const told = this.log.on[id]?.n ?? 0, near = this.g.folk.views.filter((f) => !(told & (1 << f.id))).sort((a, b) => gap(a.at, P(this.me.at)) - gap(b.at, P(this.me.at)))[0]; return near?.at ?? null; }
    if (s.do === 'fit' && !s.press) return this.g.hands ? BESIDE_BURT[0]! : LOOSE_LOGS;
    if (s.do === 'carry' && s.what === 'torch') {
      const t = this.hands.find((d) => d.v.kind === 'torch');
      if (!t || t.v.level <= 0) return FIRES.filter((f, i) => f.always || (this.world.fires[i] ?? 0) > this.now).map((f) => f.at).sort((a, b) => gap(a, P(this.me.at)) - gap(b, P(this.me.at)))[0]!;
      // From fire to fire, so that nobody is led straight up a cliff.
      const at = P(this.me.at), far = FIRES.map((f) => gap(f.at, at)), i = far.indexOf(Math.min(...far)), next = far[i]! < 14 ? i + 1 : gap(FIRES[Math.min(FIRES.length - 1, i + 1)]!.at, at) < gap(FIRES[Math.min(FIRES.length - 1, i + 1)]!.at, FIRES[i]!.at) ? i + 1 : i;
      return FIRES[next]?.at ?? here(s.to);
    }
    if (q.id === 'footprints' && this.me.at.y < groundHeight(this.me.at.x, this.me.at.z) + 1.5) return SPRINGY;
    return aimOf(s, (k) => { const d = this.props.all.get(nameOfProp(q, k, mine)); return d ? { at: P(d.at), mine: d.v.now.s === 'held' && (d.v.now.by === mine || d.v.now.two === mine), inside: !!d.v.inside } : null; });
  }
  /** The way out of town for somebody who has never been: one line, and then the light goes first, along the road, to the first knock. */
  private showing = 0;
  private leg = 0;
  private outside(): void {
    const { g, me } = this, key = 'valley-shown', { x, z } = me.at;
    // One invitation at a time, and the first is to what people have made.
    if (g.save.done.includes(key) || !g.save.done.includes('saw-made')) return;
    if (Object.keys(this.log.on).length || Object.keys(this.log.done).length || z > 260) { g.done(key); return; }
    if (!this.showing) { if (!g.hasFlown || !g.quietNow || g.stillFor < (g.current ? 8 : 4)) return; this.showing = this.time; g.lightTalk(Q.valley); g.ears.companion(P(g.light.group.position), 'hello'); return; }
    if (this.time - this.showing < 2.5 || g.hands || me.beingTowed) return;
    // Whoever would rather stay is let be, and asked once more another day.
    if (this.time - this.showing > 240) { this.showing = 0; g.done(key); return; }
    // Down the west road, which never has to cross the river, and onto the bridge from its far end.
    const road = ROADS[0]!; let to: P3 = [-2, 0, 57];
    if (z > 50) {
      let i = 0; for (let k = 1; k < road.length; k++) if (Math.hypot(road[k]![0] - x, road[k]![1] - z) < Math.hypot(road[i]![0] - x, road[i]![1] - z)) i = k;
      const n = road[Math.min(road.length - 1, i + 4)]!;
      to = [n[0], groundHeight(n[0], n[1]), n[1]];
      // The last bit in three legs, or somebody walks into the side of the bridge: in front of it, onto it, along it.
      if (z > 188 || n[1] > 196) {
        const f = CROSSING.points.at(-1)!, e = CROSSING.points.at(-2)!, l = Math.hypot(f[0] - e[0], f[2] - e[2]), legs: P3[] = [[f[0] + ((f[0] - e[0]) / l) * 4, f[1], f[2] + ((f[2] - e[2]) / l) * 4], [(f[0] + e[0]) / 2, (f[1] + e[1]) / 2, (f[2] + e[2]) / 2], [HATCH[0], HATCH[1], HATCH[2]]];
        if (this.leg < 2 && Math.hypot(legs[this.leg]![0] - x, legs[this.leg]![2] - z) < 3.2 && (this.leg === 0 || me.at.y > 0.6)) this.leg++;
        to = legs[this.leg]!;
      }
      if (Math.hypot(HATCH[0] - x, HATCH[2] - z) < 4 && Math.abs(HATCH[1] - me.at.y) < 1.5) { g.done(key); return; }
    }
    g.lead = { to: new Vector3(...to), until: g.clock + 1.5 };
  }
  private lead(): void {
    const id = this.log.follow, { g } = this;
    if (!id || this.ending.on || g.hands || this.seat) return;
    const to = this.aimFor(id);
    if (to && Math.hypot(to[0] - this.me.at.x, to[2] - this.me.at.z) > 4.5) g.lead = { to: new Vector3(...to), until: this.g.clock + 1.5 };
  }
  private say_(): void {
    const id = this.log.follow, q = id ? BOOK.get(id) : null, s = id ? this.step(id) : null, { g } = this;
    if (!q || !s || this.ending.on || g.panelOpen || this.watching) { this.guide.show(null, null); return; }
    const key = `${id}-${this.log.on[id!]!.s}`;
    if (key !== this.stepKey) { this.stepKey = key; this.stepAt = this.time; }
    const target = this.aimFor(id!), near = !!target && gap(target, P(this.me.at)) < 9, meter = this.meter(q, s, near), busy = !!meter && meter.k !== 'dots', idle = g.stillFor > 2.5 && !this.me.sitting;
    // The words go away while you are at it, and come back when you stop.
    const words = this.time - this.stepAt < 8 || (idle && !busy) || (!near && this.time % 40 < 6);
    this.guide.show(words && !g.current ? (touch() && s.touch) || s.say : null, meter, !words);
  }
  private meter(q: Quest, s: Step, near: boolean): Meter | null {
    const n = this.n.get(q.id) ?? 0, o = this.log.on[q.id]!;
    for (const a of this.acts) { const m = a.meter?.(q, s, near); if (m) return m; }
    if (this.g.log || this.g.chewing) { const cut = this.g.underTeeth ?? this.g.log; if (s.do === 'fit' && cut) return { k: 'dial', at: (humOf(cut.cut) - 38) / 14, want: ((s.note ?? 45) - 38) / 14, near: (s.near ?? 0.9) / 14, low: Q.hum.low, high: Q.hum.high }; }
    if (s.do === 'carry' && s.what === 'fish-bowl' && this.hands.some((d) => d.v.kind === 'bowl')) return { k: 'bar', n: this.props.all.get('fish-bowl')!.v.level, of: 'water' };
    if (s.do === 'hush' && s.folk) return { k: 'dots', of: 6, n: [0, 1, 2, 3, 4, 5].filter((i) => (o.n ?? 0) & (1 << i)).length };
    if (!near) return null;
    if (s.do === 'answer' && !s.count) { const left = s.beat === 'left' || !s.beat ? (q.id.includes('echo') ? this.world.echo : this.world.knock).beats : s.beat; return { k: 'beat', beats: left, n: Math.floor(n), now: this.slapping() ? -1 : Math.round(Door.beat({ now: this.now, world: this.world }, left) * 5) / 5 }; }
    if (s.do === 'answer') return n > 0 ? { k: 'dots', of: s.count!, n: Math.floor(n) } : null;
    if (s.do === 'leave') return { k: 'dots', of: 5, n: Math.floor(n) };
    if (s.do === 'fit' && !s.press) return { k: 'dots', of: s.times ?? 1, n: Math.floor(Math.max(n, o.n ?? 0)) };
    if ((s.do === 'hush' || s.do === 'pose' || s.do === 'show') && n > 0.5) return { k: 'dots', of: Math.min(12, Math.ceil(s.beats / (s.beats > 12 ? 2 : 1))), n: Math.floor(n / (s.beats > 12 ? 2 : 1)) };
    return null;
  }
  /** Tell the room which way we look, only while something wants to know. */
  private look(): void {
    if (this.time - this.lookAt < 0.35) return;
    const wants = Object.keys(this.log.on).some((id) => { const s = this.step(id); return s?.do === 'lineup' && gap(here(s.at), P(this.me.at)) < s.r + 3; });
    if (!wants) return;
    this.lookAt = this.time;
    const f = this.g.stage.camera.getWorldDirection(new Vector3());
    this.send({ do: 'look', yaw: Math.atan2(f.x, f.z), pitch: Math.asin(Math.max(-1, Math.min(1, f.y))) });
  }
  /** The lump of clay and the wood in one picture. */
  private beside(): void {
    const { me } = this; me.yaw = Math.PI;
    this.stare = { shot: () => ({ at: me.at.clone().add(new Vector3(1.5, 1.25, 0.9)), to: me.at.clone().add(new Vector3(-0.3, 0.75, -2.6)), hold: 3 }), until: this.time + 7 };
  }
  /** Turn the eye to something for a while. */
  lookTo(to: Vector3, seconds: number, wide = 0): void {
    const from = this.me.at.clone().add(new Vector3(0, 1.45, 0)), d = to.clone().sub(from).setY(0).normalize();
    this.stare = { shot: () => ({ at: this.me.at.clone().add(new Vector3(0, 1.75, 0)).addScaledVector(d, wide < -20 ? 0.5 : -2.6).add(new Vector3(d.z * 0.7, 0.2, -d.x * 0.7)), to, hold: 3, wide }), until: this.time + seconds };
  }
  shot(): Shot | null {
    const { g, me } = this, { eye, stage } = g, tall = stage.camera.aspect < 0.8;
    const end = this.ending.shot(); if (end) return end;
    for (const a of this.acts) { const s = a.shot?.(tall); if (s) return s; }
    if (this.seat) {
      const d = this.props.all.get(this.seat);
      if (d) {
        const go = d.v.now.s === 'go', f = new Vector3(Math.sin(d.yaw), 0, Math.cos(d.yaw));
        if (go) { const v = this.props.place(d, this.now, this.holder).moving, slope = slopeOf((x, z) => groundHeight(x, z), d.at.x, d.at.z, 2); eye.yaw = Math.atan2(f.x, f.z); const s = d.v.now as Extract<PropView['now'], { s: 'go' }>, ms = this.now - s.t0; /* First your own face, then the road. */ if (s.how === 'ride' && ms < 3800) return { at: d.at.clone().addScaledVector(f, tall ? 6 : 4.6).add(new Vector3(f.z * 1.3, 1.9, -f.x * 1.3)), to: d.at.clone().add(new Vector3(0, 1.2, 0)), hold: 8 }; return { at: d.at.clone().addScaledVector(f, -(tall ? 6.2 : 4.9)).add(new Vector3(0, 4.5 + Math.min(1.4, slope.s), 0)), to: d.at.clone().addScaledVector(f, 3.4).add(new Vector3(0, 0.7, 0)), hold: 9, wide: Math.min(20, v * 0.9) }; }
        if (d.at.y > 60 && g.lookIdle > 1) { const v = d.at.clone().sub(new Vector3(...LAMP)).setY(0).normalize(); return { at: d.at.clone().addScaledVector(v, tall ? -5.4 : -4.2).add(new Vector3(-v.z * 1.6, 3.5, v.x * 1.6)), to: d.at.clone().addScaledVector(v, 16).add(new Vector3(0, -3.4, 0)), hold: 2, wide: 4 }; }
      }
    }
    if (this.aim) {
      const d = this.props.all.get(this.aim.id), high = this.rule(this.aim.id)?.kind === 'guest', e = this.aim.way.length ? wayAt(this.aim.way, this.aim.until) : null;
      if (d) { const f = new Vector3(Math.sin(eye.yaw), 0, Math.cos(eye.yaw)), back = high ? (tall ? 9.5 : 8.2) : tall ? 8.6 : 7.2; const to = d.at.clone().addScaledVector(f, high ? 2.4 : 5).add(new Vector3(0, high ? 4.3 : 1, 0)); void e; return { at: d.at.clone().addScaledVector(f, -back).add(new Vector3(f.z * 1.1, high ? 1.7 : 4.9, -f.x * 1.1)), to, hold: 5, wide: high ? 8 : 6, own: true }; }
    }
    if (this.watching) {
      const d = this.props.all.get(this.watching.id);
      if (!d || this.time > this.watching.until || (d.v.now.s !== 'go' && this.time > this.watching.until - 11)) { if (d && d.v.now.s === 'rest' && this.watching.until - this.time > 1.2) this.watching.until = this.time + 1.1; if (this.time > (this.watching?.until ?? 0)) this.watching = null; }
      if (d && this.watching) { const s = eye.follow(me.at, g.town.walk), to = (d.v.inside ? new Vector3(150, 22, 187) : d.at.clone().add(new Vector3(0, 0.5, 0))), far = to.distanceTo(s.at); return { at: s.at.clone().add(new Vector3(0, 0.8, 0)), to, hold: 6, wide: far > 9 ? -6 : 0, own: true }; }
    }
    if (this.stare) { if (this.time < this.stare.until) return this.stare.shot(); this.stare = null; }
    // In the room under the bridge the only good seat for the eye is out over the river, looking in.
    if (me.at.y < 0.4 && Math.abs(me.at.x - HATCH[0]) < 3 && Math.abs(me.at.z - HATCH[2]) < 3 && this.world.door > this.now) return { at: new Vector3(HATCH[0] - (tall ? 5.2 : 3.7), 0.55, HATCH[2] + (tall ? 5.2 : 3.7)), to: new Vector3(HATCH[0] + 0.5, -0.35, HATCH[2] - 0.1), hold: 5 };
    return null;
  }
  get hour(): number | null { return this.ending.hour; }
  get scene_(): boolean { return this.ending.on; }

  // ------------------------------------------------------------ the banner, the book and the map

  private entered(zone: ZoneId): void { if (this.known.has(zone) || this.g.phase !== 'town') return; this.known.add(zone); const z = ZONES[zone]; if (z) this.arriving = { name: z.name, line: z.line, until: this.time + 14 }; }
  /** Said once nothing else is being said. */
  private arriving: { name: string; line: string; until: number } | null = null;
  private announce(): void {
    const z = this.arriving;
    if (this.aim || this.g.panelOpen) this.banner.hide();
    if (!z || this.g.current || this.g.chewing || this.ending.on || this.aim || this.watching || this.g.panelOpen || this.me.state !== 'free' && this.me.state !== 'slung') { if (z && z.until < this.time) this.arriving = null; return; }
    // Up in the air it is only a word in the way. It comes when feet touch the ground.
    if (this.g.nest?.aloft || this.g.makers.busy || this.g.makers.card() || this.g.making.active) return;
    this.arriving = null; this.banner.show(z.name, z.line); this.g.ears.log(50, P(this.me.at), 0.5); this.g.ears.log(57, P(this.me.at), 0.45, 0.3);
  }

  private pages() {
    const { log } = this, open = Object.entries(log.on).flatMap(([id, o]) => { const q = BOOK.get(id), s = q?.steps[o.s]; return q && s ? [{ id, name: q.name, now: (touch() && s.touch) || s.say, step: o.s + 1, of: q.steps.length, where: q.zone === 'town' ? 'Town' : ZONES[q.zone]?.name ?? '', follow: log.follow === id, aside: !!o.aside }] : []; }).sort((a, b) => Number(b.follow) - Number(a.follow));
    return {
      open, know: log.know.flatMap((k) => (KNOWS[k] ? [KNOWS[k]!] : [])), clues: cluesIn(log), touch: touch(),
      been: PARTS.filter((z) => log.been.includes(z.id)).map((z) => ({ name: ZONES[z.id]!.name, line: ZONES[z.id]!.line, places: FAR_PLACES.filter((p) => p.zone === z.id).map((p) => ({ name: p.name, seen: log.been.includes(p.id) })) })),
      pocket: Object.keys(log.done).flatMap((id) => { const q = BOOK.get(id); return q ? [{ id, name: q.gives.souvenir.name, line: q.gives.souvenir.line, from: q.name, worn: log.wear === id, saying: q.gives.saying, shown: log.saying === id, picture: this.trinkets.picture(id) }] : []; }),
    };
  }
  private bookDo(what: 'follow' | 'drop' | 'wear' | 'put' | 'show' | 'map', id: string): void {
    if (what === 'map') this.g.open('map');
    if (what === 'follow') { this.send({ do: 'follow', id }); this.stepAt = this.time; this.g.open(null); this.g.ears.companion(P(this.g.light.group.position), 'chirp'); }
    if (what === 'drop') this.send({ do: 'drop', id });
    if (what === 'wear') this.send({ do: 'wear', id });
    if (what === 'put') this.send({ do: 'wear', id: null });
    if (what === 'show') this.send({ do: 'saying', id: this.log.saying === id ? null : id });
  }
  private chart(): MapData {
    const { log, g } = this, pins: Pin[] = [{ id: 'town', kind: 'town', x: 0, z: 2, name: MAP_WORDS.town, what: MAP_WORDS.townWhat }], been = new Set(log.been);
    for (const s of SLINGS) if (been.has(zoneAt(...s.from) ?? '') || inTown(...s.from) || s.from[1] < 60) pins.push({ id: `sling-${s.id}`, kind: 'sling', x: s.from[0], z: s.from[1], name: s.label, what: MAP_WORDS.slingWhat });
    const asks = new Map([...BOOK.values()].filter((q) => !log.done[q.id] && !log.on[q.id] && q.id !== 'everybodys-secret' && (!q.needs || cluesIn(log) >= q.needs)).map((q) => [q.id, here(q.at)] as const)), done = [...BOOK.values()].filter((q) => log.done[q.id]).map((q) => here(q.at));
    for (const p of FAR_PLACES) {
      const seen = been.has(p.id), at: P3 = [p.x, 0, p.z], flat = (q: P3) => Math.hypot(q[0] - at[0], q[2] - at[2]) < p.r + 5, asked = [...asks.values()].some(flat), helped = done.some(flat);
      if (!seen && !been.has(p.zone) && p.zone !== 'town') continue;
      pins.push({ id: p.id, kind: seen && asked ? 'ask' : helped ? 'done' : 'place', x: p.x, z: p.z, name: seen ? p.name : '?', what: seen ? (asked ? MAP_WORDS.ask : p.what) : MAP_WORDS.unseen, hidden: !seen });
    }
    for (const [id, o] of Object.entries(log.on)) { const q = BOOK.get(id), s = this.step(id), to = s ? this.aimFor(id) : null; if (q && s && to && !o.aside) pins.push({ id: `todo-${id}`, kind: 'todo', x: to[0], z: to[2], name: q.name, what: (touch() && s.touch) || s.say }); }
    // What people have made, wherever they have been: this is what the place is for.
    for (const m of g.makers.places()) pins.push(m);
    const home = g.homes.mine; if (home) pins.push({ id: 'home', kind: 'home', x: home[0], z: home[1], name: MAP_WORDS.home, what: MAP_WORDS.homeWhat });
    for (const o of g.others.all.values()) if (!o.person.place) pins.push({ id: `b-${o.person.id}`, kind: 'friend', x: o.at.x, z: o.at.z, name: o.person.name, what: MAP_WORDS.friend, yaw: o.yaw });
    if (g.phase === 'town') pins.push({ id: 'you', kind: 'you', x: this.me.at.x, z: this.me.at.z, name: MAP_WORDS.you, what: MAP_WORDS.me, yaw: g.eye.yaw });
    return { pins, fog: log.fog, zones: PARTS.map((z) => ({ name: ZONES[z.id]!.name, x: z.x, z: z.z, seen: been.has(z.id) })), lead: log.follow ? `todo-${log.follow}` : null };
  }
  private leadTo(pin: Pin): void {
    const { g } = this;
    if (pin.id.startsWith('todo-')) this.send({ do: 'follow', id: pin.id.slice(5) }); else if (this.log.follow) this.send({ do: 'follow', id: null });
    g.lead = { to: new Vector3(pin.x, groundHeight(pin.x, pin.z), pin.z), until: g.clock + 240 };
    g.open(null); g.ears.companion(P(g.light.group.position), 'chirp');
  }
  get lodged(): string { return ''; }
  openMap(): void { this.map.refresh(); }
}
export { BEAT, blank, SPOT_WORDS, VALLEY_WORDS, BOOK_WORDS };
export type { Under };
