import { pane } from '../ui/pane.ts';
import type { Game } from './game.ts';
import { CanvasTexture, Sprite, SpriteMaterial, Vector3 } from 'three';
import type { IsleCard, ToYou } from '../../shared/protocol.ts';
import { saveKey } from '../net/town.ts';
import { newId, readHidden } from '../../shared/small.ts';
import { inTown } from '../../shared/plan.ts';
import { spotOf } from '../../shared/where.ts';
import { copy } from '../ui/dom.ts';
import { spotWords, VALLEY_WORDS } from './valley-words.ts';
import { PEOPLE } from '../ui/words.ts';
import { bellWords } from '../ui/people.ts';
import type { Interest } from './interest.ts';
import { bellAt } from '../../shared/bell.ts';
import type { PeopleData } from '../ui/people.ts';

export class Meeting {
  private readonly game: Game;
  private count: number | null = null;
  private lastLeft: number | null = null;
  private watching = false;
  private nextRead = 0;
  private rang: number | null = null;
  private markerAt = 0;
  private waveUntil = 0;
  private cardUntil = 0;
  private replyTo: { id: string; until: number } | null = null;
  judging(time: number): boolean { return this.ballot !== null || this.cardUntil > time; }
  private ballot: { flop: number; until: number } | null = null;
  private readonly cards: { art: Sprite; until: number }[] = [];
  private waiting: string | null = null;
  private readonly waved = new Set<string>();
  private readonly cameByLink = !!new URLSearchParams(location.search).get('meet');
  /** The code of the "Come to me" link this page was opened with, and what the town said it leads to. */
  readonly come = new URLSearchParams(location.search).get('come');
  called: Extract<ToYou, { t: 'come-to' }> | null = null;
  private readonly title = document.title;
  private readonly hideKey = saveKey() + ':hidden';
  readonly hidden: Set<string>;
  paired: string | null = null;
  traveling = false;

  constructor(game: Game) {
    this.game = game;
    let saved: unknown;
    try { saved = JSON.parse(localStorage.getItem(this.hideKey) ?? 'null'); } catch { /* Private storage may be unavailable. */ }
    this.hidden = readHidden(saved);
    document.addEventListener('visibilitychange', () => { if (!document.hidden) document.title = this.title; });
  }

  welcome(m: Extract<ToYou, { t: 'welcome' }>): void {
    this.waved.clear(); this.paired = null;
    if (!m.friends || !this.cameByLink || this.game.phase !== 'gate') return;
    const who = m.people.find(p => !this.hidden.has(p.id));
    if (who) { this.waiting = who.id; this.game.ui.line(PEOPLE.waiting(who.name), 60); }
  }

  /** Somebody made a link to where they are, and this page came by it. */
  calledTo(m: Extract<ToYou, { t: 'come-to' }>): void {
    this.called = m; this.waiting = null;
    this.game.ui.line(VALLEY_WORDS.called(m.name, spotWords(m.spot), m.here), 60);
    if (this.game.phase === 'town') this.arrived();
  }
  /** Words and a link for this spot, for something that is about to be shared. No link while the town is out of reach. */
  linkHere(): { text: string; url: string | null } {
    const g = this.game, { at } = g.me, text = VALLEY_WORDS.comeText(spotWords(spotOf(at.x, at.y, at.z)));
    if (g.link.state !== 'live' || g.phase !== 'town') return { text, url: null };
    const code = newId('c');
    g.link.send({ t: 'come-here', code });
    return { text, url: g.comeLink(code) };
  }
  /** One tap: a link that ends where you stand. The code is made here, so that it can be shared before the town has answered. */
  comeHere(): void {
    const g = this.game;
    if (g.link.state !== 'live') { g.ui.line(VALLEY_WORDS.comeOffline, 6); return; }
    const code = newId('c'), { at } = g.me, url = g.comeLink(code), text = VALLEY_WORDS.comeText(spotWords(spotOf(at.x, at.y, at.z)));
    g.link.send({ t: 'come-here', code });
    if (navigator.share && matchMedia('(pointer: coarse)').matches) void navigator.share({ text, url }).then(() => g.ui.line(VALLEY_WORDS.comeShared, 7), () => undefined);
    else void copy(`${text} ${url}`).then((ok) => g.ui.line(ok ? VALLEY_WORDS.comeCopied : url, ok ? 7 : 20));
    g.open(null);
  }

