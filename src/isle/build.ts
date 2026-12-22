// One small world from one small file. Everything here can be blended to a changed file while somebody stands on it.
import { Color, Group, Mesh, Object3D, Vector3 } from 'three';
import type { PerspectiveCamera, Scene, WebGLRenderer } from 'three';
import type { Isle, Placed } from '../../shared/isle.ts';
import { BPM } from '../../shared/pond.ts';
import type { Hears } from '../../shared/thing.ts';
import type { Deck, Part, Solid } from '../contract.ts';
import { Kit } from '../engine/kit.ts';
import { clamp, lerp, rng, smoothstep as ease } from '../engine/noise.ts';
import { paint } from '../engine/paint.ts';
import { quality } from '../engine/quality.ts';
import { makeRidges } from '../engine/sky.ts';
import type { Lamp, Stage } from '../engine/stage.ts';
import { U } from '../engine/uniforms.ts';
import type { buildThing } from '../make/build.ts';
import { makeLeafBoat } from './boat.ts';
import type { LeafBoat } from './boat.ts';
import { IsleGround, isleGrass, isleUniforms, setTones, trimBank } from './ground.ts';
import { dressIsle, nameBoard, ribbons } from './props.ts';
import type { Props } from './props.ts';
import { makeShape, plant } from './shape.ts';
import type { P3, Shape } from './shape.ts';
import { tonesOf } from './tones.ts';
import type { Tones } from './tones.ts';
import { Grove, WAIST } from './trees.ts';
import { IsleWater } from './water.ts';
import { Puffs, Weather } from './weather.ts';
import { Stream } from './stream.ts';
import type { EarthPatch } from '../../shared/earth.ts';
import { rooted } from './roots.ts';

export { makeLeafBoat } from './boat.ts';
export type { LeafBoat } from './boat.ts';

type ThingView = ReturnType<typeof buildThing>;
type Boat = Object3D & Pick<LeafBoat, 'update' | 'seat'>;

export interface IsleView extends Part {
  group: Group;
  /** Call once a frame. While it is called the island owns the sky, the wind and the mist. */
  tick(dt: number, time: number): void;
  /** Same objects for the life of the view. A change moves them, so they need registering only once. */
  lamps: Lamp[]; solids: Solid[]; decks: Deck[];
  unmirrored: Object3D[];
  floor(x: number, z: number): number;
  water(x: number, z: number): number | null;
  spawn: { at: P3; yaw: number };
  gravity: number;
  hour: number;
  patch(next: Isle): void;
  trees: { x: number; z: number; kept: boolean }[];
  boat: Boat;
  drawMirror(gl: WebGLRenderer, scene: Scene, camera: PerspectiveCamera): void;
  /** A ring on the water, strength about 1 for a jump. */
  splash(x: number, z: number, strength?: number): void;
  /** Tell the things here that something happened: a wave, a slap, a touch. Nearness they notice themselves. */
  hear(on: Hears, at: P3, reach?: number): void;
  /** Set this to give the things here a voice. `inBeats` is how far off the note is. */
  onNote: ((midi: number, at: P3, inBeats: number) => void) | null;
  onBreak?: Stream['onBreak'];
  stream: Stream;
  sculpt(patch: EarthPatch): void;
  dispose(): void;
}

const CHANGE = 1.5;
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
const LAMPS = 30, SOLIDS = 220, RIBBONS = 14, DISCS = 64;

interface Stood { spec: Placed; holder: Group; view: ThingView | null; from: Vector3; to: Vector3; drift: Vector3; size: number; gone: boolean; /** The beat when running water last told it. */ rang: number; age: number }
/** Bits of an older island on their way out, or a newer one on its way in. */
interface Moving { object: Object3D; from: number; to: number; done?: () => void }

