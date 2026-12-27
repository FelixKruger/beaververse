// Leaving town: your own island, other people's, and any GitHub repository with a beaververse.json in it.
import { Vector3 } from 'three';
import type { Game } from './game.ts';
import type { Interest } from './interest.ts';
import type { Place } from './making.ts';
import { GIFT, lines } from './lines.ts';
import type { Ground } from '../play/me.ts';
import { Walk } from '../engine/walk.ts';
import type { IsleAction, MyIsle } from '../ui/contract.ts';
import { buildIsle } from '../isle/build.ts';
import { fetchIsle, isleFile } from '../isle/github.ts';
import { currentTown, elsewhere, saveKey } from '../net/town.ts';
import { lookUp } from '../make/book.ts';
import type { Dream } from '../../shared/isle-words.ts';
import { newId } from '../../shared/small.ts';

import { ISLE } from '../ui/words.ts';
import type { OwnIsle, RemovedIsle } from '../../shared/protocol.ts';
import { decent, plainIsle, readIsle, WAYS } from '../../shared/isle.ts';
import type { Isle } from '../../shared/isle.ts';
import type { Offer } from '../../shared/protocol.ts';
import { SUGGESTS, layOver } from '../../shared/suggest.ts';
import { OFFER } from '../ui/agent-words.ts';
import type { Thing } from '../../shared/thing.ts';
import { Paws } from '../isle/paws.ts';
import type { EarthPatch } from '../../shared/earth.ts';
import { EARTH } from '../ui/words.ts';

const wait = (ms: number) => new Promise<void>((ok) => { setTimeout(ok, ms); });

export class Sailing implements Ground {
  readonly paws: Paws;
  private earthQueue: EarthPatch[] = [];
  private earthClock = 0;
  private unsavedEarth = false;
  private sinceKeep = 0;
  private wadeClock = 0;
  private damClock = 0;
  walk = new Walk(() => 0);
  private view: ReturnType<typeof buildIsle> | null = null;
  private isle: Isle | null = null;
  private mine = false;
  title = '';
  private repo: string | null = null;
  private going = false;
  private packed: Thing[] = [];
  /** What the room calls this island. */
  where: string | null = null;
  private readonly game: Game;
  constructor(game: Game) {
    this.game = game;
    this.paws = new Paws(game, () => this.view, () => this.mine && !!this.view && !this.going && !game.ui.busy, p => this.shape(p));
    const settle = () => { while (this.earthQueue.length && this.isle && this.where) this.flushEarth(); this.keepEarth(); };
    addEventListener('pagehide', settle);
    document.addEventListener('visibilitychange', () => { if (document.hidden) settle(); });
    const q = new URLSearchParams(location.search).get('isle');
    if (q) void this.whenReady().then(() => this.sail(q));
  }
  private async whenReady(): Promise<void> { while (!this.game.town.built || this.game.phase === 'gate' || this.game.phase === 'ride') await wait(300); await wait(1500); }

  // ---- ground ---------------------------------------------------------------------------------------------------
  water(x: number, z: number): number | null { return this.view?.water(x, z) ?? null; }
  inside(x: number, z: number): boolean { return Math.hypot(x, z) < 130; }
  get gravity(): number { return this.view?.gravity ?? 1; }

