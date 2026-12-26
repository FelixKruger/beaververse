// Nearly's game loop, from the gate to the pond.
import { diveShot, FlopJudges, splashSize } from './flop-judges.ts';
import { FolkDraw } from '../folk/folk.ts';
import { FOLK_WORDS } from '../../shared/folk-words.ts';
import { Vector3, WebGLRenderTarget } from 'three';
import { Stage } from '../engine/stage.ts';
import { U } from '../engine/uniforms.ts';
import { quality } from '../engine/quality.ts';
import { pane } from '../ui/pane.ts';
import { finish, inTurn, nowPlaying, sliced } from '../engine/slices.ts';

import { Beaver } from '../play/beaver.ts';
import { tickHats, wear } from '../play/hats.ts';
import { Caddis, shapeCaddis } from '../play/caddis.ts';
import { Chew } from '../play/chew.ts';
import { LogMesh } from '../play/log-mesh.ts';
import { Eye } from '../play/eye.ts';
import { HomeController } from '../home/homes.ts';
import type { Shot } from '../play/eye.ts';
import { Input } from '../play/input.ts';
import { Me } from '../play/me.ts';
import { Nudges } from '../play/nudges.ts';
import { finishable, INTRO, WHERE } from '../play/nudges.ts';
import { fetchBook } from '../make/book.ts';
import { buildThing } from '../make/build.ts';

import type { Nudge, Scene as NudgeScene } from '../play/nudges.ts';
import { Bringing } from './bringing.ts';
import { LIGHT } from '../ui/agent-words.ts';
import { Contributions } from './contributions.ts';
import { Feet } from './feet.ts';
import { LeakGame } from './leak.ts';
import { Meeting } from './meeting.ts';
import { Photo } from './photo.ts';
import { Others } from '../play/others.ts';
import { POST } from '../town/friends.ts';
import type { Other } from '../play/others.ts';
import { prepareOpeningSound, Sound } from '../play/sound.ts';
import { Gift } from './gift.ts';
import { LEANINGS, Taste } from '../play/taste.ts';
import { Link } from '../net/link.ts';
import { beaverLink, currentTown, linkedKey, usualTown } from '../net/town.ts';
import { createUi } from '../ui/ui.ts';
import type { AgentCard, ComposeKind, PanelData, PanelKind, Prompt, Tag, Ui } from '../ui/contract.ts';
import { BUILD, CONTROLS, ISLE, MAKERS, PEOPLE, ME, TOGETHER } from '../ui/words.ts';
import { LANTERNS, NEED, themeCalled } from '../../shared/together.ts';
import { lines as words } from './lines.ts';
import { Arrival as GateArrival } from './arrival.ts';
import { Cues } from './cues.ts';
import { nearest } from './interest.ts';
import type { Interest } from './interest.ts';
import { PlonkAct } from './plonk-act.ts';
import { keepSave, loadSave } from './save.ts';
import { offlineMoment } from './notebook.ts';
import { NOTEBOOK } from '../ui/words.ts';
import { Town } from './town.ts';
import { bankAt, gloomAt } from '../town/flume.ts';
import type { Flume } from '../town/flume.ts';
import { Makers } from './makers.ts';
import { Making } from './making.ts';
import { PutDown } from './put-down.ts';
import type { Around } from './put-down.ts';
import { GamePulse } from './pulse.ts';
import { Sailing } from './sailing.ts';
import type { QuestPlay } from '../quest/play.ts';
import type { NestPlay } from '../nest/play.ts';
import type { Reach } from '../../shared/nest.ts';
import type { PalmAt } from '../../shared/palm.ts';
import { SignBoard } from './sign-board.ts';
import { explainLog } from '../../shared/explain.ts';
import { noteOf, plainLog, SCALE } from '../../shared/log.ts';
import { MUSHROOMS } from '../../shared/flop.ts';
import { BELL, BOOM, DAM, damPoint, dockPoint, GATE, PLACES, RIDE_BURST, RIDE_LENGTH, rideAt, TREE } from '../../shared/plan.ts';
import { CROSS, facing, inPond, other, PACE, POND, rippleBeat, slotAt, slotBeat, SLOTS, stumpAt } from '../../shared/pond.ts';
import type { Arrival, Stump, Wave } from '../../shared/pond.ts';
import { MODES, PHRASES, PROTOCOL } from '../../shared/protocol.ts';
import type { Mode } from '../../shared/protocol.ts';
import { AWAY } from '../../shared/small.ts';
import { askSwitch, tellStay } from '../ui/switch.ts';
import type { Band, IsleCard, News, Offer, RimLog, ToYou, TownThing, Wish } from '../../shared/protocol.ts';

const V = (p: readonly [number, number, number]) => new Vector3(...p);
const NAMES = ['C', 'C sharp', 'D', 'D sharp', 'E', 'F', 'F sharp', 'G', 'G sharp', 'A', 'A sharp', 'B'];
/** A golden evening, blue hour, lantern night and dawn, every forty minutes, the same for everyone. */
const DAY = 40 * 60 * 1000;
const HAND = new Vector3();
/** Three islands the town made itself, so the lake is never quite empty. They say so. */
const TOWN_ISLES: IsleCard[] = [
  { id: 'rain-goes-home', name: 'The rain goes home', by: 'town', maker: 'the town', hue: 200, seed: 11, what: 'Rain falls up here. Sail between the trees.', door: 'open' },
  { id: 'room-for-one', name: 'Room for one', by: 'town', maker: 'the town', hue: 40, seed: 23, what: 'Small and quiet. One chair.', door: 'open' },
  { id: 'no-ducks-here', name: 'No ducks here', by: 'town', maker: 'the town', hue: 340, seed: 37, what: 'There are no ducks here.', door: 'open' },
];
/** Spare logs, by the south steps. */
const PILE = new Vector3(-3.1, 0, 11.6);

export class Game {
  readonly homes: HomeController;
  readonly pulse: GamePulse;
  readonly stage: Stage;
  readonly town: Town;
  readonly me: Me;
  readonly ui: Ui;
  readonly link: Link;
  readonly eye: Eye;
  readonly ears = new Sound();
  readonly others = new Others();
  readonly meeting = new Meeting(this);
  readonly photo: Photo;
  readonly contributions = new Contributions(this);
  /** Slides, leaves, slings and clouds, out in the valley. */
  readonly feet = new Feet(this);
  /** One Leak Too Many, on the dam. */
  readonly leak = new LeakGame(this);
  readonly folk = new FolkDraw();
  readonly save = loadSave();
  private forgotten = false;
  readonly taste = new Taste(this.save.taste ?? undefined);
  readonly morning = new Gift(this);
  readonly cues = new Cues();
  readonly beaver: Beaver;
  readonly light: Caddis;
  readonly making: Making;
  readonly sailing: Sailing;
  private readonly input: Input;
  private readonly nudges = new Nudges();
  private readonly plonk: PlonkAct;
  /** The small stories of the valley. They arrive with it. */
  quests: QuestPlay | null = null;
  /** The top of the tree, where the valley lies in a nest. */
  nest: NestPlay | null = null;
  private readonly sign: SignBoard;
  readonly flopJudges: FlopJudges;

  rim: RimLog[] = [];
  bands: Band[] = [];
  things: TownThing[] = [];
  wishes: Wish[] = [];
  myId = '';
  myMark = 0;
  friends = false;
  room = '';
  private name = '';
  private logs = 0;
  private news: News[] = [];
  private isles: Extract<ToYou, { t: 'isles' }>['isles'] = [];
  private panel: PanelKind | null = null;

  phase: 'gate' | 'ride' | 'town' | 'isle' = 'gate';
  private time = 0;
  private strain = 0;
  private pressing = false;
  private firstFall = false;
  private flights = 0;
  private walkHint = Infinity;
  private landedAt = 0;
  private still = 0;
  private sentAt = 0;
  /** Where I last said I was, and until when to go on saying so after a leap: the room follows at its own pace. */
  private toldAt: readonly number[] = [0, 0, 0];
  private tellUntil = 0;
  private sentKey = '';
  private lens = 0;
  private stare: { shot: () => Shot; until: number } | null = null;
  private chew: Chew | null = null;
  private carried: Chew | null = null;
  /** The log on its way into a gap, until the town answers. */
  private sent: Chew | null = null;
  private readonly down = new PutDown();
  current: Interest | null = null;
  readonly dismissed = new Map<string, number>();
  private nudge: { n: Nudge; since: number } | null = null;
  lead: { to: Vector3; until: number } | null = null;
  private paw: { with: string; leading: boolean } | null = null;
  private asked: string[] = [];
  private lately: string[] = [];
  private says: { id?: string; text: string; until: number } | null = null;
  private lightSays: { text: string; until: number } | null = null;
  private stepped = 0;
  private hourAt = 0;
  private sky = 1;
  private readonly arrival = new GateArrival();
  private taught = false;
  private wetAt = -99;
  private offer: Offer | null = null;

  private readonly root: HTMLElement;
  constructor(canvas: HTMLCanvasElement, root: HTMLElement, flume?: Flume, carved?: Map<string, Promise<void>>, stage = new Stage(canvas)) {
    this.root = root;
    let buildAt = performance.now();
    this.arrival.advance((window as unknown as {__early?:{progress:number}}).__early?.progress ?? 0);
    this.stage = stage;
    this.town = new Town(this.stage, flume, carved);
    performance.measure('opening-stage-flume', {start:buildAt,end:performance.now()}); buildAt=performance.now();
    this.eye = new Eye(this.stage.camera);
    this.eye.steady = this.save.settings.steady;
    this.homes = new HomeController(this.stage, canvas, {
      send: (m, travel) => this.link.send({ t: 'home', ...m, travel }),
      clock: () => this.link.now,
      me: () => this.myId,
      name: () => this.name,
      neighbours: () => [...this.others.all.values()].map(o => ({ id: o.person.id, name: o.person.name })),
      talk: text => this.tell(text),
      sit: (at, yaw) => { if (Math.hypot(this.me.at.x - at[0], this.me.at.z - at[2]) < 12) { this.me.place(...at, yaw); this.sit(); } },
      land: (at, yaw) => { this.me.place(...at, yaw); this.sentKey = ''; this.eye.cut(); },
      note: (note, at) => { this.ears.step(at, 'wood', .45); this.ears.log(note, at, .34); },
    });
    this.save.visits++;
    this.beaver = new Beaver({ fur: this.save.coat.fur, scarf: this.save.coat.scarf }); wear(this.beaver, this.save.coat.hat);
    this.light = new Caddis({ wings: 4, hue: 42, beat: 4, live: false });
    this.light.group.visible = false;
    this.stage.scene.add(this.beaver.group, this.light.group, this.others.group);
    this.stage.lamps.push(this.light.lamp);

    this.stage.scene.add(this.feet.flurry.mesh, this.feet.leaves.mesh);
    this.me = new Me({
      ...this.feet.events,
      bounce: (i) => { this.pulse.step('climbed-mushrooms'); this.town.flop?.bounce(i); this.ears.log(SCALE[i]!, this.p3(this.me.at), 0.7); },
      splash: (at, fall) => this.splashed(at, fall),
      land: (at, speed, on) => { this.landedAt = this.time; if (this.nest?.held.on) return; if (speed > 5) { this.ears.slap(this.p3(at), Math.min(1, speed / 14), on === 'wood' ? 'wood' : 'ground'); this.eye.jolt = Math.min(1, speed / 16); if (speed > 10) this.ears.voice(this.p3(at), 'yelp'); } },
      slap: (hold) => this.slapped(hold),
      hop: () => { this.pulse.step('first-jump'); this.done('jump-key'); this.ears.voice(this.p3(this.me.at), 'effort'); },
      launch: () => { this.ears.voice(this.p3(this.me.at), 'yelp'); this.flights++; this.taste.saw('jump'); },
    });
    this.me.at.set(GATE.x, GATE.y, GATE.z);
    this.me.yaw = GATE.yaw;
    this.beaver.onStep = () => { if (this.me.speed > 0.4 && !this.me.inAir) this.ears.step(this.p3(this.me.at), this.me.inWater ? 'water' : this.me.outside && this.me.snow > 0.5 ? 'snow' : this.town.walk.floor(this.me.at.x, this.me.at.z, this.me.at.y).on, this.me.speed); };

    performance.measure('opening-beaver-light', {start:buildAt,end:performance.now()}); buildAt=performance.now();
    this.photo = new Photo(this, root);
    this.ui = createUi(root, {
      photo: () => void this.photo.take(),
      swap: (n) => { const other = this.save.others?.[n]; if (other) this.become(other.key); },
      build: (what, id) => this.contributions.act(what, id),
      meet: (what, id, text) => this.meeting.act(what, id, text),
      jump: () => this.jump(), jumpRelease: () => this.me.jumpRelease(), use: () => this.use(), light: () => this.openLight(),
      press: () => this.press(), release: () => this.release(), quiet: () => this.slipIn(),
      choose: (_p, choice) => this.pick(choice),
      ghost: (taken) => (taken ? this.takeNudge() : this.dropNudge()),
      submit: (kind, text, share) => this.submit(kind, text, share),
      backWish: (id) => this.link.send({ t: 'wish-paw', id }),
      composeChoice: (kind, choice) => this.making.choose(kind, choice),
      composeClose: () => this.making.close(),
      open: (panel) => panel === 'isle' ? this.sailing.ask('list') : this.open(panel), close: () => this.open(null),
      reportLine: line => {
        this.link.send({ t: 'chat-report', id: line.id });
        this.meeting.act('hide', line.by);
      },
      phrase: (n) => { this.link.send({ t: 'phrase', n }); if (!this.ui.chat.live) this.open(null); },
      setting: (key, value) => {
        this.save.settings = { ...this.save.settings, [key]: value };
        if (key === 'chat') {
          this.link.remember({ chat: !!value });
          if (this.link.state === 'live') this.link.send({ t: 'chat-show', yes: !!value });
        }
        if (key === 'pulse') {
          this.pulse.setting(!!value);
          if (!value && this.link.state === 'live' && !this.friends) this.link.send({ t: 'pulse-off' });
        }
        this.applySettings();
        if (key === 'quality') { const u = new URL(location.href); u.searchParams.set('q', String(value)); location.href = u.href; }
        this.refresh();
      },
      dress: (coat, name) => { this.save.coat = coat; if (name) this.save.name = name; this.beaver.dress({ fur: coat.fur, scarf: coat.scarf }); wear(this.beaver, coat.hat); this.done('looks'); this.link.send({ t: 'coat', coat, name }); this.keep(); this.refresh(); },
      agent: (what, text) => this.agentAsk(what, text), borrow: (text, hat) => this.bringing.borrow(text, hat),
      isle: (what, text) => this.sailing.ask(what, text),
      sail: (isle) => this.sailing.sail(isle),
      bead: (id, what) => { if (what === 'not-me') this.taste.correct(id, 'not-me'); if (what === 'forget-all') this.taste.forget(); if (what === 'stop') this.taste.stop(); if (what === 'start') this.taste.start(); this.morning.privacy(what); this.wear(); this.keep(); this.refresh(); },
      copied: (what) => this.ui.line(words.copied[what]),
    });
    performance.measure('opening-ui', {start:buildAt,end:performance.now()});
    this.input = new Input(canvas, this.ui, {
      jump: () => this.jump(), jumpRelease: () => this.me.jumpRelease(), light: () => this.openLight(),
      press: () => this.press(), release: () => this.release(),
      choose: (n) => { if(n === 1 && this.chew) { this.endChew(); return; } const c = this.current?.choices[n - 1]; if (c) this.pick(c.id); },
      accept: () => { if (!this.nudge) return false; this.takeNudge(); return true; },
      escape: () => { if (this.panel) this.open(null); else if (this.making.active) this.making.close(); else if (this.current) { this.dismissed.set(this.current.id, this.time + 20); this.show(null); } else this.open('menu'); },
      point: (x, y) => this.point(x, y),
      talk: () => { if (this.phase === 'town' || this.phase === 'isle') this.open('say'); },
    });
    this.wireChewing(canvas);

    this.plonk = new PlonkAct({
      bell: (s) => this.ring(s), splash: (at, size) => { this.town.pond.splash(at.x, at.z, size); this.ears.splash(this.p3(at), size); }, hat: () => this.making.tossHat(),
    });
    this.making = new Making(this);
    this.homes.onGo = () => this.open('build'); this.homes.onMake = () => this.contributions.act('thing');
    this.sailing = new Sailing(this);
    this.sign = new SignBoard();
    this.flopJudges = new FlopJudges();
    this.town.group.add(this.flopJudges.board.group);
    const linked = this.keyFromLink();
    if (linked && linked !== this.save.key) askSwitch(root, this.save.key ? this.save.name ?? '' : null, () => this.become(linked));
    this.link = new Link({ key: this.save.key, name: this.save.name, coat: this.save.borrowed ? null : this.save.coat, room: new URLSearchParams(location.search).get('meet'), hidden: [...this.meeting.hidden], chat: this.save.settings.chat !== false, come: this.meeting.come }, (m) => this.hear(m), (state) => { if (state === 'lost') { this.meeting.lost(); this.ui.chat.reset(''); this.others.clear(); this.ui.data(this.data()); } });
    this.pulse = new GamePulse(m => this.link.pulse(m), () => this.save.settings.pulse !== false && !this.forgotten, this.save.visits > 1, this.save.last);
    this.link.sent = m => this.pulse.sent(m);
    window.addEventListener('beaver-forgotten',()=>{this.forgotten=true;this.ui.chat.reset('');this.says=null;this.morning.privacy('forget-all');this.sailing.forgetShelf(this.myId);this.link.forget();});

    U.uIgnite.value = 0;
    this.stage.setHour(0.5);
    this.stage.focus.copy(this.me.at);
    this.ui.hud(false);
    this.ui.button({ label: words.hold, icon: 'paw', charge: 0, small: words.slipIn });
    this.stage.onTick((dt) => this.tick(dt));
    this.stage.before.push(() => { this.town.mirror(this.stage.camera.position); this.sailing.mirror(); });
    void this.open_();
  }