export function buildIsle(first: Isle, stage: Stage): IsleView {
  // A copy, so whoever holds the file may go on editing it between changes.
  let isle = structuredClone(first), shape: Shape = makeShape(isle), tones: Tones = tonesOf(isle);
  const group = new Group(), u = isleUniforms(); group.name = `isle ${isle.name}`;
  setTones(u, tones);
  u.uSnow.value = snowOn(isle);
  let ground = new IsleGround(shape, u, null);
  let stream = new Stream(isle, u, stage);
  if (isle.earth?.dig) ground.sculpt((x, z) => stream.earth.difference(x, z));
  const grass = isleGrass(u), board = nameBoard(isle.name), ridges = horizon(isle);
  let change = 1, wide = { land: false, level: isle.water.level, was: isle.water.level };
  const floor = (x: number, z: number) => ground.height(x, z, blend());
  const blend = () => (wide.land ? ease(0, 1, change) : 1);
  const surface = (x: number, z: number) => Math.max(floor(x, z), u.uWaterY.value);

  const weather = new Weather(isle, u, tones, (m) => group.add(m), Math.max(17, isle.land.shape === 'cloud' ? 9 + isle.land.height * 0.3 + 15 : 13 + isle.land.height * 0.42) + isle.water.level * 0.5);
  let water = new IsleWater(u, weather.drops, weather.rings, isle.land.shape === 'cloud'), high = water.dress(shape);
  water.setLevel(isle.water.level);
  let billows: Puffs | null = billow(shape, isle);

  let groves: Grove[] = [];
  const boat = makeLeafBoat(0.06 + ((isle.seed % 7) / 7) * 0.08);
  const lampPool: Lamp[] = Array.from({ length: LAMPS }, () => ({ x: 0, y: -999, z: 0, radius: 1, color: [0, 0, 0], phase: 0 }));
  const solidPool: Solid[] = Array.from({ length: SOLIDS }, () => ({ x: 0, z: 0, y0: -999, y1: -999, r: 0 }));
  const ribbonPool: Extract<Deck, { kind: 'ribbon' }>[] = Array.from({ length: RIBBONS }, () => ({ kind: 'ribbon', points: [], width: 0 }));
  const discPool: Extract<Deck, { kind: 'disc' }>[] = Array.from({ length: DISCS }, () => ({ kind: 'disc', x: 0, y: 0, z: 0, r: -1 }));
  const things = new Map<string, Stood>();
  /** Things still to be put together, nearest the shore first. */
  const waiting: (() => void)[] = [];
  const moving: Moving[] = [];
  let ribbon: Mesh | null = null, kept = -1, props: Props, roots: () => void = () => {}, before: { wind: number; wx: number; wz: number; fogY: number } | null = null, gone = false;
  const hourBefore = stage.hour;
  const skyNow = { hour: isle.sky.hour, tint: new Color(isle.sky.tint), wind: isle.air.wind, mist: isle.air.mist }, skyWas = { ...skyNow, tint: skyNow.tint.clone() };
  let tonesWas = tones, snowWas = u.uSnow.value;

  const boatOut: Boat = Object.assign(new Group(), { update: boat.update, seat: boat.seat });
  boatOut.add(boat.group);
  group.add(ground.mesh, grass, water.lake, ...high, ridges, boatOut, stream.group);
  if (water.bed) group.add(water.bed);
  if (billows) group.add(billows.mesh);

  const view: IsleView = {
    group, lamps: [...lampPool, ...weather.lamps, boat.lamp, stream.lamp], solids: solidPool, decks: [...ribbonPool, ...discPool], unmirrored: [], floor,
    water(x, z) {
      const running = stream.water(x, z);
      const pool = shape.pool(x, z);
      if (pool !== null && blend() > 0.9 && pool > u.uWaterY.value) return Math.max(pool, running ?? -Infinity);
      if (running !== null && running > u.uWaterY.value) return running;
      return floor(x, z) < u.uWaterY.value - 0.02 ? u.uWaterY.value : null;
    },
    spawn: { at: [0, 0, 0], yaw: 0 }, gravity: isle.air.gravity, hour: isle.sky.hour, trees: [], boat: boatOut, onNote: null,
    patch, tick, stream,
    sculpt(p) {
      stream.onBreak = view.onBreak; stream.patch(p); isle.earth = stream.earth.earth;
      if (p.cells.length) { ground.sculpt((x, z) => stream.earth.difference(x, z)); roots(); for (const g of groves) g.place(floor); for (const s of things.values()) { s.to.copy(seat(s.spec)); s.from.copy(s.to); } pools(); }
    },
    drawMirror() { water.drawMirror(stage, [grass, ...view.unmirrored]); },
    splash(x, z, strength = 1) { water.splash(x, z, strength); stream.splash(x, z, strength); },
    hear(on, at, reach = 9) { const beat = beatNow(); for (const s of things.values()) if (s.view && Math.hypot(s.holder.position.x - at[0], s.holder.position.z - at[2]) < reach + s.view.radius) s.view.hear(on, beat); },
    dispose() {
      gone = true;
      if (before) { U.uWind.value.set(before.wx, before.wz, before.wind, U.uWind.value.w); U.uFog.value.y = before.fogY; stage.setHour(hourBefore); }
      for (const s of things.values()) { s.view?.dispose(); s.holder.removeFromParent(); }
      for (const m of moving) m.done?.();
      ground.dispose(); stream.dispose(); water.dispose(); weather.dispose(); billows?.dispose(); groves.forEach((g) => g.dispose()); board.dispose();
      group.traverse((o) => { if (o instanceof Mesh) o.geometry.dispose(); });
      group.removeFromParent();
    },
  };

  growTrees(null);
  for (const g of groves) { g.step(1); g.place(floor); }
  props = dressIsle(isle, shape, (x, z) => ground.natural(x, z), tones, allPlants(), board.face);
  trimBank(props.unmirrored, u);
  roots = rooted(props, stream.earth); roots();
  group.add(props.group);
  settle(); place(isle.things, true); pools();
  return view;

  function beatNow(): number { return (U.uTime.value * BPM) / 60; }
  function allPlants() { return groves.flatMap((g) => g.list); }

  /** Put trees in. Any already standing in the right place stay; kept ones stay whatever they are. */
  function growTrees(old: Grove | null): void {
    const plan = plant(isle, shape), kind = isle.trees.kind, spared = groves.flatMap((g) => (g === old && g.kind === kind ? [] : g.list.filter((t) => t.kept && isle.keep.some((k) => Math.hypot(k[0] - t.x, k[1] - t.z) < 0.4))));
    const fresh = plan.filter((t) => !spared.some((s) => Math.hypot(s.x - t.x, s.z - t.z) < 0.6)), at = (g: Grove, t: { x: number; z: number }) => g.list.findIndex((q) => Math.hypot(q.x - t.x, q.z - t.z) < 0.4);
    let next: Grove | null = null;
    if (kind !== 'none' && fresh.length) {
      next = new Grove(kind, leafOf(isle), isle.seed, fresh, isle.air.gravity);
      const twin = old?.kind === kind ? old : null;
      if (twin) { next.dyeFrom(twin); for (const t of fresh) { const i = at(twin, t); if (i >= 0) Object.assign(t, { size: twin.list[i]!.size, yaw: twin.list[i]!.yaw, pick: twin.list[i]!.pick, heart: twin.list[i]!.heart }); } next.remake(); }
      next.aim((t) => (!old ? 1 : twin && at(twin, t) >= 0 ? 1 : 0), () => 1);
      groves.push(next); group.add(next.group);
    }
    // Trees the new grove has taken over leave the old one at once. The rest shrink away, unless they are kept.
    for (const g of groves) if (g !== next) g.aim((t, i) => (next && g === old && g.kind === kind && at(next, t) >= 0 ? 0 : g.end(i)), (t) => (spared.includes(t) ? 1 : 0));
    view.trees = allPlants().filter((t) => spared.includes(t) || fresh.includes(t));
  }

  /** Where people arrive and the boat waits, once the land is what it will be. */
  function settle(): void {
    // Whoever steps ashore should be looking at the best thing here. Under floating land that is the stair.
    const { at, end, yaw } = props.spawn, [hx, hz] = shape.heart, inland = Math.sin(yaw) * (hx - at[0]) + Math.cos(yaw) * (hz - at[2]) > 0, from = shape.chunks.length || inland ? at : end;
    view.spawn = { at: from, yaw: shape.chunks.length ? yaw : Math.atan2(hx - from[0], hz - from[2]) };
    const spring = stream.earth.earth.springs[0];
    if (spring && !shape.chunks.length) {
      const [x, z] = stream.earth.point(spring.cell);
      view.spawn.yaw = Math.atan2(x - from[0], z - from[2]);
    }
    boatOut.position.set(...props.berth.at); boatOut.rotation.y = props.berth.yaw;
    view.unmirrored = [grass, ...props.unmirrored];
    group.name = `isle ${isle.name}`;
  }

  /** Copy everything solid, walkable and lit into the fixed lists the game already holds. */
  function pools(): void {
    const trunks = groves.flatMap((g) => g.list.flatMap((t, i) => { const s = g.shapeOf(t), k = g.end(i), y = ground.field.at(t.x, t.z); return k > 0.5 ? [{ t, s, y, k: t.size, tall: g.stretch }] : []; }));
    const solids: Solid[] = [...trunks.map(({ t, s, y, k }) => ({ x: t.x, z: t.z, y0: y - 1, y1: y + s.tall * k * 0.5, r: s.girth * k })), ...props.solids];
    for (const s of things.values()) if (!s.gone && s.view) { const r = s.view.radius * 0.62; if (r > 0.25 && s.to.y - surface(s.to.x, s.to.z) < 0.6) solids.push({ x: s.to.x, z: s.to.z, y0: s.to.y - 0.5, y1: s.to.y + s.view.height, r }); }
    // Nothing may block the only way across, so whatever leans over a stair or bridge can be brushed past.
    const ways = shape.chunks.length ? props.decks.flatMap((d) => (d.kind === 'ribbon' ? d.points.filter((_, i) => i % 3 === 0 || i === d.points.length - 1) : [])) : [], blocks = (s: Solid) => ways.some((p) => Math.hypot(p[0] - s.x, p[2] - s.z) < s.r + 0.9 && p[1] < s.y1 && p[1] + 1 > s.y0);
    for (let i = solids.length - 1; i >= 0; i--) if (solids[i]!.r > 0.25 && blocks(solids[i]!)) solids.splice(i, 1);
    solidPool.forEach((p, i) => Object.assign(p, solids[i] ?? { x: 0, z: 0, y0: -999, y1: -999, r: 0 }));
    ribbonPool.forEach((p, i) => { const d = props.decks[i]; if (d?.kind === 'ribbon') { p.points = d.points; p.width = d.width; } else { p.points = []; p.width = 0; } });
    const caps = trunks.filter(({ s }) => s.cap);
    discPool.forEach((p, i) => { const c = caps[i]; if (c) Object.assign(p, { x: c.t.x, y: c.y + c.s.cap!.y * c.k * c.tall, z: c.t.z, r: c.s.cap!.r * c.k }); else p.r = -1; });
    const lit = trunks.filter(({ s }) => s.light).sort((a, b) => b.k - a.k).slice(0, 12).map(({ t, s, y, k, tall }): Lamp => ({ x: t.x, y: y + s.light!.y * k * tall, z: t.z, radius: s.light!.radius * k, color: s.light!.color, phase: 0 }));
    const lamps = [...props.lamps, ...lit];
    lampPool.slice(0, LAMPS - 6).forEach((p, i) => { const l = lamps[i]; if (l) Object.assign(p, l); else p.y = -999; });
  }

  function place(list: Placed[], atOnce: boolean): void {
    for (const [id, s] of things) if (!list.some((p) => p.id === id && same(p.thing, s.spec.thing) && p.size === s.spec.size)) { s.gone = true; s.age = 0; things.delete(id); things.set(`${id} going ${Math.round(U.uTime.value * 1000)}`, s); }
    // The nearest to where you step ashore come first.
    for (const spec of list) {
      const to = seat(spec), old = things.get(spec.id);
      if (old) { old.spec = spec; old.from.copy(old.holder.position); old.to.copy(to); old.age = 0; old.holder.rotation.y = spec.yaw; continue; }
      const holder = new Group(); holder.position.copy(to); holder.rotation.y = spec.yaw; holder.scale.setScalar(atOnce ? 1 : 0.001);
      const s: Stood = { spec, holder, view: null, from: to.clone(), to, drift: new Vector3(), size: 1, gone: false, rang: -99, age: atOnce ? 9 : 0 };
      things.set(spec.id, s); group.add(holder);
      void import('../make/build.ts').then((make) => { waiting.push(() => {
        if (gone || s.gone) return;
        const v = make.buildThing(spec.thing, { size: spec.size }); s.view = v;
        v.onNote = (midi, beat) => view.onNote?.(midi, [holder.position.x, holder.position.y + v.height * 0.5, holder.position.z], beat - beatNow());
        holder.add(v.group); pools();
      }); }).catch(() => {
        // The shapes could not be fetched. A soft lump of the right size and colour keeps the place.
        if (gone || s.gone) return;
        const kit = new Kit(3), wide = Math.min(1, spec.size * 0.4); kit.rock(0, wide * 0.7, 0, wide, wide * 0.8, wide, { color: spec.thing.parts[0]!.c, kind: 'cloth' }, 6);
        const lump = new Mesh(kit.build(), paint({ local: true })); lump.castShadow = true; holder.add(lump);
      });
    }
  }
  /** 0 stands on whatever is there, ground or water. Higher hangs in the air. Below nothing sinks it in. */
  function seat(p: Placed): Vector3 { const base = Math.max(ground.field.at(p.at[0], p.at[2]), isle.water.level, shape.pool(p.at[0], p.at[2]) ?? -99); return new Vector3(p.at[0], p.at[1] < 0 ? base + p.at[1] : Math.max(p.at[1], base), p.at[2]); }

  function patch(next: Isle): void {
    if (change < 1) finish();
    const was = isle; isle = next = structuredClone(next);
    skyWas.hour = skyNow.hour; skyWas.tint.copy(skyNow.tint); skyWas.wind = skyNow.wind; skyWas.mist = skyNow.mist;
    tonesWas = tones; tones = tonesOf(next); snowWas = u.uSnow.value;
    view.gravity = next.air.gravity; view.hour = next.sky.hour;
    weather.patch(next); weather.dye(tones);
    if (next.name !== was.name) board.write(next.name);
    const land = !same(was.land, next.land) && (was.land.shape !== next.land.shape || was.land.size !== next.land.size || was.land.height !== next.land.height) || was.seed !== next.seed, level = was.water.level !== next.water.level;
    wide = { land, level: next.water.level, was: u.uWaterY.value };
    if (land || level) { stream.dispose(); stream = new Stream(next, u, stage, stream.lamp); group.add(stream.group); view.stream = stream; }
    else if (!same(was.earth, next.earth)) stream.load(next.earth ?? { v: 1, dig: '', springs: [], dams: [] });
    if (land) {
      const old = ground, cloudy = (was.land.shape === 'cloud') !== (next.land.shape === 'cloud'), floats = next.land.shape === 'cloud' || was.land.shape === 'cloud';
      shape = makeShape(next);
      ground = new IsleGround(shape, u, old.field);
      group.add(ground.mesh); old.mesh.removeFromParent();
      if (floats) { moving.push({ object: old.mesh, from: 0, to: -30, done: () => { old.mesh.removeFromParent(); old.dispose(); } }, { object: ground.mesh, from: -30, to: 0 }); group.add(old.mesh); ground.morph(1); } else old.dispose();
      for (const h of high) moving.push({ object: h, from: 0, to: -4, done: () => drop(h) });
      if (cloudy) { const lake = water; moving.push({ object: lake.lake, from: lake.lake.position.y, to: lake.lake.position.y - 6, done: () => { lake.lake.removeFromParent(); lake.dispose(); } }); water = new IsleWater(u, weather.drops, weather.rings, next.land.shape === 'cloud'); group.add(water.lake); if (water.bed) group.add(water.bed); }
      high = water.dress(shape);
      for (const h of high) { group.add(h); moving.push({ object: h, from: -4, to: 0 }); }
      const mist = billows; billows = billow(shape, next); if (mist) moving.push({ object: mist.mesh, from: 0, to: -6, done: () => { mist.mesh.removeFromParent(); mist.dispose(); } }); if (billows) group.add(billows.mesh);
    }
    if (next.earth?.dig || was.earth?.dig) { ground.sculpt((x, z) => stream.earth.difference(x, z)); if (!land && !level) roots(); }
    const replant = land || kindOrLeaf(was) !== kindOrLeaf(next) || was.trees.count !== next.trees.count || !same(was.keep, next.keep) || was.air.gravity !== next.air.gravity;
    if (replant) growTrees(groves[groves.length - 1] ?? null);
    if (land || level || replant || was.land.color !== next.land.color || !same(was.things, next.things) || (was.falls.what === 'snow') !== (next.falls.what === 'snow') || was.air.gravity !== next.air.gravity) {
      const old = props; board.face.removeFromParent();
      props = dressIsle(next, shape, (x, z) => ground.natural(x, z), tones, allPlants(), board.face);
      trimBank(props.unmirrored, u);
      roots = rooted(props, stream.earth); roots();
      group.add(props.group);
      // Only a change of land or water sends the stones under and brings new ones up. Otherwise they swap where they stand.
      if (land || level) moving.push({ object: old.group, from: 0, to: -5 - next.land.height * 0.4, done: () => drop(old.group) }, { object: props.group, from: -5 - next.land.height * 0.4, to: 0 }); else drop(old.group);
      settle();
    }
    place(next.things, false); pools(); kept = -1;
    change = 0; step(0);
  }

  function step(dt: number): void {
    if (change < 1) {
      change = Math.min(1, change + dt / CHANGE);
      const k = ease(0, 1, change);
      skyNow.hour = turn(skyWas.hour, isle.sky.hour, k); skyNow.tint.copy(skyWas.tint).lerp(new Color(isle.sky.tint), k); skyNow.wind = lerp(skyWas.wind, isle.air.wind, k); skyNow.mist = lerp(skyWas.mist, isle.air.mist, k);
      setTones(u, tonesWas, tones, k); u.uSnow.value = lerp(snowWas, snowOn(isle), k);
      water.setLevel(lerp(wide.was, wide.level, k));
      if (wide.land && !shape.chunks.length) ground.morph(k);
      for (const m of moving) { m.object.visible = true; m.object.position.y = lerp(m.from, m.to, m.to === 0 ? 1 - Math.pow(1 - change, 3) : change * change); }
      for (const g of groves) { g.step(change); g.place(floor); }
      // Small plants are rooted in the finished land, so they wait until it has nearly arrived.
      const settled = !moving.length || change > 0.82; for (const o of props.unmirrored) o.visible = settled; grass.visible = settled || !shape.chunks.length;
      if (change >= 1) finish();
    }
  }
  function finish(): void {
    change = 1; wide.land = false;
    for (const m of moving) { m.object.position.y = m.to; m.done?.(); } moving.length = 0;
    skyNow.hour = isle.sky.hour; skyNow.tint.set(isle.sky.tint); skyNow.wind = isle.air.wind; skyNow.mist = isle.air.mist; setTones(u, tones); u.uSnow.value = snowOn(isle); water.setLevel(isle.water.level);
    if (!shape.chunks.length) ground.morph(1);
    for (const g of groves) { g.step(1); g.place(floor); }
    groves = groves.filter((g) => { if (g.empty) { g.group.removeFromParent(); g.dispose(); return false; } return true; });
  }

  function tick(dt: number, time: number): void {
    before ??= { wind: U.uWind.value.z, wx: U.uWind.value.x, wz: U.uWind.value.y, fogY: U.uFog.value.y };
    step(dt);
    stream.tick(dt);
    paintSky();
    weather.setTint(skyNow.tint);
    weather.tick(dt, U.uTime.value, stage.camera, stage.focus, surface);
    if (billows) billows.sort(stage.camera.position);
    boat.update(dt, 0);
    for (const s of props.loose) { const b = s.userData.beat as number; s.position.y = (s.userData.home as number) + Math.sin(time * 0.5 + b) * 0.22; s.rotation.set(Math.sin(time * 0.23 + b) * 0.25, time * 0.08 + b, 0); }
    const player = U.uPlayer.value.y > -900 ? U.uPlayer.value : stage.focus, beat = beatNow();
    const near: { d: number; l: Lamp }[] = [];
    // A few things a frame, so that stepping ashore never freezes, however full the island is.
    for (const until = performance.now() + 8; waiting.length && performance.now() < until;) waiting.shift()!();
    for (const [id, s] of things) {
      s.age += dt; const k = clamp(s.age / 0.9), pop = 1 - Math.pow(1 - k, 3) * Math.cos(k * 6);
      if (s.gone) { s.holder.scale.setScalar(Math.max(0.001, 1 - k * 2)); if (k >= 0.5) { s.view?.dispose(); s.holder.removeFromParent(); things.delete(id); } continue; }
      if (s.holder.scale.x !== 1) s.holder.scale.setScalar(k >= 1 ? 1 : Math.max(0.001, Math.max(s.holder.scale.x >= 1 ? 1 : 0, pop)));
      s.holder.position.lerpVectors(s.from, s.to, ease(0, 1, s.age / CHANGE));
      if (!s.view) continue;
      const light = s.view.radius < 1.1 && s.spec.thing.parts.every(p => ['wood', 'bark', 'leaf', 'cloth'].includes(p.m ?? 'wood'));
      if (light) {
        s.holder.position.add(s.drift);
        const waterY = stream.water(s.holder.position.x, s.holder.position.z);
        if (waterY !== null && waterY > s.holder.position.y + 0.1) { const [vx, vz] = stream.current(s.holder.position.x, s.holder.position.z); s.drift.x += vx * dt * 0.3; s.drift.z += vz * dt * 0.3; s.holder.position.y = waterY + 0.03; s.holder.rotation.z = Math.sin(time * 2 + s.to.x) * 0.08; }
      }
      const d = Math.hypot(player.x - s.holder.position.x, player.z - s.holder.position.z);
      if (d < s.view.radius + 2.4) s.view.hear('near', beat);
      const flowing = stream.current(s.holder.position.x, s.holder.position.z);
      if (Math.hypot(...flowing) > 0.3 && stream.water(s.to.x, s.to.z) !== null && beat - s.rang >= 4) { s.rang = beat; s.view.hear('wave', beat); }
      if (d < 70) s.view.update(dt, beat);
      for (const l of s.view.lamps) near.push({ d, l });
    }
    near.sort((a, b) => a.d - b.d);
    lampPool.slice(LAMPS - 6).forEach((p, i) => { const l = near[i]?.l; if (l) { p.x = l.x; p.y = l.y; p.z = l.z; p.radius = l.radius; p.color = l.color; } else p.y = -999; });
    const now = view.trees.filter((t) => t.kept).length;
    if (now !== kept && change >= 1) { kept = now; if (ribbon) drop(ribbon); ribbon = ribbons(groves.flatMap((g) => g.list.flatMap((t) => {
        if (!t.kept || !view.trees.includes(t)) return [];
        const s = g.shapeOf(t), [wx, wz] = s.waist ?? [0, 0], c = Math.cos(t.yaw) * t.size, q = Math.sin(t.yaw) * t.size;
        return [{ x: t.x + wx * c + wz * q, y: floor(t.x, t.z) + (WAIST * g.stretch - 0.12) * t.size, z: t.z - wx * q + wz * c, r: s.girth * t.size * 0.9 }];
      }))); if (ribbon) group.add(ribbon); }
    if (ribbon) ribbon.visible = change >= 1;
  }

  /** The hour's own light, dyed by the island's tint, with its own wind and mist. */
  function paintSky(): void {
    stage.setHour(skyNow.hour);
    const t = skyNow.tint, bright = Math.max(0.2, 0.30 * t.r + 0.55 * t.g + 0.15 * t.b), dye = (c: Color, much: number) => { c.r *= lerp(1, t.r / bright, much); c.g *= lerp(1, t.g / bright, much); c.b *= lerp(1, t.b / bright, much); };
    dye(U.uSkyTop.value, 0.72); dye(U.uSkyMid.value, 0.92); dye(U.uSkyLow.value, 0.78); dye(U.uFogCol.value, 0.9); dye(U.uGlowCol.value, 0.45); dye(U.uRimCol.value, 0.6); dye(U.uSunCol.value, 0.34);
    dye(stage.hemi.color, 0.72); dye(stage.hemi.groundColor, 0.4); stage.sun.color.copy(U.uSunCol.value);
    const m = skyNow.mist; U.uFog.value.x *= 0.28 + 0.95 * m; U.uFog.value.w = clamp(U.uFog.value.w * (0.25 + 1.9 * m)); U.uFog.value.y = u.uWaterY.value;
    U.uWind.value.z = 0.12 + skyNow.wind * 0.62;
  }

  function drop(o: Object3D): void { o.removeFromParent(); o.traverse((c) => { if (c instanceof Mesh && c !== board.face) c.geometry.dispose(); }); }
}