  arrived(): void {
    if (this.called) {
      // The link has done its work. A reload is an ordinary visit again.
      const { spot } = this.called, u = new URL(location.href), there = this.game.town.grown;
      u.searchParams.delete('come'); history.replaceState(null, '', u.pathname + u.search + u.hash);
      this.game.link.remember({ come: null }); this.waiting = null;
      const go = () => this.game.link.send({ t: 'come-go' });
      if (spot === 'pond' || spot === 'town' || spot === 'dam' || this.game.town.wilds) go(); else { this.game.ui.line(VALLEY_WORDS.growing, 20); void there.then(go); }
      return;
    }
    if (this.waiting) this.game.link.send({ t: 'meet-go', to: this.waiting });
    this.waiting = null;
  }

  coming(by: string): void {
    const who = this.game.others.all.get(by);
    if (who) this.game.ui.line(PEOPLE.coming(who.person.name), 4);
  }

  async trip(m: Extract<ToYou, { t: 'meet-trip' }>): Promise<void> {
    const g = this.game;
    g.open(null);
    if (g.sailing.where !== m.where) {
      this.traveling = true;
      try { await g.sailing.meet(m.where, m.isle); } finally { this.traveling = false; }
    }
    if (g.sailing.where !== m.where) return;
    if (!m.where && !inTown(m.at[0], m.at[2])) await g.town.grown;
    const [x, y, z] = m.at, walk = m.where ? g.sailing.walk : g.town.walk;
    const floor = walk.floor(x, z, y + 0.1).y, [sx, sz] = walk.slide(x, z, floor);
    g.me.holding = null; g.me.sitting = false; g.me.place(sx, floor + 0.06, sz, m.yaw);
    g.me.thrown(0.75);
    g.eye.yaw = m.yaw; g.eye.cut();
    const friend = g.others.all.get(m.to);
    const gone = this.called && !friend ? this.called.name : null;
    this.called = null;
    if (friend) g.ui.line(PEOPLE.met(friend.person.name), 4); else if (gone) g.ui.line(VALLEY_WORDS.gone(gone), 6);
  }

  /** Wave at nobody in particular, for a picture. */
  waveFor(seconds: number, time: number): void { this.waveUntil = time + seconds; }
  pose(time: number, fallback: import('../../shared/protocol.ts').Mode): import('../../shared/protocol.ts').Mode {
    return this.cardUntil > time ? 'carry' : this.waveUntil > time ? 'wave' : fallback;
  }