  /** The gatehouse first. The town is built while the player leans on the log. */
  private async open_(): Promise<void> {
    await this.stage.prepare(this.stage.scene);
    this.stage.start();
    this.arrival.advance(0.18);
    await this.town.build((p) => this.arrival.advance(0.18 + p * 0.76));
    const folkAt = performance.now();
    await this.folk.build();
    performance.measure('build-folk',{start:folkAt,end:performance.now()});
    // Nothing joins the picture before the graphics driver knows it.
    for (const thing of [this.folk.group, this.gift.mesh, ...this.pile.map((l) => l.mesh)]) await this.stage.prepare(thing);
    this.town.group.add(this.folk.group);
    await sliced(this.settling());

    await prepareOpeningSound();
    await sliced(this.ears.prepare());

    const rideLog = this.beaver.prepareRide();
    // What the first moment in town would otherwise make on the spot: your light, and everything you could walk up to.
    const light = await inTurn(() => shapeCaddis());
    await inTurn(() => this.interests());
    await this.stage.prepare(light);
    await this.stage.prepare(this.stage.scene);
    // Exercise both water targets, shadow depths and post passes before accepting a ride.
    const warm = new WebGLRenderTarget(1, 1);
    for (const y of [GATE.y + 2, 3]) {
      const at = this.stage.camera.position.clone(), turn = this.stage.camera.quaternion.clone();
      this.stage.camera.position.set(0, y, 16);
      this.stage.camera.lookAt(0, 3, -12);
      this.stage.camera.updateMatrixWorld();
      rideLog.visible = true;
      this.town.mirror(this.stage.camera.position);
      this.stage.picture.render(this.stage.scene, this.stage.camera, warm);
      rideLog.visible = false;
      this.stage.gl.setRenderTarget(null);
      this.stage.camera.position.copy(at); this.stage.camera.quaternion.copy(turn);
      this.stage.camera.updateMatrixWorld();
      await new Promise<void>(ok => requestAnimationFrame(() => setTimeout(ok, 0)));
    }
    warm.dispose();
    this.eye.cut();
    this.arrival.finish();
    nowPlaying();
    if (this.arrival.requested === 'quiet') this.slipIn();
    else if (this.arrival.requested === 'ride') this.go();
    void fetchBook().catch(() => undefined);
    void this.homes.view.stock();
    void this.leak.build();
    void this.town.outward().then((v) => { void this.makers.road.open(); return v; }).then(() => Promise.all([import('../quest/play.ts'), import('../nest/play.ts')])).then(([{ QuestPlay }, { NestPlay }]) => { this.quests = new QuestPlay(this); if (this.town.nest) this.nest = new NestPlay(this, this.town.nest); });
  }

  // ---- arriving -------------------------------------------------------------------------------------------------

  private readonly gift = new LogMesh(plainLog(2));
  private readonly pile = [0, 1, 4].map((wood) => new LogMesh(plainLog(wood)));
  private giftDrift = 0;
  /** A log on the water with your name on it, or rather without one. */
  private driftLog(dt: number): void {
    // The spare timber sits between the camera and the log in our paws.
    const clear = (this.chew || this.carried) && this.me.at.distanceTo(PILE) < 2.6;
    for (const log of this.pile) log.mesh.visible = !clear;
    const m = this.gift.mesh, want = this.town.built && this.phase === 'town' && !this.save.done.includes('log') && this.flights >= 2 && !this.chew && !this.carried && this.gaps().some((g) => g.ok);
    m.visible = want;
    if (!want) { this.giftDrift = 0; return; }
    this.giftDrift = Math.min(1, this.giftDrift + dt * 0.16);
    const k = 1 - (1 - this.giftDrift) ** 2, z = this.me.at.z < 0 ? -1 : 1, x = 1.6 + (0.62 - 1.6) * k, at = z * (1.5 + (6.15 - 1.5) * k), y = (this.town.pond.surface(x, at) ?? POND.water) + 0.02;
    m.position.set(x, y, at); m.rotation.set(Math.sin(this.time * 0.9) * 0.25, 0.5 + Math.sin(this.time * 0.4) * 0.3, Math.sin(this.time * 1.3) * 0.06);
  }

  private settleIn(): void { finish(this.settling()); }
  private *settling(): Generator<void> {
    if (!this.pile[0]!.mesh.parent) this.pile.forEach((l, i) => { l.mesh.position.set(PILE.x + (i === 2 ? 0 : (i - 0.5) * 0.06), [0.21, 0.21, 0.575][i]!, PILE.z + [-0.225, 0.225, 0][i]!); l.mesh.rotation.set(i, 0.25 + i * 0.05, 0, 'YXZ'); this.town.group.add(l.mesh); });
    if (!this.gift.mesh.parent) this.town.group.add(this.gift.mesh);
    this.plonk.attach(this.town.plonk);
    this.town.pond.hueOf = (by) => this.rim.find((l) => l.by === by)?.mark ?? null;
    this.town.pond.setRim(this.rim);
    this.town.tree.setBands(this.bands);
    yield;
    this.town.far.set(this.isles);
    yield;
    this.town.village.wishTags(this.wishes.length);
    yield;
    this.sign.attach(this.town.village.group);
    this.sign.write(this.logs, this.contributions.data.together ?? null);
    yield;
    this.town.floats.set(this.contributions.data.together?.finished ?? 0);
    this.making.setThings(this.things);
    this.making.hatAtLast();
    const late = this.ahead; this.ahead = [];
    for (const m of late) this.hear(m);
  }
  /** What happened in town while it was still being built here. */
  private ahead: ToYou[] = [];

  private use(): void {
    if (this.phase === 'gate') { this.press(); return; }
    if (this.chew) { this.endChew(); return; }
    const c = this.current?.choices[0]; if(c) this.pick(c.id);
  }
  private jump(): void {
    if(this.phase === 'gate') { this.press(); return; }
    if(this.chew || this.making.active || this.leak.jump() || this.nest?.jump() || (this.phase === 'town' && this.quests?.jump())) return;
    this.me.jump();
  }
  private openLight(): void {
    if(this.phase !== 'town' && this.phase !== 'isle') return;
    this.show(null);
    this.meetLight();
    // One that listens hears you here. Any other is written to where it lives, and the paper says how.
    if (this.agent.state === 'here' && this.agent.listens) { this.open(null); this.making.talk(); return; }
    if (this.agent.state !== 'none' || this.agent.door) { this.open('agent'); return; }
    // Nobody lives in it yet. It is still good company: it knows the way to nine places.
    this.open(null);
    this.pinned = this.time + 20;
    this.show({ id: 'my-light', kind: 'perch', at: this.light.group.position, r: 60, text: words.light.text, small: words.light.small, choices: [{ id: 'show', label: words.light.show }, ...this.morning.pocket, { id: 'agent', label: words.light.invite }, { id: 'beads', label: words.light.guesses, quiet: true }, { id: 'hush', label: words.light.hush, quiet: true }],
      pick: (c) => { if (c === 'gifts') this.morning.pockets(); if (c === 'show') this.showSight(); if (c === 'agent') this.open('agent'); if (c === 'beads') this.open('beads'); } });
  }
  /** Fly ahead to somewhere they have not been shown, the closest first. */
  private showSight(): void {
    if (this.phase === 'isle') { this.open('lake'); return; }
    const far = (at: readonly [number, number, number]) => Math.hypot(at[0] - this.me.at.x, at[2] - this.me.at.z);
    const next = words.sights.filter(([place]) => !this.save.done.includes(`sight-${place}`)).map(([place, says]) => ({ place, says, at: WHERE[place] })).filter((q) => far(q.at) > 4).sort((a, b) => far(a.at) - far(b.at))[0];
    if (!next) { this.lightTalk(words.light.again); this.save.done = this.save.done.filter((d) => !d.startsWith('sight-')); this.keep(); return; }
    this.done(`sight-${next.place}`);
    this.lead = { to: V(next.at), until: this.time + 75 };
    this.lightTalk(next.says);
    this.ears.companion(this.p3(this.light.group.position), 'chirp');
  }
  private press(): void {
    this.ears.wake();
    if (this.phase === 'gate') {
      this.arrival.request('ride');
      this.ui.button({label: words.nearly, icon:'paw', charge:this.arrival.progress});
      if(this.arrival.ready) this.go();
      return;
    }
    if (this.chew || this.making.active || this.leak.press()) return;
    if (this.carried) { this.putDown(); return; }
    if (this.nest?.press()) return;
    if (this.phase === 'town' && this.quests?.press()) { this.pressing = this.me.holding !== null; return; }
    this.pressing = true;
    if(this.save.settings.tapToHold && this.me.holding !== null) { this.me.release(); this.pressing=false; return; }
    this.me.press();
  }
  private release(): void {
    if (this.nest?.release()) return;
    if (!this.pressing) return;
    this.pressing = false;
    if (this.save.settings.tapToHold && this.me.holding !== null && this.me.holding < 0.5) return;
    this.me.release();
  }

  private go(): void {
    if (this.phase !== 'gate' && this.phase !== 'town') return;
    // Somebody is waiting out there. The ride can wait too.
    if (this.phase === 'gate' && this.meeting.called) { this.slipIn(); return; }
    this.pulse.step('let-go');
    this.phase = 'ride';
    this.firstFall = true;
    this.ears.roar();
    this.town.flume.open();
    this.eye.jolt = 1;
    this.me.startRide();
    this.ui.button(null);
    this.show(null);
  }

  /** The quiet way in: a stair, a dark evening, nobody looking. */
  private slipIn(): void {
    if (this.chew) { this.chew.log = plainLog(this.chew.log.wood); this.endChew(); return; }
    if (this.phase !== 'gate') return;
    this.pulse.step('skipped-ride');
    this.ears.wake();
    this.arrival.request('quiet');
    this.ui.button({label:words.nearly,icon:'paw',charge:this.arrival.progress});
    if (!this.arrival.ready) return;
    this.phase = 'town';
    this.me.place(-2.6, 0, 12.4, Math.PI);
    this.eye.yaw = Math.PI; this.eye.cut();
    U.uIgnite.value = 1;
    this.ui.hud(true);
    this.arrived();
  }