const snowOn = (isle: Isle) => (isle.falls.what === 'snow' && isle.falls.way !== 'up' ? 0.45 + 0.55 * isle.falls.amount : 0);
/** Leaves with whatever snow has settled on them. */
const leafOf = (isle: Isle) => `#${new Color(isle.trees.color).lerp(new Color('#dce8f4'), snowOn(isle) * 0.42).getHexString()}`;
const kindOrLeaf = (isle: Isle) => isle.trees.kind + leafOf(isle);
/** From one hour to another by whichever way round the clock is shorter. */
const turn = (a: number, b: number, k: number) => { const d = ((b - a + 1.5) % 1) - 0.5; return (((a + d * k) % 1) + 1) % 1; };

/** Hills so far off they are only a colour, or for floating land, nothing but air. */
function horizon(isle: Isle): Object3D {
  const g = new Group();
  if (isle.land.shape !== 'cloud') { const r = rng(isle.seed + 5), s = r() * 90, m = makeRidges([{ radius: 420, height: 26 + r() * 30, seed: s, color: '#4f7a5c', base: -2 }, { radius: 640, height: 70 + r() * 80, seed: s + 9, color: '#6f8fa8', base: -2 }]); g.add(m); }
  g.name = 'far hills';
  return g;
}

/** Cloud lying about under floating land, and thick where water falls into it. */
function billow(shape: Shape, isle: Isle): Puffs | null {
  if (!shape.chunks.length) return null;
  const R = rng(isle.seed + 33), list: { x: number; y: number; z: number; r: number; seed: number; squash?: number }[] = [], y = isle.water.level, low = quality.land < 130;
  for (const f of shape.falls) { const p = f.path[f.path.length - 1]!; for (let i = 0; i < 5; i++) list.push({ x: p[0] + (R() - 0.5) * 6, y: y + 0.6 + R() * 1.4, z: p[2] + (R() - 0.5) * 6, r: 2.4 + R() * 1.8, seed: i * 2.3 }); }
  const n = low ? 14 : 34; for (let i = 0; i < n; i++) { const a = i * 2.39996, d = shape.half * (0.75 + 1.3 * Math.sqrt(i / n)); list.push({ x: Math.cos(a) * d, y: y + R() * 1.6 - 0.8, z: Math.sin(a) * d, r: 4.5 + R() * 6, seed: i * 1.7 + 9, squash: 0.55 }); }
  return new Puffs(list, new Color('#fff'));
}
