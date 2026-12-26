// The same CPU water the feet use, drawn as a clear painted skin. No GPU simulation or readback.
import { BufferAttribute, BufferGeometry, DataTexture, Group, Mesh, RGBAFormat, LinearFilter, Vector4 } from 'three';
import { Breach, Jam, mist } from './jam.ts';
import { Lips, runningWater } from './current.ts';
import type { Lamp, Stage } from '../engine/stage.ts';
import { EarthField, EARTH_N, EARTH_COUNT, patchEarth } from '../../shared/earth.ts';
import type { Earth, EarthPatch } from '../../shared/earth.ts';
import type { Isle } from '../../shared/isle.ts';
import { Flow, FLOW_DT } from '../../shared/flow.ts';
import { U } from '../engine/uniforms.ts';
import { quality } from '../engine/quality.ts';
import type { IsleUniforms } from './ground.ts';

export class Stream {
  readonly group = new Group();
  readonly earth: EarthField;
  readonly flow: Flow;
  readonly mud: DataTexture;
  private readonly pixels = new Uint8Array(EARTH_COUNT * 4);
  private readonly geometry = new BufferGeometry();
  private readonly material;
  private readonly jams = new Map<number, Jam>();
  private ready?: Breach;
  private readonly stage: Stage;
  readonly breaches: Breach[] = [];
  readonly lamp: Lamp;
  onBreak?: (at: [number, number, number], strength: number) => void;
  private readonly cut = new Float32Array(EARTH_COUNT);
  private lastCut = -1000;
  private paw = 1;
  private readonly u: IsleUniforms;
  private readonly position = new Float32Array(EARTH_COUNT * 3);
  private readonly details = new Float32Array(EARTH_COUNT * 4);
  private clock = 0;
  private drawClock = 0;
  private readonly splashes = Array.from({ length: 4 }, () => new Vector4(0, 0, -999, 0));
  private splashIndex = 0;
  private readonly lips = new Lips();
  private readonly spray;
  private readonly drops = new Float32Array((quality.land < 130 ? 36 : 120) * 3);
  ms = 0;
  constructor(isle: Isle, u: IsleUniforms, stage: Stage, lamp?: Lamp) {
    this.stage = stage;
    this.lamp = lamp ?? { x: 0, y: -999, z: 0, radius: 7, color: [2.4, 1.1, 0.3], phase: 0 };
    this.earth = new EarthField(isle); this.flow = new Flow(EARTH_N, this.earth.step, this.earth.bed, isle.water.level, 0.00002);
    this.mud = new DataTexture(this.pixels, EARTH_N, EARTH_N, RGBAFormat); this.mud.minFilter = this.mud.magFilter = LinearFilter; u.uMudMap.value = this.mud;
    this.u = u; this.spray = mist(this.drops);
    for (let i = 0; i < EARTH_COUNT; i++) {
      this.position[i * 3] = -this.earth.half + i % EARTH_N * this.earth.step;
      this.position[i * 3 + 2] = -this.earth.half + Math.floor(i / EARTH_N) * this.earth.step;
    }
    const indices: number[] = [];
    for (let j = 0; j < EARTH_N - 1; j++) for (let i = 0; i < EARTH_N - 1; i++) { const a = j * EARTH_N + i; indices.push(a, a + EARTH_N, a + 1, a + 1, a + EARTH_N, a + EARTH_N + 1); }
    this.geometry.setAttribute('position', new BufferAttribute(this.position, 3)); this.geometry.setAttribute('water', new BufferAttribute(this.details, 4)); this.geometry.setIndex(indices);
    this.material = runningWater(u, this.splashes);
    const mesh = new Mesh(this.geometry, this.material); mesh.frustumCulled = false; mesh.renderOrder = 3; mesh.name = 'living water'; this.group.add(mesh, this.spray, this.lips);
    this.configure();
    // Water is not saved. A short fixed-step head start lets the first trickle greet its maker.
    for (let i = 0; i < 90 && this.flow.sources.size; i++) this.flow.step(); this.draw();
  }
  load(earth: Earth): void { this.earth.load(earth); this.cut.fill(0); this.configure(); this.draw(); }
  patch(p: EarthPatch): void {
    // A spring or log changes only the lists. Avoid decoding and redrawing the
    // entire bed on the frame when the player pulls the spar.
    if (!p.cells.length) {
      this.earth.earth = patchEarth(this.earth.earth, p);
      this.configure(false);
      return;
    }
    this.earth.apply(p);
    this.mark(p);
    this.configure(); this.draw();
  }
  private mark(p: EarthPatch): void {
    let x = 0, z = 0;
    this.lastCut = U.uTime.value;
    for (const [i] of p.cells) {
      this.cut[i] = this.lastCut + 72;
      const point = this.earth.point(i); x += point[0]; z += point[1];
    }
    const prints = this.u.uPrints.value;
    const radius = Math.sqrt(p.cells.length / Math.PI) * this.earth.step;
    this.paw *= -1;
    prints.unshift(prints.pop()!.set(x / p.cells.length + this.paw * 0.64 * radius, z / p.cells.length, this.lastCut, this.paw));
  }
  private configure(bedChanged = true): void {
    const { flow: f, earth: e } = this; f.sources.clear(); for (const s of e.earth.springs) f.sources.set(s.cell, s.rate); f.barrier.fill(-Infinity);
    for (const [cell, jam] of this.jams) if (!e.earth.dams.some(d => d.cell === cell && d.axis === jam.dam.axis)) {
      this.jams.delete(cell);
      const burst = this.ready ?? new Breach(this.u); this.ready = undefined;
      burst.release(jam);
      this.breaches.push(burst); this.group.add(burst);
      if (this.breaches.length > 4) this.breaches.shift()!.dispose();
      this.onBreak?.([jam.position.x, jam.position.y + 1, jam.position.z], Math.min(1, jam.head * 1.6));
    }
    for (const d of e.earth.dams) {
      const y = e.bed[d.cell]!;
      const reach = Math.max(1, Math.round(1.6 / e.step));
      for (let k = -reach; k <= reach; k++) { const i = d.cell + k * (d.axis ? EARTH_N : 1); if (i >= 0 && i < EARTH_COUNT && (d.axis || Math.floor(i / EARTH_N) === Math.floor(d.cell / EARTH_N))) f.barrier[i] = Math.max(y + 1.55, e.bed[i]!); }
      let jam = this.jams.get(d.cell);
      if (!jam) { jam = new Jam(d); this.jams.set(d.cell, jam); this.group.add(jam); }
      jam.seat(e, (reach + 0.5) * e.step);
    }
    // Build the crest and splinters while placing the dam, away from the moment of release.
    if (this.jams.size && !this.ready) {
      this.ready = new Breach(this.u);
      void this.stage.prepare(this.ready);
    }
    // Steep excavated faces stay bare even for a visitor who missed the strokes.
    if (bedChanged) for (let i = EARTH_N; i < EARTH_COUNT - EARTH_N; i++) {
      const slope = Math.max(Math.abs(e.bed[i + 1]! - e.bed[i - 1]!), Math.abs(e.bed[i + EARTH_N]! - e.bed[i - EARTH_N]!)) / (2 * e.step);
      this.pixels[i * 4 + 3] = e.delta[i] ? Math.min(255, Math.max(0, (slope - 0.31) * 420)) : 0;
    }
    f.wake();
  }
  tick(dt: number): void {
    const t = performance.now(); this.clock += Math.min(dt, 0.15); this.drawClock += dt;
    const stepping = this.clock >= FLOW_DT;
    while (this.clock >= FLOW_DT) { this.flow.step(); this.clock -= FLOW_DT; }
    // On a 60 Hz phone use the intervening frame for the texture and mesh upload.
    // At 30 Hz there may be no intervening frame, so never wait a whole extra step.
    const low = quality.land < 130, period = low ? 1 / 15 : 1 / 30;
    if (this.drawClock > period && (!low || !stepping || this.drawClock >= period + FLOW_DT)) {
      if (!this.flow.sleeping || U.uTime.value - this.lastCut < 73) this.draw();
      this.drawClock = low ? this.drawClock % period : 0;
    }
    this.lamp.y = -999;
    for (const jam of this.jams.values()) jam.strain(this.earth, this.flow, this.lamp.y === -999 ? this.lamp : undefined);
    for (let i = this.breaches.length - 1; i >= 0; i--) {
      const b = this.breaches[i]!;
      if (!b.tick(dt, this.earth, this.flow)) { b.dispose(); this.breaches.splice(i, 1); }
    }
    this.ms = performance.now() - t;
  }
  press(x: number, z: number, radius: number, depth: number): void { this.u.uPress.value.set(x, z, radius, depth); }
  water(x: number, z: number): number | null { const d = this.earth.at(x, z, this.flow.depth); return d > 0.025 ? this.earth.at(x, z) + d : null; }
  current(x: number, z: number): [number, number] { return [this.earth.at(x, z, this.flow.vx), this.earth.at(x, z, this.flow.vz)]; }
  splash(x: number, z: number, strength: number): void { this.splashes[this.splashIndex++ % 4]!.set(x, z, U.uTime.value, strength); }
  private draw(): void {
    let drop = 0; this.lips.count = 0;
    const { bed: h, depth: w } = this.flow;
    for (let i = 0; i < EARTH_COUNT; i++) {
      const d = w[i]!;
      this.position[i * 3 + 1] = h[i]! + d + 0.027;
      this.details[i * 4] = d; this.details[i * 4 + 1] = this.flow.vx[i]!; this.details[i * 4 + 2] = this.flow.vz[i]!; this.details[i * 4 + 3] = this.flow.wet[i]!;
      // Continue the free surface into the first dry sample. The finer land map cuts it back.
      if (!d && i >= EARTH_N && i < EARTH_COUNT - EARTH_N && i % EARTH_N !== 0 && i % EARTH_N !== EARTH_N - 1) {
        let level = Infinity;
        if (w[i - 1]! > 0) level = h[i - 1]! + w[i - 1]!;
        if (w[i + 1]! > 0) level = Math.min(level, h[i + 1]! + w[i + 1]!);
        if (w[i - EARTH_N]! > 0) level = Math.min(level, h[i - EARTH_N]! + w[i - EARTH_N]!);
        if (w[i + EARTH_N]! > 0) level = Math.min(level, h[i + EARTH_N]! + w[i + EARTH_N]!);
        if (level < h[i]!) this.position[i * 3 + 1] = level + 0.027;
      }
      this.pixels[i * 4] = this.flow.wet[i]! * 255;
      this.pixels[i * 4 + 1] = Math.max(this.pixels[i * 4 + 3]! * 0.74, (this.cut[i]! - U.uTime.value) * 255 / 72);
      this.pixels[i * 4 + 2] = Math.min(255, d * 760);
      if (d > 0.035 && this.flow.vx[i]! ** 2 + this.flow.vz[i]! ** 2 > 0.26) {
        const vx = this.flow.vx[i]!, vz = this.flow.vz[i]!;
        const dx = Math.abs(vx) > Math.abs(vz) ? Math.sign(vx) : 0, dz = dx ? 0 : Math.sign(vz);
        const j = i + dx + dz * EARTH_N, fall = h[i]! + d - h[j]! - w[j]!;
        if (fall > this.earth.step * 0.36 && this.flow.barrier[j] === -Infinity && this.flow.barrier[i] === -Infinity) {
          this.lips.pour(this.position[i*3]!, h[i]! + d + 0.044, this.position[i*3+2]!, dx*this.earth.step, dz*this.earth.step, fall);
        }
      }
      if (d > 0.025 && this.flow.vx[i]! ** 2 + this.flow.vz[i]! ** 2 > 1.44 && drop < this.drops.length / 3) {
        const phase = (U.uTime.value * 1.7 + i * 0.618) % 1;
        this.drops[drop * 3] = this.position[i * 3]! + this.flow.vx[i]! * phase * 0.1; this.drops[drop * 3 + 1] = this.position[i * 3 + 1]! + Math.sin(phase * Math.PI) * 0.28; this.drops[drop * 3 + 2] = this.position[i * 3 + 2]! + this.flow.vz[i]! * phase * 0.1; drop++;
      }
    }
    this.geometry.getAttribute('position').needsUpdate = true; this.geometry.getAttribute('water').needsUpdate = true; this.mud.needsUpdate = true;
    this.lips.instanceMatrix.needsUpdate = this.lips.count > 0;
    this.spray.geometry.setDrawRange(0, drop); this.spray.geometry.getAttribute('position').needsUpdate = true;
  }
  dispose(): void {
    for (const jam of this.jams.values()) jam.dispose();
    this.ready?.dispose();
    for (const b of this.breaches) b.dispose();
    this.lips.geometry.dispose(); this.lips.material.dispose(); this.lips.dispose();
    this.geometry.dispose(); this.material.dispose(); this.spray.geometry.dispose(); this.spray.material.dispose(); this.mud.dispose(); this.group.removeFromParent();
  }
}
