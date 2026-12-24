import { DirectionalLight, HemisphereLight, PCFShadowMap, PerspectiveCamera, Scene, Vector3, WebGLRenderer } from 'three';
import type { Object3D } from 'three';
import { Picture } from './post.ts';
import { quality, tier } from './quality.ts';
import { makeSky, setHour } from './sky.ts';
import { makeDetailTextures, MAX_LAMPS, U } from './uniforms.ts';

export interface Lamp { x: number; y: number; z: number; radius: number; color: [number, number, number]; phase: number }

/** Renderer, sun, lamps and the frame loop. Everything visible hangs off `scene`. */
export class Stage {
  readonly gl: WebGLRenderer;
  readonly scene = new Scene();
  readonly camera = new PerspectiveCamera(52, 1, 0.12, 1400);
  readonly sun = new DirectionalLight(0xffffff, 1);
  readonly hemi = new HemisphereLight(0xffffff, 0xffffff, 1);
  readonly picture: Picture;
  /** What the lamps, shadows and grass gather around. Usually the player. */
  readonly focus = new Vector3();
  /** Run before the main render, for example to draw the river's mirror. */
  readonly before: ((dt: number) => void)[] = [];
  readonly lamps: Lamp[] = [];
  afterHour?: () => void;
  hour = 0.32;
  lampStrength = 1;
  private readonly ticks: ((dt: number, t: number) => void)[] = [];
  private readonly held = new Map<Lamp, number>();
  private scale = 1;
  private slow = 0;
  private steady = 0;
  private proved = false;
  private last = 0;
  frameMs = 16;

  constructor(canvas: HTMLCanvasElement) {
    this.gl = new WebGLRenderer({ canvas, reversedDepthBuffer: true, antialias: false, powerPreference: 'high-performance' });
    if (!this.gl.capabilities.reversedDepthBuffer) this.camera.near = 0.26;
    this.gl.shadowMap.enabled = true;
    this.gl.shadowMap.type = PCFShadowMap;
    makeDetailTextures();
    this.picture = new Picture(this.gl);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.setScalar(quality.shadow);
    this.sun.shadow.bias = -0.0006;
    this.sun.shadow.normalBias = 0.06;
    this.sun.shadow.radius = 3;
    Object.assign(this.sun.shadow.camera, { left: -62, right: 62, top: 62, bottom: -62, near: 1, far: 320 });
    this.scene.add(this.sun, this.sun.target, this.hemi, makeSky());
    this.resize();
    addEventListener('resize', () => this.resize());
  }

  resize(): void {
    const w = innerWidth, h = innerHeight, ratio = Math.min(devicePixelRatio || 1, quality.pixelRatio) * this.scale;
    this.gl.setPixelRatio(ratio);
    this.gl.setSize(w, h);
    this.camera.aspect = w / h;
    // A tall phone needs a wider lens, or the town becomes a slot.
    this.camera.fov = w < h ? 66 : 52;
    this.camera.updateProjectionMatrix();
    this.picture.resize(Math.floor(w * ratio), Math.floor(h * ratio));
  }

  onTick(fn: (dt: number, t: number) => void): void { this.ticks.push(fn); }

  /** Let the graphics driver build shaders on its own threads, so nothing freezes the first time it is seen. */
  async prepare(thing: Object3D): Promise<void> {
    this.gl.debug.checkShaderErrors = new URLSearchParams(location.search).has('shaders');
    this.gl.setRenderTarget(this.picture.target);
    const done = this.gl.compileAsync(thing, this.camera, this.scene);
    this.gl.setRenderTarget(null);
    await Promise.race([done, new Promise((ok) => { setTimeout(ok, 9000); })]);
  }

  setHour(hour: number): void {
    this.hour = hour;
    const l = setHour(hour);
    this.sun.color.copy(l.sunCol);
    this.hemi.color.copy(l.up);
    this.hemi.groundColor.copy(l.down);
    this.hemi.intensity = l.ambient;
    const g = this.picture.grade;
    g.exposure = l.exposure;
    g.shadowTint.copy(l.shadowTint);
    g.lightTint.copy(l.lightTint);
    this.afterHour?.();
  }