  // ---- the panel ------------------------------------------------------------------------------------------------
  private selected: string | null = null;
  private fresh = false;
  private creating = false;
  private get chosen(): OwnIsle | undefined { return this.game.save.islands.find((i) => i.id === this.selected); }
  card(): MyIsle { const i = this.chosen; return { islands: this.game.save.islands.map((i) => ({ ...i, pending: this.game.save.pendingIslands.some((q) => q.id === i.id) })), removed: this.game.save.removed, selected: i?.id ?? null, here: this.where, fresh: this.fresh, exists: !!i, name: i?.isle.name ?? '', door: i?.isle.door ?? 'me', repo: i?.repo ?? null, json: i ? isleFile(i.isle) : null }; }
  /** These islands were drawn by the beaver named here. Another beaver in the same browser starts with their own, and the first one's wait. */
  belongTo(id: string): void {
    const { save } = this.game, was = save.isleOwner;
    save.isleOwner = id;
    if (!was || was === id) return;
    const shelf = (who: string) => `${saveKey()}:isles:${who}`, empty = { islands: [], pendingIslands: [], removed: null, isle: null };
    const waits = JSON.stringify({ islands: save.islands, pendingIslands: save.pendingIslands, removed: save.removed, isle: save.isle });
    try { if (!elsewhere() || waits.length < 200_000) localStorage.setItem(shelf(was), waits); } catch { /* the town still has whatever it kept */ }
    let mine: unknown = null;
    try { mine = JSON.parse(localStorage.getItem(shelf(id)) ?? 'null'); } catch { /* nothing readable waits */ }
    Object.assign(save, empty, mine ?? {}); this.selected = null;
    this.forgetShelf(id);
  }
  /** Taken back, or gone for good: either way nothing of theirs stays on the shelf. */
  forgetShelf(id: string): void { try { localStorage.removeItem(`${saveKey()}:isles:${id}`); } catch { /* nothing kept there */ } }
  sync(own: OwnIsle[], removed: RemovedIsle | null, reconnect = false): void {
    const { game } = this;
    const local = game.save.islands;
    game.save.pendingIslands = game.save.pendingIslands.filter((i) => !own.some((q) => JSON.stringify(q.isle) === JSON.stringify(i.isle)));
    game.save.islands = own.map((i) => game.save.pendingIslands.find((q) => q.id === i.id) ?? i);
    for (const i of game.save.pendingIslands) if (!game.save.islands.some((q) => q.id === i.id)) game.save.islands.push(i);
    game.save.removed = removed;
    if (reconnect) for (const i of local) {
      const same = own.find((q) => q.id === i.id);
      if ((!same && i.id !== removed?.id) || (same && JSON.stringify(same.isle) !== JSON.stringify(i.isle))) {
        if (!own.some((q) => JSON.stringify(q.isle) === JSON.stringify(i.isle))) {
          if (!same && /^i[a-z0-9]{10}$/.test(i.id)) game.link.send({ t: 'isle-act', action: 'new', id: i.id, isle: i.isle });
          else {
            game.save.pendingIslands = game.save.pendingIslands.filter((q) => q.id !== i.id);
            game.save.islands = [...game.save.islands.filter((q) => q.id !== i.id), ...(same ? [same] : [])];
            if (!this.add(i.isle)) game.save.pendingIslands.push(i);
          }
        }
      }
    }
    const current = this.mine ? game.save.islands.find((i) => i.id === this.where) : undefined;
    if (current) { this.title = current.isle.name; if (JSON.stringify(current.isle) !== JSON.stringify(this.isle)) { this.isle = current.isle; this.view?.patch(current.isle); } }
    game.save.isle = this.chosen?.isle ?? own[0]?.isle ?? null;
    game.keep(); game.refresh();
  }
  ask(what: IsleAction, text?: string): void {
    const { game } = this, mine = this.chosen;
    if (what === 'list' || what === 'select' || what === 'start') game.ui.line('');
    if (what === 'list') { this.selected = null; this.fresh = false; game.open('isle'); }
    if (what === 'select') { this.selected = text ?? null; this.fresh = false; game.refresh(); }
    if (what === 'start') {
      this.creating = true;
      if (text) this.dream(text); else { this.fresh = true; this.selected = null; game.open('isle'); game.refresh(); }
    }
    if (what === 'change' && mine) { if (this.where !== mine.id) { game.ui.line(ISLE.changeHere, 7); return; } this.creating = false; game.open(null); game.making.active = true; game.ui.compose({ kind: 'isle', title: lines.isle.change, ghosts: ISLE.ghosts, more: (t) => game.finish('isle', t) }); }
    if (what === 'go') { const i = mine ?? game.save.islands[0]; if (i) void this.sail(i.id); }
    if (what === 'leave') void this.home();
    if (mine && what.startsWith('door-')) game.link.send({ t: 'isle-act', action: 'door', id: mine.id, door: what.slice(5) as Isle['door'] });
    if (mine && (what === 'rename' || what === 'copy')) game.link.send({ t: 'isle-act', action: what, id: mine.id, ...(text ? { name: text } : {}) });
    if (what === 'delete' && mine) void this.remove(mine.id);
    if (what === 'restore' && game.save.removed) game.link.send({ t: 'isle-act', action: 'restore', id: game.save.removed.id });
    if (what === 'save-file' && mine) { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([isleFile(mine.isle)], { type: 'application/json' })); a.download = 'beaververse.json'; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000); }
    if (what === 'open-file') { let raw: unknown = null; try { raw = JSON.parse(text ?? ''); } catch { /* said below */ } const isle = readIsle(raw); if (isle) this.add(isle); else game.ui.line(lines.isle.lost, 7); }
    if (what === 'link' && text) void this.link(text);
  }
  private async remove(id: string): Promise<void> {
    if (this.where === id) await this.home();
    this.game.link.send({ t: 'isle-act', action: 'delete', id });
  }
  private add(isle: Isle): string | null {
    if (this.game.save.islands.length >= 8) { this.game.ui.line(ISLE.limit, 8); return null; }
    const id = newId('i'); this.selected = id; this.fresh = false;
    this.game.save.pendingIslands.push({ id, isle, at: 0 });
    this.game.save.islands.push({ id, isle, at: 0 }); this.game.save.isle = isle; this.game.keep();
    this.game.link.send({ t: 'isle-act', action: 'new', id, isle });
    return id;
  }
  private async link(repo: string): Promise<void> {
    const r = await fetchIsle(repo);
    if (!r.ok) { this.game.ui.line(r.why, 9); return; }
    this.repo = r.from;
    this.game.link.send({ t: 'isle-link', repo: r.from, ...(this.selected ? { id: this.selected } : {}) });
    this.game.ui.line(`${r.isle.name}.`, 5);
    this.game.refresh();
  }
  private keepMine(isle: Isle, id = this.where): void {
    const old = this.game.save.islands.find((i) => i.id === id);
    if (!old) return;
    this.game.save.pendingIslands = [...this.game.save.pendingIslands.filter((i) => i.id !== old.id), { ...old, isle }];
    this.game.save.islands = this.game.save.islands.map((i) => i.id === old.id ? { ...i, isle } : i);
    this.game.save.isle = isle; this.game.keep();
    this.game.link.send({ t: 'isle-save', id: old.id, base: old.at, isle });
    if (this.mine && this.where === id) this.game.link.send({ t: 'place', where: id, isle });
    this.game.refresh();
  }
  async meet(where: string | null, isle?: Isle): Promise<void> {
    if (where === this.where) return;
    if (where === null) await this.home();
    else if (isle) await this.go(isle, this.game.save.islands.some(i => i.id === where), isle.name, '', where);
  }

  /** A friend sailed somewhere and you are holding their paw, or they changed the island you are both on. */
  follow(where: string | null, isle?: Isle): void {
    if (where === null) { void this.home(); return; }
    if (where === this.where) { if (isle && this.view) { this.isle = this.mine ? isle : decent(isle); this.view.patch(this.isle); } return; }
    if (isle) void this.go(isle, false, isle.name, '', where); else void this.sail(where);
  }

  /** Words become a place, or change the one you are standing in. */
  dream(text: string): void { lookUp((book) => this.dreamt(text, book?.dream)); }
  private dreamt(text: string, dream?: (words: string, seed: number, from?: Isle) => Dream): void {
    const { game } = this, from = !this.creating && this.mine && this.isle ? this.isle : undefined, d = dream?.(text, Math.floor(Math.random() * 1e9), from);
    game.ui.compose(null); game.making.active = false;
    if (!d?.got.length) { game.ui.line(lines.isle.lost, 7); return; }
    const isle: Isle = from ? d.isle : { ...d.isle, things: [...d.isle.things], door: 'link' };
    const id = from ? this.where : this.add(isle);
    this.creating = false;
    if (!id) return;
    if (from) this.keepMine(isle);
    game.taste.saw('compose', 2);
    if (from && this.view) { this.isle = isle; this.view.patch(isle); game.ui.line(d.surprise, 8); game.ears.chord(0.4); } else void this.go(isle, true, isle.name, d.surprise, id);
  }

  async sail(where: string): Promise<void> {
    const own = this.game.save.islands.find((i) => i.id === where);
    if (own) { this.selected = own.id; const found = own.repo ? await fetchIsle(own.repo) : null; const isle = found?.ok ? found.isle : own.isle; await this.go(isle, true, isle.name, '', own.id); return; }
    const known = this.game.islesOut.find((c) => c.id === where), repo = known?.repo ?? (where.includes('/') ? where.replace(/^gh:/, '') : null);
    if (repo) { const r = await fetchIsle(repo); if (r.ok) await this.go(r.isle, false, r.isle.name, '', known?.id ?? `gh:${r.from}`); else this.game.ui.line(r.why, 9); return; }
    try { const r = await fetch(`${currentTown() ? `${currentTown()}/` : ''}world/isles/${encodeURIComponent(where)}.json`), isle = r.ok ? readIsle(await r.json()) : null; if (isle) { await this.go(isle, false, isle.name, '', where); return; } } catch { /* said below */ }
    this.game.ui.line(lines.isle.lost, 6);
  }

  // ---- going and coming -----------------------------------------------------------------------------------------
  private async go(isle: Isle, mine: boolean, name: string, surprise = '', where = `own:${this.game.myId}`): Promise<void> {
    if (this.going) return;
    if (!mine) { isle = decent(isle); name = isle.name; }
    this.going = true;
    const { game } = this;
    game.open(null); game.ears.creak(game.p3(game.me.at), 0.4);
    await this.veil(1);
    await this.drainEarth();
    this.clear();
    this.isle = isle; this.mine = mine; this.title = name; this.where = where;
    game.link.send({ t: 'place', where, ...(mine ? { isle } : {}) });
    const view = this.view = buildIsle(isle, game.stage);
    view.onBreak = (at, size) => game.ears.breach(at, size);
    view.onNote = (midi, at, beats) => game.ears.log(midi, at, 0.5, Math.max(0, beats) * 0.6);
    this.walk = new Walk((x, z) => view.floor(x, z));
    this.walk.add(view.decks, view.solids);
    game.town.show(false);
    game.stage.scene.add(view.group);
    if (view.lamps) game.stage.lamps.push(...view.lamps);
    game.phase = 'isle';
    const [x, y, z] = view.spawn.at;
    game.me.place(x, y, z, view.spawn.yaw);
    game.eye.yaw = view.spawn.yaw; game.eye.pitch = 0.16; game.eye.cut();
    game.stage.setHour(view.hour);
    await this.veil(0);
    game.ui.line(surprise || (mine && isle.door === 'me' && game.friends && game.others.all.size ? lines.isle.private : lines.isle.arrive(name)), 8);
    game.morning.land(where);
    game.taste.saw('leave-town');
    this.going = false;
  }
  async home(): Promise<void> {
    if (this.going || !this.view) return;
    this.going = true;
    const { game } = this;
    await this.veil(1);
    await this.drainEarth();
    this.clear();
    game.town.show(true);
    game.phase = 'town';
    const [x, y, z] = game.dock;
    game.me.place(x, y, z, 0);
    game.eye.yaw = 0; game.eye.cut();
    this.where = null; game.link.send({ t: 'place', where: null });
    await this.veil(0);
    this.going = false;
  }
  private clear(): void {
    this.game.morning.leaveIsland();
    this.paws.close(); this.game.dropQuestion();
    const v = this.view;
    if (!v) return;
    v.group.removeFromParent();
    for (const l of v.lamps ?? []) { const i = this.game.stage.lamps.indexOf(l); if (i >= 0) this.game.stage.lamps.splice(i, 1); }
    v.dispose(); this.view = null;
  }
  private async veil(to: number): Promise<void> { const from = 1 - to; for (let i = 0; i <= 18; i++) { this.game.ui.veil(from + (to - from) * (i / 18), 'mist'); await wait(30); } }

  tick(dt: number): void {
    this.view?.tick?.(dt, this.game.stage.gl.info.render.frame / 60); this.paws.tick(dt);
    this.earthClock += dt; if (this.earthClock > 0.12) this.flushEarth();
    if (this.unsavedEarth && ((this.sinceKeep += dt) >= 3 || (!this.paws.working && !this.earthQueue.length))) this.keepEarth();
    const v = this.view, me = this.game.me;
    this.wadeClock += dt; this.damClock += dt;
    if (v && me.speed > 0.3 && v.water(me.at.x, me.at.z) !== null && this.wadeClock > 0.45) { v.splash(me.at.x, me.at.z, 0.25); this.wadeClock = 0; }
    if (v && this.damClock > 5) { this.damClock = 0; for (const d of v.stream.earth.earth.dams) if (v.stream.flow.depth[d.cell]! > 0.7) { const [x, z] = v.stream.earth.point(d.cell); this.game.ears.creak([x, v.floor(x, z), z], 0.4); break; } }
    if (v && me.state === 'free' && !me.inAir && v.water(me.at.x, me.at.z) !== null) {
      const [x, z] = v.stream.current(me.at.x, me.at.z), deep = (v.water(me.at.x, me.at.z) ?? -99) - v.floor(me.at.x, me.at.z);
      if (deep > 0.12) { me.wet = 1; const k = Math.min(1, deep) * dt * 0.5, at = this.walk.slide(me.at.x + x * k, me.at.z + z * k, me.at.y); me.at.x = at[0]; me.at.z = at[1]; }
    }
  }
  private shape(p: EarthPatch): void {
    if (!this.isle || !this.mine || !this.view) return;
    this.view.sculpt(p); this.isle = { ...this.isle, earth: this.view.stream.earth.earth };
    this.earthQueue.push(p);
  }
  private async drainEarth(): Promise<void> { this.paws.close(); while (this.earthQueue.length) { this.flushEarth(); if (this.earthQueue.length) await wait(130); } this.keepEarth(); }
  private keepEarth(): void {
    if (!this.unsavedEarth) return;
    this.game.keep(); this.unsavedEarth = false; this.sinceKeep = 0;
  }
  private flushEarth(): void {
    if (!this.where || !this.isle || !this.earthQueue.length) return;
    this.earthClock = 0;
    const cells = new Map<number, number>(); let springs: EarthPatch['springs'], dams: EarthPatch['dams'];
    while (this.earthQueue.length) {
      const p = this.earthQueue[0]!;
      if (cells.size + p.cells.filter(([i]) => !cells.has(i)).length > 256) break;
      this.earthQueue.shift(); for (const [i, v] of p.cells) cells.set(i, v); springs = p.springs ?? springs; dams = p.dams ?? dams;
    }
    this.game.link.send({ t: 'isle-earth', id: this.where, patch: { cells: [...cells], ...(springs ? { springs } : {}), ...(dams ? { dams } : {}) } });
    this.game.save.islands = this.game.save.islands.map(i => i.id === this.where ? { ...i, isle: this.isle! } : i); this.game.save.isle = this.isle; this.unsavedEarth = true;
  }
  shaped(id: string, p: EarthPatch, at: number, by: string): void {
    // Our view already includes any strokes still in flight. An echo only advances its revision.
    if (by === this.game.myId) {
      const own = this.game.save.islands.find(i => i.id === id);
      if (own) own.at = at;
    } else if (id === this.where && this.isle && this.view) {
      this.view.sculpt(p); this.isle = { ...this.isle, earth: this.view.stream.earth.earth };
    }
  }
  mirror(): void { const { gl, scene, camera } = this.game.stage; this.view?.drawMirror?.(gl, scene, camera); }

  // ---- things on islands ----------------------------------------------------------------------------------------
  pack(thing: Thing): boolean { if (!this.game.save.isle) return false; this.packed.push(thing); return true; }
  keepThing(thing: Thing, place: Place): void {
    const isle = this.isle;
    if (!isle || !this.mine) return;
    const next: Isle = { ...isle, things: [...isle.things, { id: `t${Date.now().toString(36)}`, thing, at: [place.at.x, place.at.y, place.at.z], yaw: place.yaw, size: place.size }] };
    this.isle = next; this.keepMine(next); this.view?.patch(next);
    this.game.ui.line(lines.thing.kept, 5);
  }
  get onMine(): boolean { return this.mine && !!this.view; }
  /** Is that island under our feet, and ours? */
  standsOn(island: string | undefined): boolean { return this.onMine && !this.going && (!island || island === this.where); }
  called(island: string | undefined): string { return this.game.save.islands.find((i) => i.id === island)?.isle.name ?? ISLE.all; }
  /** A place on the ground in front of us. */
  ahead(): Place { const me = this.game.me, at = new Vector3(me.at.x + Math.sin(me.yaw) * 2.6, 0, me.at.z + Math.cos(me.yaw) * 2.6); at.y = this.view?.floor(at.x, at.z) ?? me.at.y; return { at, yaw: me.yaw + Math.PI, size: 2, spot: null, asks: '' }; }
  /** Your AI has an idea for this island. You see it at once. It is kept only when you say so, and nothing that stands here is lost either way. */
  offered(o: Offer): void {
    const { game } = this, view = this.view, idea = o.isle, here = this.where;
    const made = () => (idea && this.isle ? layOver(this.isle, idea) : null), next = made();
    if (!next || !view || !this.mine || (o.island && o.island !== here)) { game.making.asideFor(o); return; }
    view.patch(next);
    game.lightTalk(o.why);
    const things = idea?.things?.length ?? 0, parts = SUGGESTS.filter((k) => k !== 'things' && idea?.[k] !== undefined).map((k) => OFFER.isleParts[k]!);
    game.putQuestion({ id: `offer${o.id}`, kind: 'own-ground', at: game.me.at, r: 60, text: OFFER.by(game.agentName, o.why), small: parts.length ? OFFER.changesIsle([...parts, ...(things ? [OFFER.isleParts.things!] : [])]) : OFFER.addsIsle(things), choices: [{ id: 'keep', label: OFFER.keep }, { id: 'no', label: OFFER.no }], pick: (c) => {
      // Whatever you dug or placed while looking at it stays, either way.
      const kept = c === 'keep' && this.where === here && this.view === view ? made() : null;
      if (kept) { this.isle = kept; view.patch(kept); this.keepMine(kept); } else if (this.view === view && this.isle) view.patch(this.isle);
      if (c === 'back') game.making.asideFor(o); else game.answerOffer(!!kept, o.id);
    } });
  }

  /** Slaps and splashes are heard here too. */
  hear(on: 'slap' | 'touch', at: Vector3): void { this.view?.hear(on, [at.x, at.y, at.z]); if (on === 'slap' && this.mine && this.view?.stream.earth.earth.dams.some(d => { const p = this.view!.stream.earth.point(d.cell); return Math.hypot(p[0] - at.x, p[1] - at.z) < 3; })) this.shape(this.view.stream.earth.paw('pull', at.x, at.z, 2)); }
  splash(at: Vector3, strength: number): void { this.view?.splash(at.x, at.z, strength); }

  interests(): Interest[] {
    const { view, isle, game } = this, out: Interest[] = [];
    if (!view || !isle) return out;
    const boat = new Vector3();
    view.boat.getWorldPosition(boat);
    for (const o of game.others.all.values()) if ((o.person.place ?? null) === this.where) out.push(game.personInterest(o));
    out.push({ id: 'boat', kind: 'boat', at: boat, r: 3.4, text: lines.isle.boat, choices: [{ id: 'home', label: lines.isle.home }, { id: 'new', label: ISLE.new }, ...(this.mine ? [{ id: 'list', label: ISLE.all }] : [...(/^[ir][a-z0-9]{10}$/.test(this.where ?? '') && game.islesOut.some((i) => i.id === this.where) ? [{ id: 'report', label: ISLE.report, quiet: true }] : [])])], pick: (c) => c === 'report' ? game.link.send({ t: 'report', id: this.where ?? '' }) : c === 'new' ? this.ask('start') : c === 'list' ? this.ask('list') : void this.home() });
    if (!this.mine || this.paws.active) return out;
    const me = game.me.at, ahead = new Vector3(me.x + Math.sin(game.me.yaw) * 2.6, 0, me.z + Math.cos(game.me.yaw) * 2.6);
    ahead.y = view.floor(ahead.x, ahead.z);
    const tree = view.trees.filter((t) => !t.kept).sort((a, b) => Math.hypot(a.x - me.x, a.z - me.z) - Math.hypot(b.x - me.x, b.z - me.z))[0];
    if (tree && Math.hypot(tree.x - me.x, tree.z - me.z) < 2) out.push({ id: `tree${tree.x.toFixed(1)}`, kind: 'tree', at: new Vector3(tree.x, view.floor(tree.x, tree.z), tree.z), r: 2, weight: 0.3, text: lines.isle.tree, choices: [{ id: 'keep', label: lines.isle.keepTree }], pick: () => { const next = { ...isle, keep: [...isle.keep, [tree.x, tree.z] as [number, number]] }; this.isle = next; this.keepMine(next); tree.kept = true; game.ui.line(lines.isle.kept, 6); } });
    const gift = game.morning.packed;
    if (game.stillFor > 2.2 && (view.water(ahead.x, ahead.z) ?? -99) < ahead.y) out.push({
      id: 'ground', kind: 'own-ground', at: me.clone(), r: 1, weight: -0.6, text: this.title,
      choices: [{ id: 'shape', label: EARTH.shape }, { id: 'put', label: gift || this.packed.length ? `${lines.isle.put}: ${(gift ?? this.packed[0]!).name}` : lines.isle.put }, { id: 'change', label: lines.isle.change }, ...(isle.falls.what !== 'nothing' ? [{ id: 'weather', label: lines.isle.weather, quiet: true }] : [])],
      pick: (c) => {
        if (c === 'shape') this.paws.open();
        const place: Place = { at: ahead, yaw: game.me.yaw + Math.PI, size: 2, spot: null, asks: 'whatever you like' };
        if (c === 'put' && gift && isle.things.length >= 200) { game.ui.line(GIFT.crowded,6); return; }
        if (c === 'put' && gift) { this.keepThing(gift,{ ...place,size:1 }); game.morning.placed('island'); }
        else if (c === 'put') { const p = this.packed.shift(); if (p) this.keepThing(p, place); else game.making.beginAt(place); }
        if (c === 'change') { this.creating = false; game.making.active = true; game.ui.compose({ kind: 'isle', title: lines.isle.change, ghosts: ['keep that tree, change everything else', 'more wind', 'make it night, but kinder', 'let the rain fall up'], more: (t) => game.finish('isle', t) }); }
        if (c === 'weather') { const next: Isle = { ...isle, falls: { ...isle.falls, way: WAYS[(WAYS.indexOf(isle.falls.way) + 1) % WAYS.length]! } }; this.isle = next; this.keepMine(next); view.patch(next); game.ears.chord(0.3); }
      },
    });
    return out;
  }
  static readonly blank = plainIsle;
}