  gesture(m: Extract<ToYou, { t: 'meet-wave' | 'meet-high' | 'meet-judge' | 'meet-card' }>, time: number): void {
    const g = this.game;
    if ('by' in m && this.hidden.has(m.by)) return;
    if (m.t === 'meet-judge') {
      this.ballot = m; g.ui.cards(true); return;
    }
    const who = g.others.all.get(m.by);
    if (m.t === 'meet-card') {
      if (!who && m.by !== g.myId) return;
      const canvas = document.createElement('canvas'); canvas.width = canvas.height = 96;
      const ctx = canvas.getContext('2d')!;
      ctx.fillStyle = '#efcf88'; ctx.fillRect(5, 5, 86, 86);
      ctx.strokeStyle = '#8f502e'; ctx.lineWidth = 4; ctx.strokeRect(9, 9, 78, 78);
      ctx.fillStyle = '#372318'; ctx.font = 'bold 58px Georgia'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText(String(m.n), 48, 51);
      const art = new Sprite(new SpriteMaterial({ map: new CanvasTexture(canvas), depthWrite: false }));
      art.scale.set(0.61, 0.61, 1);
      if (who) who.card = time + 4.7;
      else this.cardUntil = time + 4.7;
      if (m.diver === g.myId) {
        art.position.set(-1.95 + (this.cards.length % 5) * 0.69, 1.6 + Math.floor(this.cards.length / 5) * 0.64, -5.6);
        g.town.group.add(art);
      } else {
        art.position.set(0, 0.27, 0.04);
        (who?.beaver.grip ?? g.beaver.grip).add(art);
      }
      this.cards.push({ art, until: time + 4.7 });
      return;
    }
    if (m.t === 'meet-high') {
      if (m.by !== g.myId && m.to !== g.myId) return;
      g.ui.line(PEOPLE.highPaw, 3); g.ears.chord(0.65); g.ears.splash(m.at, 0.45);
      if (g.phase === 'town') g.town.pond.splash(m.at[0], m.at[2], 0.6);
      else g.sailing.splash(new Vector3(...m.at), 0.6);
      return;
    }
    if (who) who.waving = time + 1.5;
    if (m.by === g.myId) this.waveUntil = time + 1.5;
    if (m.to === g.myId && !m.returned && who) {
      this.replyTo = { id: m.by, until: performance.now() + 4800 };
      g.ui.line(PEOPLE.waved(who.person.name), 4);
    }
    if (m.returned && (m.by === g.myId || m.to === g.myId)) {
      const other = m.by === g.myId ? m.to : m.by;
      this.waved.add(other); this.replyTo = null;
      g.ui.line(PEOPLE.twoWaves, 4);
      const peer = g.others.all.get(other);
      if (peer && !peer.person.place && g.phase === 'town' && g.town.built && peer.at.distanceTo(g.me.at) < 16) {
        const between = g.me.at.clone().lerp(peer.at, 0.5);
        between.y += 0.55;
        g.town.pond.spray.burst(between, { kind: 'drips', size: 0.65, glow: [0.9, 0.55, 0.28] });
      }
      const p = g.p3(g.me.at);
      g.ears.log(69, p, 0.55); g.ears.log(76, p, 0.45, 0.22);
    }
  }

  drawMarkers(time: number): void {
    if (time < this.markerAt) return;
    this.markerAt = time + 0.10;
    const g = this.game, w = pane.w, h = pane.h;
    const marked = [...g.others.all.values()].filter(o => g.friends || this.waved.has(o.person.id))
      .map(o => ({ o, d: o.at.distanceTo(g.me.at) })).sort((a, b) => a.d - b.d);
    const list: { label: string; x: number; y: number }[] = [];
    for (const { o, d } of marked) {
      const elsewhere = (o.person.place ?? null) !== g.sailing.where;
      const screen = elsewhere ? null : g.screen(o.at, 1.25);
      if (screen && screen.x > 18 && screen.x < w - 18 && screen.y > 18 && screen.y < h - 18) continue;
      const direction = o.at.clone().sub(g.me.at);
      const right = new Vector3().setFromMatrixColumn(g.stage.camera.matrixWorld, 0);
      const x = (screen ? screen.x < w / 2 : direction.dot(right) < 0) ? 82 : w - 82;
      let y = Math.min(h - 126, Math.max(116, screen?.y ?? h * 0.45));
      while (list.some(m => m.x === x && Math.abs(m.y - y) < 30)) y += 31;
      list.push({ x, y, label: elsewhere ? PEOPLE.across(o.person.name) : PEOPLE.closeBy(o.person.name, Math.round(d)) });
      if (list.length === 3) break;
    }
    g.ui.markers(list);
  }

  reported(): void { this.game.ui.line(PEOPLE.reported, 5); }

  lost(): void { this.count = null; }
  presence(count: number, lastLeft: number | null): void {
    if (this.watching && this.count === 1 && count > 1) {
      this.watching = false;
      if (document.hidden) {
        document.title = PEOPLE.arrived;
        this.game.ears.visitor();
      } else this.game.ears.armVisitor(false);
    }
    this.count = count;
    this.lastLeft = lastLeft;
  }