  /** Hand the shader the lamps that matter from here, easing swaps so none pop. */
  private gatherLamps(dt: number): void {
    const f = this.focus, n = Math.min(quality.lamps, MAX_LAMPS);
    const lit = this.lamps.filter((l) => U.uIgnite.value * 1.05 > l.phase && Math.abs(f.x-l.x)+Math.abs(f.z-l.z) < 120 + 2*l.radius);
    const want = new Set(lit.map((l) => ({ l, d: (l.x - f.x) ** 2 + (l.y - f.y) ** 2 + (l.z - f.z) ** 2 - l.radius * l.radius * 4 })).sort((a, b) => a.d - b.d).slice(0, n).map((e) => e.l));
    for (const l of this.held.keys()) if (!want.has(l)) { const v = this.held.get(l)! - dt * 3; if (v <= 0) this.held.delete(l); else this.held.set(l, v); }
    for (const l of want) if (this.held.has(l) || this.held.size < n) this.held.set(l, Math.min(1, (this.held.get(l) ?? 0) + dt * 2.5));
    let i = 0;
    for (const [l, v] of this.held) {
      if (i >= n) break;
      const flick = 0.93 + 0.07 * Math.sin(U.uTime.value * 7 + l.x * 3) * Math.sin(U.uTime.value * 11.3 + l.z);
      U.uLamp.value[i]!.set(l.x, l.y, l.z, l.radius);
      U.uLampCol.value[i]!.set(l.color[0], l.color[1], l.color[2]).multiplyScalar(v * flick * this.lampStrength);
      i++;
    }
    for (; i < MAX_LAMPS; i++) { U.uLamp.value[i]!.set(0, -999, 0, 1); U.uLampCol.value[i]!.set(0, 0, 0); }
  }

  frame(now: number): void {
    const dt = Math.min(0.05, Math.max(0.001, (now - this.last) / 1000));
    this.last = now;
    this.step(dt);
    this.tune(dt);
  }

  step(dt: number): void {
    U.uTime.value += dt;
    for (const fn of this.ticks) fn(dt, U.uTime.value);
    // Snap the shadow box to its own texels so edges do not crawl as you walk.
    const texel = 124 / quality.shadow, f = this.focus;
    this.sun.target.position.set(Math.round(f.x / texel) * texel, f.y, Math.round(f.z / texel) * texel);
    this.sun.position.copy(this.sun.target.position).addScaledVector(U.uSunDir.value, 160);
    this.gatherLamps(dt);
    this.camera.updateMatrixWorld();
    for (const fn of this.before) fn(dt);
    this.picture.render(this.scene, this.camera);
  }

  /** One picture of what the camera sees now, sharper than the screen when the screen is small. */
  still(longest = 2048): HTMLCanvasElement {
    const w = innerWidth, h = innerHeight, ratio = Math.min(3, Math.max(this.gl.getPixelRatio(), longest / Math.max(w, h)));
    this.gl.setPixelRatio(ratio); this.gl.setSize(w, h);
    this.picture.resize(Math.floor(w * ratio), Math.floor(h * ratio));
    for (const fn of this.before) fn(0);
    this.picture.render(this.scene, this.camera);
    const from = this.gl.domElement, c = document.createElement('canvas');
    c.width = from.width; c.height = from.height; c.getContext('2d')!.drawImage(from, 0, 0);
    this.resize();
    this.picture.render(this.scene, this.camera);
    return c;
  }

  /** Trade sharpness for smoothness when a device cannot keep up. */
  private tune(dt: number): void {
    this.frameMs += (dt * 1000 - this.frameMs) * 0.04;
    this.slow = this.frameMs > 27 ? this.slow + dt : Math.max(0, this.slow - dt * 2);
    // Remember a phone that stays smooth, and give it the richer look next visit.
    if (tier === 'low' && !this.proved && (this.steady = this.frameMs < 18 ? this.steady + dt : 0) > 20) { this.proved = true; try { localStorage.setItem('beaver.tier', 'mid'); } catch { /* private window */ } }
    if (this.slow > 2.5 && this.scale > 0.55) { this.scale -= 0.12; this.slow = 0; this.resize(); }
  }

  start(): void {
    this.last = performance.now();
    this.gl.setAnimationLoop((now) => this.frame(now));
  }
}