  private splashed(at: Vector3, fall: number): void {
    const dive = this.me.diving && inPond(at.x, at.z, 0.1);
    if (dive) { this.pulse.step('flopped'); this.flopJudges.splash(this.time, true); }
    const flat = this.me.mode === 'flop' ? 1 : Math.abs(Math.sin(this.me.pitch));
    const here = this.p3(at), size = dive ? splashSize(flat) : Math.min(1.8, 0.22 + fall * 0.06 * (['flop', 'fling'].includes(this.me.mode) ? 1 : 0.4));
    if (this.phase === 'isle') this.sailing.splash(at, size); else if (inPond(at.x, at.z, 0.1)) this.town.pond.splash(at.x, at.z, size); else if (this.phase === 'town') this.feet.splash(at, size);
    this.ears.splash(here, size);
    if (dive) { this.lens = size * 0.14; this.eye.jolt = size * 0.44; }
    else if (fall > 1) { this.lens = Math.min(1, fall / 6); this.eye.jolt = Math.min(1, fall / 9); }
    this.taste.saw('swim');
    if (this.firstFall) {
      // The belly-flop is the first slap. Your arrival plays the pond.
      this.firstFall = false;
      this.phase = 'town';
      this.lens = 0.85;
      this.eye.cut();
      this.eye.yaw = Math.PI; this.eye.pitch = 0.16;
      this.me.climbOnto('A');
      this.ears.slap(here, 1, 'water');
      this.link.send({ t: 'slap', stump: 'A', x: 0, z: POND.f, beat: this.link.beat, hold: 0.95, off: 0 });
      this.ui.hud(true);
      setTimeout(() => this.town.flume.reset(), 4000);
      this.arrived();
    } else if (fall < 15 && fall > 1.2 && inPond(at.x, at.z, 0.1)) this.link.send({ t: 'slap', stump: null, x: at.x, z: at.z, beat: this.link.beat, hold: Math.min(1.2, fall / 6), off: 0 });
  }

  private greetAt = Infinity;
  private arrived(): void {
    this.greetAt = this.time + 2.5;
    this.light.group.visible = true;
    this.light.group.position.copy(this.me.at).add(new Vector3(-0.62, 1.52, 0));
    this.meeting.arrived();
    this.contributions.arrived();
    this.save.rode = true;
    this.keep();
    if (this.news.length) this.cues.at(this.link.beat + 26, () => { const n = this.news[0]; if (n) { this.lightTalk(n.text); if (n.go) this.lead = { to: V(n.go), until: this.time + 40 }; } });
  }

  // ---- the pond -------------------------------------------------------------------------------------------------

  private slapped(hold: number): void {
    this.done('tail-key');
    const { me } = this, stump = me.stump, at = this.p3(me.at), force = Math.min(1, 0.4 + hold * 0.6);
    this.note('slap');
    this.link.send({ t: 'meet-slap' });
    this.pulse.step('first-slap');
    this.quests?.slapped(hold);
    if (this.phase === 'isle') { this.ears.slap(at, force, me.inWater ? 'water' : 'ground'); this.sailing.hear('slap', me.at); if (me.inWater) this.sailing.splash(me.at, force); return; }
    if (me.inWater && !stump && !inPond(me.at.x, me.at.z, 0.8)) { this.ears.slap(at, force, 'water'); this.feet.slapWater(me.at, me.yaw, force); }
    else if (stump || me.inWater) {
      const [sx, sz] = stump ? stumpAt(stump) : [me.at.x, me.at.z];
      this.link.send({ t: 'slap', stump, x: me.at.x, z: me.at.z, beat: this.link.beat, hold, off: Math.hypot(me.at.x - sx, me.at.z - sz) });
      this.ears.slap(at, force, 'water');
      if (inPond(me.at.x, me.at.z)) this.town.pond.splash(me.at.x + Math.sin(me.yaw) * -0.5, me.at.z + Math.cos(me.yaw) * -0.5, 0.35 + force * 0.3);
    } else {
      this.ears.slap(at, force, this.town.walk.floor(me.at.x, me.at.z, me.at.y).on === 'wood' ? 'wood' : 'ground');
      this.making.hear('slap', me.at);
    }
    this.eye.jolt = Math.max(this.eye.jolt, force * 0.35);
  }

  private playWave(w: Wave): void {
    const { pond } = this.town, beat = this.link.beat;
    pond.wave(w);
    for (const log of this.rim) {
      const at = w.at + slotBeat(log.slot, w.from) - beat;
      if (at > -0.3) this.ears.log(noteOf(log.log.cut), this.p3(pond.logPoint(log.slot)), Math.min(1, 0.35 + w.q * 0.4), Math.max(0, at * 0.6));
    }
    const lands = w.at + CROSS, stump = other(w.from), [sx, sz] = stumpAt(stump);
    this.cues.at(lands - 2.6, () => this.ears.closing([sx, POND.water, sz], 2.6 * 0.6));
    this.making.wave(w);
  }

  private arrive(a: Arrival, who: string[]): void {
    const { pond, plonk: _ } = this.town, [sx, sz] = stumpAt(a.stump), at: [number, number, number] = [sx, POND.water, sz];
    pond.dropWave(a.wave.id);
    if (a.next) this.playWave(a.next);
    if (a.result === 'returned') { this.note('rally'); this.ears.splash(at, 0.5); return; }
    pond.column(a.stump, a.height);
    this.ears.whomp(at, Math.min(1, a.height / 8));
    if (a.result === 'big-wet') {
      pond.wet();
      this.wetAt = this.time;
      this.lens = 1; this.eye.jolt = 1;
      this.ears.hush(true);
      this.cues.at(this.link.beat + 7, () => { this.ears.frog([sx + 2, POND.water, 0]); this.ears.hush(this.save.settings.quietPond); });
    }
    // Nobody gets thrown with a log in their teeth. They only get wet.
    if (this.chew) this.lens = 0.4;
    else if (who.includes(this.myId)) { this.pulse.step('was-thrown'); this.me.thrown(a.height); }
    else if (a.result === 'big-wet' && inPond(this.me.at.x, this.me.at.z, 0.6)) this.me.thrown(4);
    if (a.stump === 'B' && !who.length) this.plonk.fly(a.height, a.wave.id);
  }

  ring(strength: number): void {
    this.town.flume.ring(strength);
    this.ears.bell([BELL.x, BELL.lip + 0.5, BELL.z], strength);
    this.town.tree.shiver(strength * 0.35);
  }

  // ---- news from the room ----------------------------------------------------------------------------------------

  private hear(m: ToYou): void {
    if (m.t === 'home-row' || m.t === 'home-plot' || m.t === 'home-offer' || m.t === 'home-line' || m.t === 'home-land') { this.homes.receive(m); return; }
    if (m.t === 'no' && m.what === 'home') { this.homes.refused(m.why); return; }
    if (m.t === 'quest') { this.quests?.hear(m); return; }
    if (m.t === 'reach') { this.others.reach(m, this.time); return; }
    if (m.t === 'palm') { this.nest?.held.theirs.hear(m); return; }
    if (m.t === 'gust') { if (m.by !== this.myId) this.nest?.gustFrom(m.x, m.z, m.a, m.power); return; }
    this.pulse.hear(m, this.link.state === 'live');
    // Others play on while you are still arriving. What lasts is kept until there is a pond to put it in. A splash you could not see is just gone.
    if (!this.town.built) {
      if (m.t === 'ripple' || m.t === 'arrive') return;
      if (m.t === 'rim' || m.t === 'raise' || m.t === 'gone' || m.t === 'hat' || m.t === 'wish') { this.ahead.push(m); return; }
      if (m.t === 'welcome') this.ahead = [];
    }
    switch (m.t) {
      case 'made': this.contributions.receive(m); this.refresh(); break;
      case 'leak': this.leak.receive(m); break;
      case 'together': {
        const { t: _, done, ...now } = m, name = themeCalled(done?.theme)?.name, was = this.contributions.data.together, theme = themeCalled(now.theme);
        this.contributions.data = { ...this.contributions.data, together: now };
        if (this.town.built) { this.sign.write(this.logs, now); this.town.floats.set(now.finished); }
        // Everybody hears it, wherever they are. The bell is the town's own yes.
        if (done && name) {
          const lantern = now.finished <= LANTERNS;
          if (this.phase === 'town') this.ring(1);
          this.cues.at(this.link.beat + 3, () => {
            this.ui.line(TOGETHER.done(name, done.makers) + (lantern ? ` ${TOGETHER.lantern}` : ''), 10);
            // Look at the new light together, unless somebody has their paws full.
            if (lantern && this.phase === 'town' && !this.panel && !this.making.active && !this.chew && !this.asking && this.me.state !== 'ride') this.stare = { shot: () => ({ at: V([-5.4, 3.7, 7.6]), to: V([0, 0.7, -0.6]), hold: 3 }), until: this.time + 5 };
          });
        } else if (theme && was && now.theme === was.theme && now.have > was.have && this.time - this.placedAt < 5) this.cues.at(this.link.beat + 7, () => this.ui.line(TOGETHER.counted(theme.name, now.have, NEED), 7));
        this.refresh();
        break;
      }
      case 'meet-pair': this.meeting.paired = m.with; if (!m.with) this.paw = null; this.refresh(); break;
      case 'meet-wave': case 'meet-high': case 'meet-judge': case 'meet-card': this.meeting.gesture(m, this.time); break;
      case 'meet-coming': this.meeting.coming(m.by); break;
      case 'come-to': this.meeting.calledTo(m); break;
      case 'meet-trip': void this.meeting.trip(m); break;
      case 'presence': this.meeting.presence(m.count, m.lastLeft); this.ui.data(this.data()); break;
      case 'folk': this.folk.receive(m.folk); break;
      case 'folk-answer': this.folk.reply(m.who,m.text,m.ai); if(!this.folk.bodies[m.who] || this.folk.bodies[m.who]!.group.position.distanceTo(this.me.at)>6)this.ui.line(m.text,9); break;
      case 'welcome': {
        this.ui.chat.reset(m.you.id);
        this.says = null;
        this.myId = m.you.id; this.name = m.you.name; this.room = m.room; this.friends = m.friends; this.rim = m.rim; this.bands = m.bands; this.things = m.things; this.wishes = m.wishes; this.isles = [...TOWN_ISLES, ...m.isles]; this.news = this.freshNews(m.news); this.logs = m.logs;
        this.save.key = m.key;
        // They arrive looking the way the town remembers them, not the way this browser was dressed.
        if (this.save.borrowed) { this.save.coat = m.you.coat; this.save.name = m.you.name; delete this.save.borrowed; this.beaver.dress({ fur: m.you.coat.fur, scarf: m.you.coat.scarf }); wear(this.beaver, m.you.coat.hat); }
        this.sailing.belongTo(m.you.id); this.morning.welcome(); this.keep();
        this.agent.friends = m.friends; this.tellUi();
        this.others.clear();
        for (const p of m.people) if (p.id !== this.myId) this.others.join(p);
        this.meeting.welcome(m);
        this.making.setHat(m.hat);
        this.sailing.sync(m.own, m.removed, true);
        if (this.town.built) this.settleIn();
        for (const w of m.waves) if (this.town.built) this.playWave(w);
        this.refresh();
        this.afterRoom?.(); this.afterRoom = null;
        this.quests?.hello();
        break;
      }
      case 'join': {
        // Someone already here means only that their light came or went.
        const known = this.others.all.has(m.person.id);
        if (m.person.id === this.myId || this.meeting.hidden.has(m.person.id)) break;
        if (known) { const o = this.others.all.get(m.person.id); if (o) o.person.naps = m.person.naps; this.others.companion(m.person.id, m.person.companion); } else { this.others.join(m.person); this.ears.voice(m.person.at, 'hello'); }
        this.refresh();
        break;
      }
      case 'leave': this.others.leave(m.id); if (this.paw?.with === m.id) this.paw = null; this.refresh(); break;
      case 'place': {
        const o = this.others.all.get(m.id);
        if (!o) break;
        o.person.place = m.where; o.seen.length = 0;
        if (m.where === AWAY) { if (this.paw?.with === m.id) { this.paw = null; this.ui.line(words.isle.apart(o.person.name), 6); } break; }
        if (m.where !== null && m.where === this.sailing.where) this.sailing.follow(m.where, m.isle);
        else if (this.paw?.with === m.id && !this.paw.leading) this.sailing.follow(m.where, m.isle);
        else if (this.friends && m.where && this.phase === 'town') { this.pinned = this.time + 14; this.show({ id: `after${m.id}`, kind: 'paw', at: this.me.at.clone(), r: 60, text: words.person.sailed(o.person.name, m.isle?.name), choices: [{ id: 'yes', label: words.person.after }, { id: 'no', label: words.notNow, quiet: true }], pick: (c) => { if (c === 'yes') this.sailing.follow(m.where, m.isle); } }); }
        break;
      }
      case 'flops': this.flopJudges.receive(m.flop, m.best, m.dusk); break;
      case 'isle-earth': this.sailing.shaped(m.id, m.patch, m.at, m.by); break;
      case 'moves': this.others.moves(m.m, this.time); break;
      case 'coat': { const o = this.others.all.get(m.id); if (o) { o.person.name = m.name; o.person.coat = m.coat; o.beaver.dress({ fur: m.coat.fur, scarf: m.coat.scarf }); wear(o.beaver, m.coat.hat); } if (m.id === this.myId) this.name = m.name; break; }
      case 'wave': this.folk.flock?.scatter(0,0); if (this.town.built) this.playWave(m.wave); break;
      case 'ripple': {
        this.folk.flock?.scatter(m.ripple.x,m.ripple.z);
        if (!this.town.built) break;
        this.town.pond.ripple(m.ripple);
        const { by, q, x, z } = m.ripple;
        if (by !== this.myId && m.flat !== undefined) {
          // The room sends the ring at impact, well before the marks.
          this.flopJudges.splash(this.time, false);
          const size = splashSize(m.flat);
          this.town.pond.splash(x, z, size); this.ears.splash([x, POND.water, z], size);
        } else if (q >= 1 && by !== this.myId) {
          this.town.pond.splash(x, z, Math.min(1.8, q)); this.ears.splash([x, POND.water, z], q);
        }
        for (const log of this.rim) { const b = rippleBeat(m.ripple, log.slot); if (b !== null) this.ears.log(noteOf(log.log.cut), this.p3(this.town.pond.logPoint(log.slot)), 0.3 * Math.min(1.2, m.ripple.q + 0.4), Math.max(0, (m.ripple.at + b - this.link.beat) * 0.6)); }
        break;
      }
      case 'arrive': if (this.town.built) this.arrive(m.a, m.who); break;
      case 'rim': {
        this.rim = [...this.rim.filter((l) => l.slot !== m.log.slot), m.log]; this.logs++;
        this.town.pond.addLog(m.log); this.sign.write(this.logs);
        const at = this.p3(this.town.pond.logPoint(m.log.slot));
        this.ears.thunk(at, 1); this.ears.log(noteOf(m.log.log.cut), at, 0.9, 0.5);
        break;
      }
      case 'raise': {
        this.bands = [...this.bands, m.band];
        this.town.tree.setBands(this.bands); this.town.tree.shiver(1); this.ears.chord(1);
        this.rim = m.rim; this.town.pond.setRim(m.rim);
        this.ui.line(words.raised, 7);
        this.stare = { shot: () => ({ at: new Vector3(3, 5.5, 13), to: new Vector3(TREE.x, 14.5, TREE.z), hold: 2.2 }), until: this.time + 7 };
        break;
      }
      case 'kept': this.kept(m.what, m.id); break;
      case 'no': if (m.out) { this.turnedAway(m.why, m.out); break; } if (m.what === 'ping') break; this.ui.line(m.why, 6); if (m.what === 'leak') this.leak.refused(); this.making.refused(m.what); if (m.what === 'thing') this.morning.placed('town',false); if (m.what === 'log') { this.sent = null; this.ears.creak(this.p3(this.me.at), 0.5); } break;
      case 'thing': this.things = [...this.things.filter((t) => t.spot !== m.thing.spot), m.thing]; this.making.setThings(this.things); break;
      case 'gone': this.things = this.things.filter((t) => t.id !== m.id); this.rim = this.rim.filter((l) => l.id !== m.id); this.making.setThings(this.things); this.town.pond.setRim(this.rim); if (this.making.hatId === m.id) this.making.setHat(null); break;
      case 'hat': this.making.setHat(m.hat); break;
      case 'chat-start': case 'chat-open': case 'chat-remove': case 'chat-note': {
        const note = this.ui.chat.update(m, this.panel === 'say');
        if (note) this.ui.line(note, 12);
        if (m.t === 'chat-remove') {
          if (this.says?.id && m.ids.includes(this.says.id)) this.says = null;
          for (const o of this.others.all.values()) if (o.says?.id && m.ids.includes(o.says.id)) o.says = null;
        }
        if (m.t === 'chat-start') this.refresh();
        break;
      }
      case 'said': {
        if (this.meeting.hidden.has(m.by)) break;
        if (m.line) this.ui.chat.add(m.line, this.panel === 'say');
        if (m.by === this.myId && m.from === 'person') { if (m.line || !this.ui.chat.live) this.say(m.text, m.line?.id); break; }
        if (!m.line && m.by === this.meeting.paired && this.panel === 'people') this.ui.line(m.text, 8);
        if (m.from === 'companion') { if (m.by === this.myId) this.lightTalk(m.text); else { const o = this.others.all.get(m.by); if (o) o.says = { text: m.text, until: this.time + 6 }; } }
        else { this.others.say(m.by, m.text, this.time, m.line?.id); const o = this.others.all.get(m.by); if (o) this.ears.voice(this.p3(o.at), 'happy'); }
        break;
      }
      case 'paw': this.pawFrom(m.from, m.yes); break;
      case 'agent': this.bringing.news(m); break;
      case 'agent-said': this.lightTalk(m.text); this.ears.companion(this.p3(this.light.group.position), 'chirp'); break;
      case 'offer': this.offered(m.offer, m.back); break;
      case 'offer-gone': this.making.offerGone(m.id); break;
      case 'wish': this.wishes = [...this.wishes.filter((w) => w.id !== m.wish.id), m.wish]; this.town.village.wishTags(this.wishes.length); this.refresh(); break;
      case 'isle-home': void this.sailing.home().then(() => this.ui.line(m.why, 8)); break;
      case 'isles': this.sailing.sync(m.own, m.removed); this.isles = [...TOWN_ISLES, ...m.isles]; if (this.town.built) this.town.far.set(this.isles); this.refresh(); break;
      case 'news': this.news = this.freshNews(m.news); this.refresh(); break;
    }
  }