  data(isles: IsleCard[]): PeopleData {
    const rows = [...this.game.others.all.values()].map(({ person, at, mode }) => {
      const name = isles.find(i => i.id === person.place)?.name;
      const where = person.place ? (name ? PEOPLE.on(name) : PEOPLE.island)
        : mode === 'hold' || mode === 'ride' ? PEOPLE.flume
        : !inTown(at.x, at.z) || at.z > 50 ? spotWords(spotOf(at.x, at.y, at.z))
        : at.y > 7 ? (at.z > -33 ? PEOPLE.high : PEOPLE.dam)
        : Math.hypot(at.x, at.z) < 11 ? PEOPLE.pond
        : Math.hypot(at.x + 20, at.z + 1.5) < 7 ? PEOPLE.workshop
        : Math.hypot(at.x + 12, at.z - 4) < 5 ? PEOPLE.fire : PEOPLE.town;
      return { id: person.id, name: person.name, coat: person.coat, where };
    });
    const left = this.lastLeft === null ? null : Math.max(0, Math.floor(this.game.link.now / 3_600_000) - this.lastLeft / 3_600_000);
    return { count: this.count, bell: Math.floor(this.game.link.now / 60_000) * 60_000, left, watching: this.watching, paired: this.paired, rows };
  }

  bellInterest(): Interest {
    return { id: 'dusk-bell', kind: 'sign', at: new Vector3(-10.9, 0, 6.3), r: 2, text: PEOPLE.bell, small: bellWords(this.game.link.now), choices: [{ id: 'see', label: PEOPLE.bell }], pick: () => this.game.open('people') };
  }

  tick(time: number): void {
    if (this.ballot && this.ballot.until <= this.game.link.now) { this.ballot = null; this.game.ui.cards(false); }
    while (this.cards[0] && this.cards[0].until < time) {
      const card = this.cards.shift()!.art; card.removeFromParent(); card.material.map?.dispose(); card.material.dispose();
    }
    if (time < this.nextRead) return;
    this.nextRead = time + 1;
    const bell = bellAt(this.game.link.now);
    const inTown = this.game.phase === 'town';
    this.game.stage.lampStrength = bell.active && inTown ? 1.65 : 1;
    if (bell.active && inTown && this.rang !== bell.start) { this.rang = bell.start; this.game.ring(this.game.link.now - bell.start < 12_000 ? 1.25 : 0.42); }
    this.game.refreshMeeting();
  }

  act(what: 'invite' | 'come' | 'watch' | 'wave' | 'go' | 'card' | 'paw' | 'release' | 'hide' | 'report' | 'whisper', id?: string, text?: string): void {
    if (what === 'hide' && id && this.hidden.size < 240) {
      this.hidden.add(id);
      try { localStorage.setItem(this.hideKey, JSON.stringify([...this.hidden])); } catch { /* Still hidden in this tab. */ }
      this.game.link.remember({ hidden: [...this.hidden] }); this.game.link.send({ t: 'meet-hide', id });
      this.game.hideBeaver(id); if (this.paired === id) this.paired = null;
      this.game.refresh();
    }
    if (what === 'report' && id) this.game.link.send({ t: 'meet-report', id });
    if (what === 'paw' && id) { this.game.open(null); this.game.holdOut(id); }
    if (what === 'release' && id) this.game.link.send({ t: 'paw', to: id, letGo: true });
    if (what === 'whisper' && id && text) this.game.link.send({ t: 'say', to: id, text });
    if (what === 'invite') this.game.openInvite();
    if (what === 'come') this.comeHere();
    if (what === 'watch') { this.watching = !this.watching; this.game.ears.armVisitor(this.watching && this.game.save.settings.sound); this.game.refresh(); }
    if (what === 'go' && id) this.game.link.send({ t: 'meet-go', to: id });
    if (what === 'card' && this.ballot) {
      this.game.link.send({ t: 'meet-card', flop: this.ballot.flop, n: Number(id) });
      this.ballot = null; this.game.ui.cards(false);
    }
    if (what === 'wave') {
      const g = this.game, reply = this.replyTo;
      const near = [...g.others.all.values()].filter(o => (o.person.place ?? null) === g.sailing.where && o.at.distanceTo(g.me.at) < 13)
        .sort((a, b) => a.at.distanceTo(g.me.at) - b.at.distanceTo(g.me.at))[0];
      const to = id ?? (reply && reply.until > performance.now() && g.others.all.has(reply.id) ? reply.id : near?.person.id);
      if (to) g.link.send({ t: 'meet-wave', to }); else g.ui.line(PEOPLE.nobodyToWave, 3);
    }
  }
}