  private kept(what: string, id: string): void {
    if (what === 'report' && this.isles.some((i) => i.id === id)) { this.ui.line(ISLE.reported, 6); return; }
    if (what === 'undo') { this.ui.line(BUILD.undone, 4); this.refresh(); return; }
    if (what === 'meet-report') { this.meeting.reported(); return; }
    if(this.link.state==='alone'){
      const log=this.rim.find(l=>l.id===id);
      if(what==='log' && log)offlineMoment(NOTEBOOK.log(log.slot+1,NAMES[noteOf(log.log.cut) % 12]!));
      else if (what === 'thing' || what === 'plonk-hat') offlineMoment(NOTEBOOK.thing([...this.things].find((t) => t.id === id)?.thing.name ?? this.making.hatName ?? ''));
    }
    if (what === 'log') {
      const log = this.rim.find((l) => l.id === id);
      if (this.sent && this.sent === this.down.log) this.down.clear();
      this.sent = null;
      this.dropLog();
      // The first thing they ever leave here: say where it can be found again.
      if (!this.save.done.includes('log')) this.cues.at(this.link.beat + 17, () => this.ui.line(words.madeIt, 9));
      this.done('log');
      this.cues.at(this.link.beat + 3, () => {
        this.ui.line(words.logKept(this.logs), 8);
        // A drop falls from the bell, so your log is heard at once and nobody has to be asked.
        this.link.send({ t: 'slap', stump: null, x: 0, z: 0, beat: this.link.beat, hold: 0.5, off: 0 });
      });
      if (log) { const s = slotAt(facing(log.slot)); this.stare = { shot: () => ({ at: new Vector3(-s.x * 0.6, 3.6, s.z + 6), to: new Vector3(0, 0.9, s.z - 1), hold: 3 }), until: this.time + 5 }; }
      if (!this.save.done.includes('light')) this.cues.at(this.link.beat + 22, () => this.meetLight());
    } else { if (what === 'thing') this.morning.placed('town'); this.making.kept(what, id); }
  }

  // ---- logs -----------------------------------------------------------------------------------------------------

  startChew(wood: number): void {
    if (this.chew || this.carried) return;
    this.pulse.step('chewed-log');
    // A wave can leave us floating below the rim. Rest on the stump for the close-up.
    const side = this.me.inWater && this.pondSide();
    if (side) {
      const [x, z] = stumpAt(side);
      this.me.place(x, this.town.walk.floor(x, z, POND.water, 0.55).y, z, this.me.yaw);
    }
    this.me.state = 'held';
    this.me.mode = 'chew';
    // Turn to the open square, so the camera has room and the tree stands behind you.
    this.me.yaw = Math.atan2(this.me.at.x * 0.6 - 0.5, Math.max(1, this.me.at.z));
    this.chew = new Chew(wood, this.ears, (at) => this.chips(at));
    this.beaver.grip.add(this.chew.group);
    this.show(null);
    this.ui.button({ label: words.thatsIt, icon: 'bite', small: words.usePlain });
    this.ui.line(words.rub, 5);
    this.done('chewing');
  }
  /** The log in your paws, and the one under your teeth. */
  get log() { return this.carried?.log ?? null; }
  get underTeeth() { return this.chew?.log ?? null; }
  get clock(): number { return this.time; }
  /** The pond has thrown them, and they have come down again a while ago. */
  get hasFlown(): boolean { return this.flights > 0 && !this.me.inAir && this.time - this.landedAt > 5; }
  /** Nothing is asked, held, open or said just now. */
  readonly makers = new Makers(this);
  get quietNow(): boolean { return this.phase === 'town' && !this.nest?.aloft && !this.asking && !this.panel && !this.chew && !this.carried && !this.making.active && !this.ui.busy && !this.lightSays && !this.current && !this.lead && !this.stare && this.me.state === 'free' && !this.morning.greeting && !this.flopJudges.watching && !this.makers.busy && !this.makers.card(); }
  /** Seconds since somebody turned the view by hand. */
  get lookIdle(): number { return this.input.sinceLook; }
  /** Not right yet: back between the teeth with it. */
  rechew(): void { if (!this.carried || this.chew) return; this.chew = this.carried; this.carried = null; this.me.carrying = false; this.me.state = 'held'; this.me.mode = 'chew'; this.show(null); this.ui.button({ label: words.thatsIt, icon: 'bite', small: words.usePlain }); }
  private endChew(): void {
    if (!this.chew) return;
    this.carried = this.chew; this.chew = null;
    this.me.state = 'free'; this.me.carrying = true;
    this.taste.saw('chew', Math.min(4, this.carried.bites / 20));
    this.ui.line(words.carry, 6);
  }
  /** Out of your paws and onto the ground. It waits there, so nothing you made is lost by letting go. */
  private putDown(): void {
    const log = this.carried;
    if (!log) return;
    this.carried = null; this.me.carrying = false;
    this.show(null);
    this.down.lay(log, this.stage.scene, this.me.at, this.me.yaw, this.around, this.sailing.where);
    const at = this.p3(log.group.position);
    if (this.around.water(at[0], at[2]) !== null) this.ears.splash(at, 0.3); else this.ears.slap(at, 0.3, 'wood');
    this.dismissed.set('my-log', this.time + 1);
    this.ui.line(words.log.down, 5);
  }
  private pickUp(): void {
    if (this.chew || this.carried) return;
    this.carried = this.down.take();
    if (!this.carried) return;
    this.beaver.grip.add(this.carried.group);
    this.me.carrying = true;
    this.ears.ui('yes');
    this.ui.line(words.carry, 6);
  }
  private get around(): Around { return this.phase === 'isle' ? { walk: this.sailing.walk, water: (x, z) => this.sailing.water(x, z) } : { walk: this.town.walk, water: (x, z) => this.town.water(x, z), taken: PILE }; }
  private myLog(): Interest[] {
    const at = this.carried ? null : this.down.near(this.sailing.where);
    return at ? [{ id: 'my-log', kind: 'log', at, r: 2, weight: 0.3, text: words.log.mine, choices: [{ id: 'take', label: words.pick }], pick: () => this.pickUp() }] : [];
  }
  get now(): number { return this.time; }
  get plonkAct(): PlonkAct { return this.plonk; }
  get chewing(): boolean { return this.chew !== null; }
  /** The log in my paws, as the room wants to hear about it. */
  get heldLog(): import('../../shared/log.ts').LogShape | null { return this.carried?.log ?? null; }
  /** It went into something and stays there. */
  usedLog(): void { this.show(null); this.dropLog(); }
  /** It was thrown out of my paws and lies over there. */
  lostLog(at: Vector3, yaw: number): void { const log = this.carried; if (!log) return; this.carried = null; this.me.carrying = false; this.show(null); this.down.lay(log, this.stage.scene, at, yaw, this.around, this.sailing.where); }
  /** The light flies ahead to somewhere, or stays. */
  leadTo(at: readonly [number, number, number] | null, seconds: number): void { this.lead = at ? { to: V(at), until: this.time + seconds } : null; }
  dropLog(): void { this.carried?.dispose(); this.chew?.dispose(); this.carried = null; this.chew = null; this.me.carrying = false; if (this.me.state === 'held') this.me.state = 'free'; }
  private chips(at: Vector3): void { this.town.pond.chips?.(at); }

  private wireChewing(canvas: HTMLElement): void {
    const place = (x: number): number => {
      const c = this.chew!, l = c.group.localToWorld(new Vector3(-0.6, 0, 0)).project(this.stage.camera), r = c.group.localToWorld(new Vector3(0.6, 0, 0)).project(this.stage.camera);
      const nx = (x / innerWidth) * 2 - 1;
      return (nx - l.x) / (r.x - l.x);
    };
    canvas.addEventListener('pointerdown', (e) => { if (this.chew) { this.chew.down(e.clientX, e.clientY); } });
    canvas.addEventListener('pointermove', (e) => {
      const c = this.chew;
      if (!c?.held || !c.lastPoint) return;
      const far = Math.hypot(e.clientX - c.lastPoint.x, e.clientY - c.lastPoint.y);
      if (far < 3) return;
      c.rub(place(e.clientX), Math.min(60, far));
      c.lastPoint = { x: e.clientX, y: e.clientY };
    });
    for (const t of ['pointerup', 'pointercancel']) canvas.addEventListener(t, () => this.chew?.up());
  }

  /** The empty places a beaver could fill, and why not when it may not. */
  gaps(): { slot: number; ok: boolean; mine: boolean }[] {
    const taken = new Map(this.rim.map((l) => [l.slot, l]));
    return Array.from({ length: SLOTS }, (_, slot) => slot).filter((s) => !taken.has(s)).map((slot) => { const across = taken.get(facing(slot)); return { slot, ok: across?.by !== this.myId, mine: across?.by === this.myId }; });
  }

  // ---- what is in reach -------------------------------------------------------------------------------------------

  private interests(): Interest[] {
    const list: Interest[] = this.phase === 'isle' ? [] : this.myLog(), p = this.town.pond, add = (i: Interest) => list.push(i);
    if (this.phase === 'isle') return [...this.sailing.interests(), ...this.myLog()];
    // Once, just after landing: a name and looks of their own. Walking away is an answer too.
    if (!this.save.done.includes('looks') && this.time > this.greetAt && this.time < this.greetAt + 60 && this.still > 1 && !this.me.inWater && !this.carried)
      add({ id: 'looks', kind: 'me', at: this.me.at.clone(), r: 9, weight: 3, text: words.looks.text(this.name), small: words.looks.small, choices: [{ id: 'yes', label: words.looks.yes }, { id: 'no', label: words.looks.no, quiet: true }], pick: (c) => { this.done('looks'); this.dismiss(); if (c === 'yes') this.open('me'); } });
    if (this.carried) {
      for (const g of this.gaps()) {
        const s = slotAt(g.slot), at = new Vector3(s.x, POND.rim, s.z);
        add(g.ok ? { id: `gap${g.slot}`, kind: 'gap', at, r: 2.3, text: words.gap.open, choices: [{ id: 'shove', label: words.gap.shove }], pick: () => this.shove(g.slot) }
          : { id: `gap${g.slot}`, kind: 'gap', at, r: 1.6, text: words.gap.yours, choices: [{ id: 'send', label: words.gap.send }, { id: 'leave', label: words.gap.leave, quiet: true }], pick: (c) => this.sendGap(c) });
      }
      list.push(...this.leak.interests());
      list.push(...(this.quests?.whileCarrying() ?? []));
      return list;
    }
    if (this.quests && (this.quests.full || this.quests.seat || this.quests.lying)) return this.quests.interests();
    const high = this.nest?.interests();
    if (high) return high;
    const spare = this.gaps().some((g) => g.ok), ready = this.flights >= 2 || this.save.done.includes('log') || this.time - this.landedAt > 40;
    // The first one finds you: it drifts over and bumps your foot. After that they are stacked by the steps.
    const first = !this.save.done.includes('log') && !!this.pondSide();
    // Your own log comes first: beside it, nobody offers you a new one.
    if (spare && ready && (this.down.near(null)?.distanceTo(this.me.at) ?? 9) > 2.5) add({ id: 'log', kind: 'log', at: first ? this.gift.mesh.position : PILE, r: first ? 9 : 2.6, weight: this.save.done.includes('log') ? 0 : 0.9, text: first ? words.log.bump : words.log.text, small: words.log.small, choices: [{ id: 'chew', label: words.log.chew }, { id: 'no', label: words.notNow, quiet: true }], pick: (c) => (c === 'chew' ? this.startChew(Math.floor(Math.random() * 6)) : this.dismiss()) });
    for (const g of this.gaps()) if (g.mine) { const s = slotAt(g.slot); add({ id: `gap${g.slot}`, kind: 'gap', at: new Vector3(s.x, POND.rim, s.z), r: 1.7, text: words.gap.yours, choices: [{ id: 'send', label: words.gap.send }, { id: 'leave', label: words.gap.leave, quiet: true }], pick: (c) => this.sendGap(c) }); }
    for (const l of this.rim) add({ id: `log${l.slot}`, kind: 'rim-log', at: p.logPoint(l.slot), r: 1.15, text: l.by === 'river' ? words.rim.river : l.by === this.myId ? words.rim.mine : words.rim.theirs(l.maker), choices: [{ id: 'how', label: words.how }, { id: 'ring', label: words.rim.ring }], pick: (c) => { if (c === 'how') { this.taste.saw(`how:${l.slot}`); this.ui.line(explainLog(l.log, l.slot), 12); } else { this.taste.saw(`ring-log:${l.id}:${noteOf(l.log.cut)}`); this.ears.log(noteOf(l.log.cut), this.p3(p.logPoint(l.slot)), 0.8); } } });
    add(this.meeting.bellInterest());
    add(this.contributions.board());
    if (this.phase === 'town') { const q = MUSHROOMS[0]!; add({ id: 'flop-up', kind: 'sign', at: new Vector3(q.at[0], 0, q.at[2]), r: 3.4, text: words.flop.lift, small: words.flop.liftSmall, choices: [{ id: 'up', label: words.flop.up }, { id: 'climb', label: words.flop.climb, quiet: true }], pick: (c) => { this.dismiss(); if (c !== 'up') return; this.me.place(BOOM.from[0], BOOM.from[1], BOOM.from[2] + 1.2, 0); this.eye.yaw = 0; this.eye.cut(); this.ui.line(words.flop.jump.replace('\n', ' '), 7); } }); }
    const { perch, wishTree, steward, fire } = PLACES;
    if (this.agent.state === 'none' || this.agent.state === 'invited') add({ id: 'perch', kind: 'perch', at: new Vector3(perch.x, 0, perch.z), r: 2, text: words.perch.text, small: words.perch.small, choices: [{ id: 'mine', label: words.perch.connect }, { id: 'fine', label: words.perch.fine, quiet: true }], pick: (c) => { this.meetLight(); if (c === 'mine') this.open('agent'); else this.dismiss(); } });
    add({ id: 'wish-tree', kind: 'wish-tree', at: new Vector3(wishTree.x, 0, wishTree.z), r: 4.6, text: words.wish.text, small: words.wish.small, choices: [{ id: 'wish', label: words.wish.make }, { id: 'read', label: words.wish.read, quiet: true }], pick: (c) => (c === 'wish' ? this.making.wish(null) : this.open('wishes')) });
    if (!this.flopJudges.visiting) add({ id: 'bramble', kind: 'steward', at: new Vector3(steward.x, 0, steward.z), r: 2.6, text: words.bramble.hello, choices: words.bramble.asks.map((a, i) => ({ id: String(i), label: a.ask })), pick: (c) => this.ui.line(words.bramble.asks[Number(c)]?.answer ?? '', 11) });
    add({ id: 'fire', kind: 'seat', at: new Vector3(fire.x, 0, fire.z), r: 2.8, text: words.fire.text, choices: [{ id: 'sit', label: words.sit }], pick: () => this.sit() });
    const nook = damPoint(PLACES.nook.angle, 39.4, PLACES.nook.y);
    add({ id: 'nook', kind: 'nook', at: V(nook), r: 1.8, text: words.nook.text, choices: [{ id: 'sit', label: words.sit }], pick: () => this.sit() });
    const dock = dockPoint();
    add({ id: 'dock', kind: 'dock', at: V(dock), r: 3, text: words.dock.text, choices: [{ id: 'mine', label: this.save.islands.length > 1 ? ISLE.all : this.save.isle ? words.dock.mine : words.dock.start }, { id: 'new', label: ISLE.new }, { id: 'lake', label: words.dock.look }], pick: (c) => (c === 'new' ? this.sailing.ask('start') : c === 'mine' ? this.sailing.ask(this.save.islands.length > 1 ? 'list' : this.save.islands.length ? 'go' : 'start') : this.open('lake')) });
    add({ id: 'friends', kind: 'friends', at: V(POST), r: 1.5, weight: 0.2, text: words.friends.text, small: words.friends.small, choices: [{ id: 'go', label: words.friends.go }, { id: 'no', label: words.notNow, quiet: true }], pick: (c) => { if (c === 'go') open(words.friends.url, '_blank', 'noopener'); else this.dismiss(); } });
    add({ id: 'gate', kind: 'gate', at: new Vector3(GATE.x, DAM.crest, GATE.z - 1.6), r: 2.4, text: words.gate.text, choices: [{ id: 'ride', label: words.gate.ride }], pick: () => this.rideAgain() });
    if (this.plonk.state === 'home') add({ id: 'plonk', kind: 'plonk', at: this.plonk.at.clone(), r: 3.1, weight: -0.1, text: words.plonk.text(this.making.hatName), small: this.making.hatTag, choices: [{ id: 'hat', label: words.plonk.make }, { id: 'no', label: words.plonk.leave, quiet: true }], pick: (c) => (c === 'hat' ? this.making.hat() : this.dismiss()) });
    for (const o of this.others.all.values()) if (!o.person.place && this.paw?.with !== o.person.id) add(this.personInterest(o));
    for (const p of this.pickups) add({ id: `pick-${p.a.id}`, kind: 'pick', at: p.at, r: 1.1, weight: 0.5, text: p.a.thing.name, choices: [{ id: 'take', label: words.pick }], pick: () => { this.taste.saw(p.a.event); this.wear(); this.ears.ui('yes'); this.putAway(p.a.says); } });
    // First what this place is, then its games.
    const settled = this.save.done.includes('saw-made') || this.time > this.greetAt + 50;
    list.push(...(settled ? this.folk.interests(this) : []), ...this.making.interests(), ...(this.phase === 'town' ? this.makers.road.interests() : []), ...this.feet.interests(), ...this.leak.interests(), ...(this.quests?.interests() ?? []));
    return list;
  }

  personInterest(o: Other): Interest { return { id: `p${o.person.id}`, kind: 'person', at: o.at, r: 2.2, weight: 0.1, text: words.person.near(o.person.name), choices: [{ id: 'paw', label: words.person.paw }, { id: 'say', label: words.person.say, quiet: true }], pick: (c) => (c === 'paw' ? this.holdOut(o.person.id) : this.open('say')) }; }

  private show(i: Interest | null): void {
    this.current = i;
    if (!i) { this.ui.prompt(null); return; }
    this.ui.ghost(null);
    this.ears.ui('open');
    this.ui.prompt(this.promptOf(i));
  }
  private promptOf(i: Interest): Prompt { return { key: i.id, text: i.text, small: i.small, choices: i.choices, at: this.screen(i.at, 1.5) }; }
  private pick(choice: string): void { const i = this.current; if (!i) return; this.ears.ui('tap'); this.note(i.kind); this.show(null); this.dismissed.set(i.id, this.time + 1.2); this.refusing = i.choices.find((c) => c.id === choice)?.quiet ? i.id : null; i.pick(choice); this.refusing = null; }
  /** The card that somebody is saying no to at this moment. It has left the page already, and it stays away for a while. */
  private refusing: string | null = null;
  dismiss(): void { if (this.asking) { this.dropQuestion(); return; } const id = this.current?.id ?? this.refusing; if (id) this.dismissed.set(id, this.time + 90); this.show(null); }

  /** Tapping something in the world is the same as walking up to it, if it is not too far. */
  private point(x: number, y: number): void {
    if (this.phase !== 'town' && this.phase !== 'isle') return;
    let best: Interest | null = null, near = 70;
    // Your agent is the light, so a tap on the light is a word with your agent.
    const lit = this.light.group.visible && !this.making.active ? this.screen(this.light.group.position, 0) : null;
    if (lit && Math.hypot(lit.x - x, lit.y - y) < 30) { this.openLight(); return; }
    for (const i of this.interests()) {
      if (i.at.distanceTo(this.me.at) > 14) continue;
      const s = this.screen(i.at, 0.7);
      if (!s) continue;
      const d = Math.hypot(s.x - x, s.y - y);
      if (d < near) { near = d; best = i; }
    }
    if (best) { this.dismissed.delete(best.id); this.show(best); this.pinned = this.time + 6; if (this.agent.state === 'here') this.pointing = best.id; }
  }
  private afterRoom: (() => void) | null = null;
  private pinned = 0;
  pointing: string | null = null;

  private shove(slot: number): void {
    const log = this.carried;
    if (!log) return;
    const s = slotAt(slot);
    this.me.yaw = Math.atan2(s.x - this.me.at.x, s.z - this.me.at.z);
    this.ears.creak([s.x, POND.rim, s.z], 1);
    this.ears.voice(this.p3(this.me.at), 'effort');
    this.sent = log;
    this.link.send({ t: 'log', slot, log: log.log });
  }
  private sendGap(choice: string): void {
    if (choice !== 'send') { this.dismiss(); return; }
    this.invite(words.gap.message);
  }
  openInvite(): void {
    if (this.link.state !== 'live') { this.ui.line(PEOPLE.offlineInvite, 6); return; }
    if (!this.friends) {
      this.afterRoom = () => this.open('invite');
      this.link.send({ t: 'hello', v: PROTOCOL, key: this.save.key, name: this.save.name, coat: this.save.coat, room: 'new', hidden: [...this.meeting.hidden], chat: this.save.settings.chat !== false });
    } else this.open('invite');
  }
  invite(message: string): void {
    // A link leads to a room of your own, where friends can type and their agents can meet yours.
    if (!this.friends && this.link.state === 'live') { this.afterRoom = () => this.invite(message); this.link.send({ t: 'hello', v: PROTOCOL, key: this.save.key, name: this.save.name, coat: this.save.coat, room: 'new', hidden: [...this.meeting.hidden], chat: this.save.settings.chat !== false }); return; }
    const url = this.friendLink(), text = `${message} ${url}`;
    if (navigator.share && matchMedia('(pointer: coarse)').matches) void navigator.share({ text: message, url }).catch(() => undefined);
    else void navigator.clipboard?.writeText(text).then(() => this.ui.line(words.copied.friend), () => this.ui.line(url, 15));
    this.taste.saw('invite');
  }
  /** The same town, opened beside whoever sent it. */
  comeLink(code: string): string { const u = new URL(this.friendLink()); u.searchParams.delete('meet'); u.searchParams.set('come', code); return u.href; }
  friendLink(): string { const u = new URL(location.origin + location.pathname); if (currentTown() && currentTown() !== usualTown()) u.searchParams.set('server',currentTown()!); if (this.room) u.searchParams.set('meet', this.room); return u.href; }
  /** Another beaver comes to this browser. The one who was here waits in My beaver. */
  private become(key: string): void {
    const { save } = this, others = (save.others ?? []).filter((o) => o.key !== key && o.key !== save.key);
    if (save.key) others.unshift({ key: save.key, name: this.name || save.name || '' });
    save.others = others.slice(0, 6); save.key = key; save.name = null; save.borrowed = true;
    this.keep(); location.reload();
  }
  /** The town did not let this window in, or let it go. Say so until it is read, and never leave somebody walking about in a town that is not there. */
  private turnedAway(why: string, out: 'room' | 'old' | 'moved' | 'shut'): void {
    if (out === 'room') { tellStay(this.root, ME.roomNo(why), ME.roomOk); return; }
    if (out !== 'shut') this.link.rest();
    this.meeting.lost(); this.ui.chat.reset(''); this.others.clear(); this.ui.data(this.data());
    const tell = () => tellStay(this.root, why, out === 'old' ? ME.reload : out === 'moved' ? ME.here : ME.again, () => { if (out === 'moved') this.link.wake(); else location.reload(); });
    // The notebook does not need the room, and nobody should lose a sentence to a message. It waits until the notebook is closed.
    if (this.panel === 'notebook') this.afterNotes = tell; else tell();
  }
  private keyFromLink(): string | null {
    const key = linkedKey(location.href, currentTown(), usualTown());
    if (location.hash.startsWith('#beaver=')) history.replaceState(null, '', location.pathname + location.search);
    return key;
  }

  private rideAgain(): void { this.me.at.set(GATE.x, GATE.y, GATE.z); this.me.yaw = GATE.yaw; this.me.state = 'gate'; this.phase = 'gate'; this.strain = 0; this.town.flume.reset(); this.eye.cut(); this.ui.button({ label: words.letGo, icon: 'paw', charge: 1 }); this.taste.saw('jump'); }
  sit(): void { this.me.sitting = true; this.note('sit'); this.taste.saw('sit'); }

  // ---- people ---------------------------------------------------------------------------------------------------

  hideBeaver(id: string): void {
    this.ui.chat.hide(id);
    this.others.leave(id);
    if (this.paw?.with === id) this.paw = null;
    if (this.current?.id.includes(id)) { this.pinned = 0; this.show(null); }
  }

  holdOut(to: string): void { this.link.send({ t: 'paw', to }); this.ui.line(words.person.offered, 5); this.taste.saw('near-person', 2); }
  private pawFrom(from: string, yes?: boolean): void {
    const who = this.others.all.get(from);
    if (!who) return;
    if (yes === undefined) {
      const at = who.at;
      this.pinned = this.time + 14;
      this.show({ id: `paw${from}`, kind: 'paw', at, r: 60, text: words.person.paws(who.person.name), choices: [{ id: 'yes', label: words.person.go }, { id: 'no', label: words.notNow, quiet: true }], pick: (c) => { this.link.send({ t: 'paw', to: from, yes: c === 'yes' }); if (c === 'yes') this.paw = { with: from, leading: false }; } });
    } else if (yes) { this.paw = { with: from, leading: true }; this.ui.line(words.person.together(who.person.name), 5); }
  }
  private say(text: string, id?: string): void { this.says = { id, text, until: this.time + 4 + text.length * 0.05 }; this.ears.voice(this.p3(this.me.at), 'hello'); }

  // ---- your light, and your agent ---------------------------------------------------------------------------------

  private meetLight(): void {
    if (this.save.done.includes('light')) return;
    this.done('light');
    this.light.group.visible = true;
    this.ears.companion(this.p3(this.light.group.position), 'hello');
    this.cues.at(this.link.beat + 5, () => this.lightTalk(words.light.hello));
  }
  lightTalk(text: string): void { this.lightSays = { text, until: this.time + 4.5 + text.length * 0.055 }; }

  readonly bringing: Bringing = new Bringing(this);
  get agent(): AgentCard { return this.bringing.card; }
  agentAsk(what: string, text?: string): void { this.bringing.ask(what, text); }
  get hasAgent(): boolean { return this.agent.state === 'here' || this.agent.state === 'quiet'; }
  get agentName(): string { return this.agent.name ?? 'Your AI'; }
  /** `quietly`: whoever calls says themselves what happens next. */
  tell(text: string, quietly = false): void { this.link.send({ t: 'agent-tell', text, pointing: this.pointing }); this.light.group.visible = true; if (!quietly && this.bringing.writeTo) this.ui.line(LIGHT.reads(this.bringing.writeTo), 7); }
  tellUi(): void { this.ui.data(this.data()); }
  get panelOpen(): PanelKind | null { return this.panel; }
  get busyWithPaper(): boolean { return this.panel !== null; }
  /** Chewing or carrying: not the moment for anything else. */
  get hands(): boolean { return !!this.chew || !!this.carried; }
  asksAbout(offer: string): boolean { return this.asking?.id === `offer${offer}`; }
  /** In by the stairs, without being asked. For somebody who was only gone for a moment. */
  straightIn(): void { if (this.phase === 'gate') this.slipIn(); }
  /** The page is about to be put to sleep. */
  settleDown(): void { if (this.phase !== 'town' && this.phase !== 'isle') return; const { me } = this; this.link.send({ t: 'move', at: this.p3(me.at), yaw: me.yaw, mode: 'sit', vy: 0 }); this.sentKey = ''; }

  private offered(o: Offer, back?: boolean): void { this.offer = o; this.making.offered(o, back); }
  /** With an id, only that very suggestion: a newer one may have arrived while you were deciding. */
  answerOffer(yes: boolean, id = this.offer?.id): void { if (!id) return; this.link.send({ t: 'offer-answer', id, yes }); if (this.offer?.id === id) this.offer = null; }
  /** A question that stays until it is answered, whatever else is near. */
  putQuestion(i: Interest): void { this.dropQuestion(); this.asking = { ...i, pick: (c) => { this.asking = null; i.pick(c); } }; this.show(this.asking); }
  /** Leaving without answering. */
  dropQuestion(): void { const q = this.asking; if (!q) return; if (this.current === q) this.show(null); q.pick('back'); }
  private asking: Interest | null = null;
  get askingNow(): boolean { return this.asking !== null; }

  // ---- grey words -----------------------------------------------------------------------------------------------

  private takeNudge(): void {
    const n = this.nudge?.n;
    if (!n) return;
    this.nudges.took(n.id); this.asked.push(n.id); this.nudge = null; this.ui.ghost(null); this.ears.ui('ghost');
    const a = n.act;
    if (a.do === 'go') { this.lead = { to: V(a.at), until: this.time + 45 }; this.ears.companion(this.p3(this.light.group.position), 'chirp'); }
    if (a.do === 'compose') this.making.start(a.kind, a.words, a.spot);
    if (a.do === 'slap') { this.me.press(); setTimeout(() => this.me.release(), 700); }
    if (a.do === 'chew') this.lead = { to: PILE, until: this.time + 30 };
    if (a.do === 'invite') this.invite(words.invite);
    if (a.do === 'agent') this.open('agent');
    if (a.do === 'isle') this.open('isle');
    if (a.do === 'sit') this.sit();
  }
  private dropNudge(): void { if (this.nudge) { this.nudges.ignored(this.nudge.n.id); this.nudge = null; this.ui.ghost(null); } }
  private thinkNudge(): void {
    const free = !this.nest?.here && !this.flopJudges.watching && this.phase !== 'gate' && this.phase !== 'ride' && !this.current && !this.chew && !this.carried && !this.making.active && !this.panel && !this.ui.busy && !this.stare;
    if (this.nudge) { if (!free || this.still < 0.2) { this.nudge = null; this.ui.ghost(null); } else if (this.time - this.nudge.since > 9) this.dropNudge(); return; }
    if (!free || this.still < 4 || !this.save.done.includes('light')) return;
    const n = this.nudges.next(this.scene(), this.taste, Math.floor(this.time));
    if (n) { this.nudge = { n, since: this.time }; this.ui.ghost(n.text); }
    this.still = -5;
  }
  scene(): NudgeScene {
    const near = this.interests().map((i) => ({ i, d: i.at.distanceTo(this.me.at) })).filter((e) => e.d < 9).sort((a, b) => a.d - b.d).slice(0, 6);
    return { place: near[0]?.i.kind ?? null, near: near.map(({ i }) => ({ kind: i.kind, id: i.id, mine: false, empty: i.kind === 'spot' })), last: this.lately.slice(-6), alone: this.others.all.size === 0, friends: this.others.all.size, agent: this.hasAgent, hasLog: !!this.carried, myLogs: this.rim.filter((l) => l.by === this.myId).length, gapOpen: this.gaps().some((g) => g.ok), hour: this.stage.hour, visits: this.save.visits, still: this.still, asked: this.asked };
  }
  finish(kind: ComposeKind, typed: string): string | null {
    const scene = this.scene(), direct = this.nudges.finish(kind, typed, scene, this.taste);
    if (direct) return direct;
    // 'a grumpy teapot with legs that' is still about a teapot.
    const tail = /\s(that|with|for)$/.exec(typed)?.[1], noun = tail && finishable().find((w) => new RegExp(`\\b${w}s?\\b`).test(typed));
    return noun ? this.nudges.finish(kind, `a ${noun} ${tail}`, scene, this.taste) : null;
  }

  submit(kind: ComposeKind, text: string, share = false): void {
    if(kind === 'folk') { this.link.send({t:'folk',what:'talk',text}); this.ui.compose(null); return; }
    if (kind === 'chat') { this.link.send({ t: 'say', text }); return; }
    if (kind === 'tell') { this.tell(text); this.say(text); return; }
    this.taste.saw('compose');
    if (kind === 'isle') this.sailing.dream(text); else this.making.submit(kind, text, share);
  }

  // ---- panels ---------------------------------------------------------------------------------------------------

  open(kind: PanelKind | null): void { this.pulse.panel(kind); this.panel = kind; if (kind) { this.show(null); this.nudge = null; this.ui.ghost(null); this.ears.ui('open'); } this.ui.panel(kind, this.data()); if (kind !== 'notebook') { this.afterNotes?.(); this.afterNotes = null; } }
  refreshMeeting(): void { if (this.panel === 'people') this.refresh(); }
  refresh(): void { if (this.panel) this.ui.data(this.data()); }
  private data(): PanelData {
    const n = this.others.all.size;
    return {
      agent: this.bringing.fresh(), beads: this.taste.beads(), guessing: this.taste.on, settings: this.save.settings,
      me: { name: this.name, coat: this.save.coat, keyLink: beaverLink(this.save.key ?? ''), friendLink: this.friendLink(), friends: this.friends, others: (this.save.others ?? []).map((o) => o.name) },
      isle: this.sailing.card(), isles: this.isles, news: this.news, wishes: this.wishes, phrases: PHRASES,
      people: this.meeting.data(this.isles), made: { ...this.contributions.data, home: !!this.homes.mine, others: this.makers.list(), islands: this.isles.filter((i) => i.by !== this.myId).map((i) => ({ id: i.id, name: i.name, by: i.maker ?? (/^[A-Z]/.test(i.by) ? i.by : MAKERS.unknown) })) },
      company: this.link?.state === 'alone' ? words.company.alone : this.link?.state === 'lost' ? words.company.lost : n === 0 ? words.company.justYou : words.company.others(n),
    };
  }
  private applySettings(): void { const s = this.save.settings; this.ears.mute(!s.sound); this.ears.hush(s.quietPond); this.eye.steady = s.steady; this.keep(); }
  keep(): void { if(this.forgotten)return;this.save.taste = this.taste.save(); this.save.last = Date.now(); if (!keepSave(this.save) && !this.toldFull) { this.toldFull = true; this.ui.line(ME.noMemory, 14); } }
  private placedAt = -99;
  placed(): void { this.placedAt = this.time; }
  private toldFull = false;
  private afterNotes: (() => void) | null = null;
  done(what: string): void { if (!this.save.done.includes(what)) { this.save.done.push(what); this.keep(); } }
  note(what: string): void { this.lately.push(what); if (this.lately.length > 20) this.lately.shift(); this.taste.saw(what); this.wear(); }
  /** The light wears what it thinks you like, where you can see it. */
  wear(): void { const b = this.taste.beads(), key = b.map((x) => x.id).join(); if (key === this.worn) return; this.worn = key; this.light.beads(b.map((x) => LEANINGS.find((l) => l.id === x.id)?.color ?? '#ffb347'), b.map((x) => x.id)); }
  private worn = '';

  // ---- every frame ----------------------------------------------------------------------------------------------

  private tick(dt: number): void {
    this.time += dt;
    this.meeting.tick(this.time);
    const beat = this.link.beat, { me, eye, stage } = this;
    this.input.tick(dt);
    this.cues.tick(beat);

    const [dx, dy, zoom] = this.input.drag(), axis = this.chew || this.homes.here && matchMedia('(pointer: coarse)').matches ? { x: 0, y: 0 } : this.input.axis;
    if (!this.chew && this.phase !== 'gate' && (dx || dy || zoom) && !this.nest?.turn(zoom)) eye.turn(dx, dy, zoom);
    const ground = this.phase === 'isle' ? this.sailing : this.town;
    // Whoever starts walking gets their own view back at once.
    if (this.stare && (dx || dy || Math.hypot(axis.x, axis.y) > 0.05)) this.stare = null;
    this.feet.leaves.begin(dt, this.time);
    this.followPaw(dt);
    if (this.phase === 'town') this.town.hill?.step(this.link.now, dt, this.town.walk, me, this.others.all, this.ears);
    this.quests?.before(dt, axis);
    this.nest?.before(dt, axis);
    me.step(dt, axis, eye.heading, ground);
    if (this.phase === 'town') this.town.wilds?.places.step(me,dt,this.others.all.values(),
      (at,power)=>this.ears.log(power===2?69:57,[at.x,at.y,at.z],.65));
    this.pulse.observe(me.at, this.phase === 'town', stage.frameMs);
    const moving = Math.hypot(axis.x, axis.y) > 0.05 || me.inAir || this.pressing;
    this.still = moving || this.input.sinceLook < 0.4 ? 0 : this.still + dt;

    this.town.flop?.load(me.at.x, me.at.y, me.at.z, me.diving);
    this.town.tick(dt, this.time, beat);
    if (this.town.built) for (const s of ['A', 'B'] as const) { const [x, z] = stumpAt(s); this.town.pond.stand(s, [...this.others.all.values()].filter((o) => Math.hypot(o.at.x - x, o.at.z - z) < 0.75 && o.at.y < 1.6).length); }
    this.plonk.judging = this.flopJudges.visiting;
    if (this.phase !== 'isle') this.plonk.update(dt, [...this.others.all.values()].some((o) => !o.person.place && this.onFar(o.at)) || me.stump === 'B' || (this.onFar(me.at) && me.inAir));
    this.others.update(dt, this.time, this.sailing.where, this.me.at, this.feet.leaves);
    this.flopJudges.tick(dt, this.time, this.town, this.ears, this.myId, !!(moving || dx || dy || zoom || this.panel), this.phase === 'town');
    this.folk.tick(dt, this.phase === 'town',this.me);
    this.driftLog(dt);
    this.down.tick(this.around, this.sailing.where);
    this.making.tick(dt, beat); this.makers.tick(dt); tickHats(dt, beat);
    this.leak.tick(dt, Math.hypot(axis.x, axis.y) > 0.3);
    this.sailing.tick(dt);
    this.morning.tick(dt, !this.chew && !this.carried && !this.making.active && !this.panel && !this.ui.busy && !this.flopJudges.watching && !this.asking && !this.paw, this.name);
    this.drawMe(dt);
    this.quests?.tick(dt, this.time);
    this.nest?.tick(dt, this.time);
    this.feet.leaves.end();
    this.feet.tick(dt, this.time);
    this.drawLight(dt);
    this.bells();
    this.gapsLook();
    this.sendMove();

    if (this.flopJudges.watching) this.stage.focus.set(0, 1.6, -6); else this.stage.focus.copy(me.at);
    U.uPlayer.value.copy(me.at);
    this.gateTick(dt);
    eye.update(dt, this.shot(dt), this.time);
    this.homes.tick(this.phase === 'town' && !!this.myId && !this.forgotten && !!this.town.wilds?.built);
    const f = new Vector3();
    stage.camera.getWorldDirection(f);
    this.ears.listen(this.p3(stage.camera.position), this.p3(f));
    this.beds(dt);
    this.lens = Math.max(0, this.lens - dt * 0.95);
    this.ui.lens(this.lens);
    this.hours(dt);
    if (this.makers.watching || this.quests?.scene_ || this.morning.revealing || this.flopJudges.watching || this.meeting.judging(this.time) || this.bringing.arriving) this.show(null); else this.ask();
    if (this.morning.greeting || this.morning.revealing || this.bringing.arriving) this.dropNudge();
    else { this.thinkNudge(); this.question(); }
    if (this.pickups.length) { for (const p of this.pickups) p.view.update(dt, beat); if (this.time > this.askAt) this.putAway(this.pickups[0]!.q.left); }
    this.drawTags();
    this.meeting.drawMarkers(this.time);
  }

  private freshNews(more: News[]): News[] { return [...more, ...this.news.filter((n) => !more.some((q) => q.at === n.at && q.text === n.text))].sort((a, b) => b.at - a.at).slice(0, 20); }
  private onFar(p: Vector3): boolean { const [x, z] = stumpAt('B'); return Math.hypot(p.x - x, p.z - z) < 1.1; }

  private gateTick(dt: number): void {
    if (this.phase === 'gate') {
      this.strain = this.arrival.progress;
      this.town.flume.strain(Math.max(this.strain, 0.08));
      this.ui.button({label:this.arrival.requested && !this.arrival.ready ? words.nearly : this.arrival.ready ? words.letGo : words.hold,icon:'paw',charge:this.strain});
      return;
    }
    if (this.phase === 'ride') {
      // The wave you let go runs ahead of you, and the town wakes as it passes.
      const s = me_ride(this.me), lit = s < RIDE_BURST - 3 ? 0.02 : 0.05 + (Math.min(RIDE_LENGTH, s + 14) - RIDE_BURST) / (RIDE_LENGTH - RIDE_BURST) * 0.85;
      U.uIgnite.value = Math.max(U.uIgnite.value, Math.min(1, lit));
      this.town.flume.surge(this.me.state === 'ride' ? s + 5 + s * 0.05 : null);
      if (this.me.state === 'ride') this.eye.jolt = Math.max(this.eye.jolt, 0.12);
      return;
    }
    U.uIgnite.value = Math.min(1, U.uIgnite.value + dt * 0.35);
    if (!this.taught && this.phase === 'town' && !this.me.inAir && !this.me.inWater && !this.ui.busy && !this.chew && !this.making.active) {
      this.taught = true;
      if(!this.save.done.includes('jump-key') || !this.save.done.includes('tail-key')) this.ui.line(matchMedia('(pointer: coarse)').matches ? CONTROLS.teachTouch : CONTROLS.teachKeys, 9);
      this.walkHint = this.time + 24;
    }
    // Whoever has still not taken a step may not know how.
    const push = this.input.axis; if (Math.hypot(push.x, push.y) > 0.3) this.walkHint = Infinity;
    if (this.time > this.walkHint && this.quietNow) { this.walkHint = this.time + 45; this.ui.line(matchMedia('(pointer: coarse)').matches ? CONTROLS.walkTouch : CONTROLS.walkKeys, 9); }
    if (!this.chew && !this.making.active) {
      const { me } = this;
      this.ui.jump(this.nest?.jumpLabel ?? this.feet.jumpLabel);
      this.ui.button(this.leak.button() ?? this.nest?.button() ?? ((this.phase === 'town' && this.quests?.button()) || (me.carrying ? { label: words.log.putDown, icon: 'drop' } : this.feet.button() ?? { label: me.diving ? words.flop.action : me.stump || me.inWater ? words.slap : words.slapDry, icon: 'tail', charge: me.holding === null ? undefined : me.charge })));
    }
  }

  private shot(dt: number): Shot {
    const { me, eye, stage } = this, tall = stage.camera.aspect < 0.8;
    if (this.phase === 'gate') {
      const b = 1 - this.strain * 0.12;
      return { at: new Vector3(GATE.x, GATE.y + 1.3, GATE.z - (tall ? 3.3 : 3) * b), to: new Vector3(GATE.x, GATE.y + 0.66, GATE.z + 1.2), hold: 5 };
    }
    if (me.state === 'ride') {
      const open = me.ride > RIDE_BURST - 2, back = V(rideAt(me.ride - (open ? 3.5 : 3.9)).at), front = V(rideAt(me.ride + (open ? 1.9 : 5)).at);
      if (open) {
        // Lean out, away from the trunk: the turns are about the town opening below, not the bark.
        const out = new Vector3(me.at.x - TREE.x, 0, me.at.z - TREE.z).normalize();
        front.addScaledVector(out, 1.5); back.addScaledVector(out, 0.35);
      }
      return { at: back.add(new Vector3(0, open ? 1.95 : 1.3, 0)), to: front.add(new Vector3(0, open ? 0.25 : 0.65, 0)), hold: 13, wide: open ? 22 : 8 };
    }
    if (this.phase === 'town' && me.diving) return diveShot(me.at, tall, me.vel.y);
    const dam = this.phase === 'town' && !this.chew ? this.leak.shot(dt, this.input.sinceLook) : null;
    if (dam) return dam;
    const high = this.phase === 'town' && !this.firstFall && !this.chew ? this.nest?.shot(dt, this.input.sinceLook) : null;
    if (high) return high;
    const story = this.phase === 'town' && !this.firstFall && !this.chew ? this.quests?.shot() : null;
    if (story) return story;
    const fast = this.phase === 'town' && !this.firstFall ? this.feet.shot(dt, this.input.sinceLook) : null;
    if (fast) return fast;
    if (this.flopJudges.watching) return this.flopJudges.shot(this.time, me.at, stage.camera.aspect);
    if (this.firstFall) return { at: me.at.clone().add(new Vector3(1.5, 1.3, -3.3)), to: me.at.clone().add(new Vector3(-0.15, 0.2, 1.6)), hold: 14, wide: 18 };
    if (this.chew) return this.chew.shot(me.at, me.yaw, tall);
    const home = this.phase === 'town' && this.homes.shot();
    if (home) return home;
    const comes = this.bringing.shot;
    if (comes) return comes;
    const parcel = this.morning.shot;
    if (parcel) return parcel;
    if (this.making.shot) return this.making.shot;
    if (this.stare && this.time < this.stare.until) return this.stare.shot();
    this.stare = null;
    if (me.sitting) { const s = eye.follow(me.at, this.town.walk, 0.8); return { ...s, hold: 2.5 }; }
    // On a stump the pond frames itself: ring, victim, bell and tree in one line.
    const near = this.phase === 'town' && (!this.nest?.baited || this.stillFor > 4) && this.pondSide();
    if (near && this.input.sinceLook > 3.5) {
      const south = near === 'A', z = south ? 1 : -1, lift = Math.max(0, me.at.y - 1.4) * 0.4;
      eye.settle(south ? Math.PI : 0, dt, 1.6, 0.18);
      // In the water, close to the stones: look over them, or nobody is to be seen.
      if (me.inWater && me.at.z * z > 4.5) return { at: new Vector3(me.at.x * 0.6, 6.4, z * (tall ? 19 : 17.2)), to: new Vector3(me.at.x * 0.3, tall ? 3.4 : 3, south ? -10 : 10), hold: 2.2, wide: tall ? 0 : 4 };
      return { at: new Vector3(me.at.x * 0.25, 3.7 + lift, z * (tall ? 17 : 14.6)), to: new Vector3(south ? 0.9 : 0, south ? 6.3 + lift * 1.4 : 4 + lift, south ? -20 : 18), hold: 3.4, wide: tall ? 0 : 5 };
    }
    if (this.input.sinceLook > 1.6 && me.speed > 1.5 && !me.inAir) eye.settle(me.yaw, dt, 1.15);
    return eye.follow(me.at, this.town.walk);
  }
  /** Which end of the pond the beaver is playing from, if it is playing. */
  private pondSide(): Stump | null {
    const { at } = this.me;
    if (!inPond(at.x, at.z, 0.4)) return null;
    if (this.me.stump) return this.me.stump;
    if (this.me.inAir || this.me.speed < 0.5) return at.z > 0 ? 'A' : 'B';
    return null;
  }

  private drawMe(dt: number): void {
    const { me, beaver } = this;
    this.feet.draw(dt, me.state === 'ride' ? -bankAt(me.ride) : 0);
    if (this.phase === 'gate') me.mode = 'hold';
    if (this.chew) { me.mode = 'chew'; this.chew.update(dt); }
    this.carried?.update(dt);
    if (this.sailing.paws.working) me.mode = 'chew';
    beaver.update(dt, { digging: this.sailing.paws.working, mode: this.meeting.pose(this.time, this.poseNow), ...this.nest?.pose, speed: me.speed, vy: me.vel.y, charge: this.nest?.leaning ? this.nest.leaning.lean : this.phase === 'gate' ? this.strain : this.chew ? this.chew.effort : me.sliding?.tail ? 1 : me.charge, lean: me.lean, turn: me.sliding || me.leaf ? 0 : me.turn, wet: me.wet, flip: me.diving ? me.pitch : undefined, shake: this.flopJudges.shake(this.time), look: this.current ? this.current.at : null });
  }

  private drawLight(dt: number): void {
    const { me, light } = this;
    const side = new Vector3(Math.cos(me.yaw) * -0.62, 1.52, Math.sin(me.yaw) * 0.62), home = me.at.clone().add(side);
    if (this.bringing.tick(dt, home) || !light.group.visible) { this.ui.lightTarget(null, ''); return; }
    let mood: 'rest' | 'curious' | 'lead' | 'think' | 'talk' | 'glad' | 'sleep' = 'rest';
    if (this.lead) {
      const d = new Vector3().subVectors(this.lead.to, me.at), far = Math.hypot(d.x, d.z);
      if (far < 2.4 || this.time > this.lead.until) this.lead = null;
      else { home.copy(me.at).addScaledVector(d.setY(0).normalize(), Math.min(3.4, far)).add(new Vector3(0, 1.7 + Math.max(0, this.lead.to.y - me.at.y) * 0.1, 0)); mood = 'lead'; }
    } else if (this.agent.state === 'here' && this.making.waiting) mood = 'think';
    else if (this.lightSays) mood = 'talk';
    else if (this.current) { home.copy(this.current.at).add(new Vector3(0, 1.3, 0)); mood = 'curious'; }
    else if (me.sitting) mood = 'sleep';
    mood = this.morning.guide(home) ?? mood;
    light.update(this.ui.lightNear ? dt * 0.15 : dt, { home, look: this.lead?.to ?? this.current?.at.clone().add(new Vector3(0, 0.9, 0)) ?? null, mood });
    this.ui.lightTarget(this.screen(light.group.position, 0), this.agent.name ?? CONTROLS.light);
    if (this.lightSays && this.lightSays.until < this.time) this.lightSays = null;
  }

  private rangAt = -9;
  /** Anyone's head will do. */
  private bells(): void {
    if (this.time - this.rangAt < 1.2) return;
    const near = (p: Vector3) => Math.abs(p.y + 1 - BELL.lip) < 0.8 && Math.hypot(p.x - BELL.x, p.z - BELL.z) < 1.35;
    if ((this.me.inAir && (this.me.diving || this.me.vel.y > -2) && near(this.me.at)) || [...this.others.all.values()].some((o) => o.vy > -2 && near(o.at))) { this.rangAt = this.time; this.ring(0.9); this.note('bell'); }
  }

  private looks = '';
  private gapsLook(): void {
    if (!this.town.built) return;
    const gaps = this.gaps(), key = JSON.stringify([gaps, !!this.carried]);
    if (key === this.looks) return;
    this.looks = key;
    for (let s = 0; s < SLOTS; s++) { const g = gaps.find((x) => x.slot === s); this.town.pond.gap(s, !g || !this.carried ? 'none' : g.mine ? 'not-yours' : 'yours', 42); }
  }

  /** Three small things dropped at your feet. Which one you pick up says more than a form would. */
  private question(): void {
    const q = INTRO.find((x) => !this.save.done.includes(`intro-${x.id}`));
    if (!q || this.pickups.length || !this.save.done.includes('light') || !this.save.done.includes('log') || this.phase !== 'town' || this.time < this.askAt || this.still < 2.5 || this.current || this.making.active || this.panel) return;
    const { me } = this, f = new Vector3(Math.sin(me.yaw), 0, Math.cos(me.yaw)), r = new Vector3(f.z, 0, -f.x);
    this.lightTalk(q.ask);
    this.pickups = q.answers.map((a, i) => { const at = me.at.clone().addScaledVector(f, 1.5).addScaledVector(r, (i - 1) * 0.85), view = buildThing(a.thing); at.y = this.town.walk.floor(at.x, at.z, me.at.y + 0.3).y; view.group.position.copy(at); this.stage.scene.add(view.group); return { q, a, at, view }; });
    this.askAt = this.time + 45;
  }
  private pickups: { q: (typeof INTRO)[number]; a: (typeof INTRO)[number]['answers'][number]; at: Vector3; view: ReturnType<typeof buildThing> }[] = [];
  private askAt = 100;
  private putAway(says: string): void { const q = this.pickups[0]?.q; for (const p of this.pickups) { p.view.group.removeFromParent(); p.view.dispose(); } this.pickups = []; if (q) this.done(`intro-${q.id}`); this.lightTalk(says); this.askAt = this.time + 240; }

  private followPaw(dt: number): void {
    if (!this.paw || this.paw.leading) { if (this.me.beingTowed) this.me.untow(); return; }
    const o = this.others.all.get(this.paw.with);
    if (o && (o.person.place ?? null) !== this.sailing.where) return;
    if (!o || Math.hypot(...Object.values(this.input.axis)) > 0.4) { this.link.send({ t: 'paw', to: this.paw.with, letGo: true }); this.paw = null; this.me.untow(); return; }
    // On its belly, under its leaf or through the air: whoever holds a paw comes along.
    if (this.feet.tow(o, dt)) return;
    const { me } = this, d = Math.hypot(o.at.x - me.at.x, o.at.z - me.at.z);
    if (o.mode === 'ride' && me.state === 'free') { this.rideAgain(); this.go(); return; }
    if (d > 14) { me.place(o.at.x - Math.sin(o.yaw) * 1.2, o.at.y + 0.1, o.at.z - Math.cos(o.yaw) * 1.2, o.yaw); return; }
    if (d > 1.7 && me.state === 'free') { me.yaw = Math.atan2(o.at.x - me.at.x, o.at.z - me.at.z); me.at.x += Math.sin(me.yaw) * Math.min(d - 1.5, 5 * 0.016 * 1.1); me.at.z += Math.cos(me.yaw) * Math.min(d - 1.5, 5 * 0.016 * 1.1); }
  }

  get poseNow(): Mode { const { mode } = this.me, told = this.quests?.mode(mode) ?? mode; return this.nest?.mode(told) ?? told; }
  /** It is suddenly somewhere else: say so at once. */
  moved(): void { this.sentKey = ''; this.sentAt = 0; }
  /** A button has put me somewhere else in the valley. The room lets nobody run that fast, so it has to hear that this was no running. */
  landed(): void { this.link.send({ t: 'place', where: null }); this.moved(); this.sendMove(); }
  private reachedAt = 0;
  private reaching = false;
  /** Where my paw is in the valley, for everybody down there. Null when it has gone. */
  sendReach(r: Reach | null): void {
    if (!r) { if (this.reaching) this.link.send({ t: 'reach' }); this.reaching = false; return; }
    if (this.time - this.reachedAt < 0.09) return;
    this.reachedAt = this.time; this.reaching = true;
    const n = (v: number) => Math.round(v * 100) / 100;
    this.link.send({ t: 'reach', x: Math.round(r.x), z: Math.round(r.z), press: n(r.press), puff: n(r.puff), lean: n(r.lean), ...(r.y === undefined ? {} : { y: Math.round(r.y * 10) / 10 }) });
  }
  private palmAt = 0;
  private offering = false;
  /** Where the paw is that holds me, for everybody else. */
  sendPalm(p: PalmAt | null): void {
    if (!p) { if (this.offering) this.link.send({ t: 'palm' }); this.offering = false; return; }
    if (this.time - this.palmAt < 0.09) return;
    this.palmAt = this.time; this.offering = true;
    const n = (v: number) => Math.round(v * 10) / 10;
    this.link.send({ t: 'palm', x: n(p.x), y: n(p.y), z: n(p.z), yaw: Math.round(p.yaw * 100) / 100 });
  }
  sendGust(x: number, z: number, a: number, power: number): void { this.link.send({ t: 'gust', x: Math.round(x), z: Math.round(z), a: Math.round(a * 1000) / 1000, power: Math.round(power * 100) / 100 }); }

  private sendMove(): void {
    if (this.meeting.traveling || this.time - this.sentAt < 0.08) return;
    const { me } = this, r = (v: number) => Math.round(v * 100) / 100, m = { at: [r(Math.max(-355, Math.min(355, me.at.x))), r(Math.min(329, me.at.y)), r(Math.max(-135, me.at.z))] as [number, number, number], yaw: r(me.yaw), mode: this.poseNow, vy: r(me.vel.y), pitch: r(me.pitch + (me.diving && me.mode === 'flop' ? Math.PI / 2 : 0)) };
    const key = JSON.stringify(m);
    if (key === this.sentKey && this.time - this.sentAt < (this.time < this.tellUntil ? 0.25 : 2)) return;
    if (Math.hypot(m.at[0] - this.toldAt[0]!, m.at[1] - this.toldAt[1]!, m.at[2] - this.toldAt[2]!) > 4) this.tellUntil = this.time + 3;
    this.toldAt = m.at; this.sentAt = this.time; this.sentKey = key;
    this.link.step(m);
  }

  private beds(dt: number): void {
    // After the Big Wet, four beats of nothing at all, then one frog.
    if (this.flopJudges.quiet || (this.time - this.wetAt > 1.4 && this.time - this.wetAt < 4.6)) { this.ears.beds({ water: 0, falls: 0, night: 0, wind: 0, ride: 0 }); return; }
    const { me } = this, d = Math.hypot(me.at.x, me.at.z), riding = me.state === 'ride', night = U.uNight.value;
    if (this.phase === 'town' && me.at.z > 70 && this.town.wilds) {
      const {x,z} = me.at;
      const channel = this.town.wilds.beds(x,z);
      this.ears.beds({ ...channel, night, ride: 0, under: this.lens > .75 ? 1 : 0 });
      return;
    }
    const falls = Math.max(0, 1 - Math.hypot(me.at.x - damPoint(-0.72, 38)[0], me.at.z - damPoint(-0.72, 38)[2]) / 26);
    const there = this.feet.beds(dt, night);
    this.ears.beds({ ...there.levels, water: this.phase === 'gate' ? 0.25 : Math.max(there.water, there.town * Math.max(0.12, 0.5 - d * 0.012)), falls: this.phase === 'gate' ? 0 : there.town * (0.15 + falls * 0.7), night: this.phase === 'gate' ? 0 : night, wind: me.diving ? Math.min(1, 0.16 + Math.max(0, -me.vel.y) / 24) : Math.max(there.wind, there.town * Math.min(1, 0.15 + Math.max(0, me.at.y) * 0.05)), ride: riding ? Math.min(1, me.speed / 8) : 0, under: this.lens > 0.75 ? 1 : 0, tunnel: riding && me.ride < RIDE_BURST ? 1 : 0 });
  }

  private hours(dt: number): void {
    this.hourAt -= dt;
    const wilds = this.town.wilds;
    if (wilds) {
      const zoom = wilds.vista(dt, this.phase !== 'town' || this.eye.steady || this.input.sinceLook < .25);
      const c = this.stage.camera;
      if (c.zoom !== zoom) { c.zoom = zoom; c.updateProjectionMatrix(); }
    }
    // Under the roof of the gatehouse and in the tunnel there is hardly any sky to light you.
    const roof = this.phase === 'gate' ? 1 : this.me.state === 'ride' ? gloomAt(this.me.ride) : 0;
    this.stage.hemi.intensity = this.sky * (1 - 0.8 * roof);
    if (this.hourAt > 0 || this.phase === 'isle') return;
    this.hourAt = 0.25;
    const shared = (this.link.now % DAY) / DAY;
    U.uAurora.value = wilds?.auroraAt(this.me.at.x, this.me.at.z, this.link.now) ?? 0;
    // A first visit always begins at dusk, then eases into the evening everyone else is having.
    const own = this.save.visits === 1 ? Math.max(0, 1 - Math.max(0, this.time - 150) / 90) : 0;
    let gap = shared - 0.5;
    gap -= Math.round(gap);
    this.stage.setHour(this.quests?.hour ?? (0.5 + gap * (1 - own) + 1) % 1);
    this.sky = this.stage.hemi.intensity;
  }

  /** Offer whatever is beside you, once you have slowed down enough to mean it. */
  /** Everything one could walk up to, looked up again every tenth of a second or few steps, not for every picture. */
  private inReach(): Interest[] {
    const { reach, me } = this, state = `${this.phase}${!!this.carried}`;
    if (this.time > reach.until || state !== reach.state || me.at.distanceToSquared(reach.at) > 0.04) { reach.list = this.interests(); reach.until = this.time + 0.1; reach.state = state; reach.at.copy(me.at); }
    return reach.list;
  }
  private readonly reach = { list: [] as Interest[], at: new Vector3(), until: -1, state: '' };
  private ask(): void {

    if (this.phase === 'gate' || this.phase === 'ride' || this.chew || this.making.active || this.panel || this.ui.busy || !this.town.built) { if (this.current) this.show(null); return; }
    if (this.asking) { if (this.current !== this.asking) this.show(this.asking); else this.ui.prompt(this.promptOf(this.asking)); return; }
    if (this.current && this.pinned > this.time) { this.ui.prompt(this.promptOf(this.current)); return; }
    const list = this.inReach().filter((i) => (this.dismissed.get(i.id) ?? 0) < this.time);
    const next = this.me.inAir || this.me.holding !== null || (this.me.speed > 3.2 && !this.current) ? null : nearest(list, this.me.at, this.current?.id ?? null);
    // Playing the pond comes first: no tags over the water while a wave is out.
    const busyPond = this.pondSide() && this.town.pond && this.time - this.landedAt < 25 && this.flights < 2;
    if (next?.kind === 'log' && this.morning.greeting) { if (this.current) this.show(null); return; }
    if (!next || busyPond) { if (this.current) this.show(null); return; }
    if (next.id !== this.current?.id) this.show(next); else { this.current = next; this.ui.prompt(this.promptOf(next)); }
  }

  /** Fixed in front of the eye for tests and pictures. */
  look(from: [number, number, number], to: [number, number, number], seconds = 5): void { this.stare = { shot: () => ({ at: V(from), to: V(to), hold: 60 }), until: this.time + seconds }; }

  screen(at: Vector3, up: number): { x: number; y: number } | null {
    HAND.copy(at).setY(at.y + up).project(this.stage.camera);
    return HAND.z > 1 || HAND.z < -1 ? null : { x: (HAND.x * 0.5 + 0.5) * pane.w, y: (-HAND.y * 0.5 + 0.5) * pane.h };
  }
  private drawTags(): void {
    const tags: Tag[] = [], cam = this.stage.camera.position;
    const add = (id: string, at: Vector3, up: number, name: string, kind: Tag['kind'], says?: string, live?: boolean, mine?: boolean, announced?: boolean) => {
      const d = at.distanceTo(cam), s = d < 34 || says ? this.screen(at, up) : null;
      if (s) tags.push({ id, x: s.x, y: s.y, near: Math.max(0, 1 - d / 34), name, kind, says, live, mine, announced });
    };
    for (const o of this.others.all.values()) {
      if ((o.person.place ?? null) !== this.sailing.where) continue;
      add(o.person.id, o.at, 1.55, o.person.naps ? `${o.person.name}, ${LIGHT.napping}` : o.person.name, 'person', o.says?.text, false, false, !!o.says?.id);
      const c = o.person.companion;
      if (c && o.light) add(`${o.person.id}c`, o.light.group.position, 0.3, words.agent.of(c.name, o.person.name), 'companion', undefined, c.live);
    }
    if (this.says) { if (this.says.until < this.time) this.says = null; else add('me', this.me.at, 1.6, '', 'person', this.says.text, false, true); }
    if (this.phase === 'town' && !this.nest?.aloft) this.makers.tags((id, at, up, name, kind) => add(id, at, up, name, kind));
    // A card that waits for an answer comes first. Only somebody's own agent may speak beside it.
    if (this.lightSays && (this.agent.state === 'here' || (!this.current && !this.makers.busy))) add('light', this.light.group.position, 0.28, this.agent.state === 'here' ? this.agent.name ?? '' : '', 'companion', this.lightSays.text, this.agent.state === 'here', true);
    const speech = this.flopJudges.speech;
    if (speech && this.phase === 'town' && speech.at.distanceTo(cam) < 23) {
      const p = this.screen(speech.at, 0);
      if (p && p.x > 0 && p.x < pane.w && p.y > 0 && p.y < pane.h) add('judge', speech.at, 0, speech.name, 'town', speech.text);
    }
    const wood = this.phase === 'town' ? this.leak.speech : null;
    if (wood) add('leak-plonk', wood.at, 0, 'Old Plonk', 'town', wood.text);
    if(this.phase === 'town' && !this.quests?.scene_) for(const f of this.folk.views) {
      const b=this.folk.bodies[f.id]; if(!b)continue; const privateAnswer=this.folk.answer?.who===f.id?this.folk.answer:null;
      const gap=b.group.position.distanceTo(this.me.at);
      if(f.job==='hide' && !this.folk.canSee(f,this.me.at))continue;
      if(!privateAnswer && (gap>4 || !this.folk.canSee(f,this.me.at)))continue;
      add(`folk-${f.id}`,b.group.position,f.id===0?2.2:1.25,`${FOLK_WORDS.names[f.id]}${privateAnswer?.ai?' - AI':''}`,'town',privateAnswer?.text);
    }
    this.quests?.tags(add);
    this.nest?.tags(add);
    this.ui.tags(tags);
  }

  p3(v: Vector3): [number, number, number] { return [v.x, v.y, v.z]; }
  get dock(): [number, number, number] { return damPoint(PLACES.dock.angle, 42.8, DAM.crest); }
  get islesOut(): Extract<ToYou, { t: 'isles' }>['isles'] { return this.isles; }
  get stillFor(): number { return this.still; }
}
const me_ride = (me: Me): number => (me.state === 'ride' ? me.ride : RIDE_LENGTH);
export { BOOM, MODES, PACE, quality };
