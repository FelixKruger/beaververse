// A small tool at the player's paw. Capture only the working thumb; the other still belongs to the camera.
import { BufferAttribute, BufferGeometry, DoubleSide, Mesh, MeshBasicMaterial, Points, PointsMaterial, Raycaster, RingGeometry, Vector2, Vector3 } from 'three';
import type { Game } from '../game/game.ts';
import type { IsleView } from './build.ts';
import type { Earth, EarthPatch, Paw } from '../../shared/earth.ts';
import { EARTH } from '../ui/words.ts';

export class Paws {
  active = false;
  working = false;
  tool: Paw = 'dig';
  radius = 1.8;
  readonly ring = new Mesh(new RingGeometry(0.92, 1, 64), new MeshBasicMaterial({ color: '#edce91', transparent: true, opacity: 0.55, side: DoubleSide, depthWrite: false }));
  private readonly game: Game;
  private readonly view: () => IsleView | null;
  private readonly allowed: () => boolean;
  private readonly apply: (p: EarthPatch) => void;
  private readonly panel = document.createElement('div');
  private readonly undo: EarthPatch[][] = [];
  private before: Earth | null = null;
  private startDelta: Int16Array | null = null;
  private pointer: number | null = null;
  private target: Vector3 | null = null;
  private cursor = new Vector2();
  private clock = 0;
  private readonly dust = new Float32Array(24 * 3);
  private readonly dustGeometry = new BufferGeometry();
  private readonly dustMaterial = new PointsMaterial({ color: '#9b734b', size: 0.1, transparent: true, opacity: 0.8 });
  private readonly particles: Points;
  private dustAge = 2;
  constructor(game: Game, view: () => IsleView | null, allowed: () => boolean, apply: (p: EarthPatch) => void) {
    this.game = game; this.view = view; this.allowed = allowed; this.apply = apply;
    this.dustGeometry.setAttribute('position', new BufferAttribute(this.dust, 3)); this.particles = new Points(this.dustGeometry, this.dustMaterial); this.particles.frustumCulled = false;
    this.ring.rotation.x = -Math.PI / 2; this.ring.visible = false; this.ring.frustumCulled = false; game.stage.scene.add(this.ring, this.particles);
    this.panel.className = 'earth-tools'; this.panel.hidden = true; this.panel.setAttribute('role', 'toolbar'); this.panel.setAttribute('aria-label', EARTH.shape);
    const style = document.createElement('style'); style.textContent = `body.shaping-earth #ui .thumb{pointer-events:none!important}.earth-tools{position:fixed;z-index:35;top:72px;left:50%;transform:translateX(-50%);display:flex;justify-content:center;gap:4px;flex-wrap:wrap;max-width:calc(100vw - 24px);width:max-content;padding:8px;background:#302e28ed;color:#f0dfbc;border:1px solid #b3a078;border-radius:8px}.earth-tools[hidden]{display:none}.earth-tools button{font:inherit;color:inherit;background:transparent;border:1px solid #9d8d6e;border-radius:4px;min-height:40px;padding:4px 8px;touch-action:manipulation}.earth-tools button[aria-pressed=true]{background:#6b614b}.earth-tools input{width:76px}.earth-tools label{display:flex;gap:4px;align-items:center;font-size:12px}.earth-tools button:focus-visible{outline:2px solid #edce91}@media(max-width:600px){.earth-tools{top:60px;width:calc(100vw - 24px)}.earth-tools button{font-size:12px;min-height:44px}}`;
    this.panel.append(style);
    for (const tool of ['dig', 'pile', 'smooth', 'log', 'spring', 'pull'] as Paw[]) { const b = document.createElement('button'); b.textContent = EARTH[tool]; b.dataset.paw = tool; b.setAttribute('aria-pressed', String(tool === this.tool)); b.onclick = () => { this.end(); this.tool = tool; for (const q of this.panel.querySelectorAll('[data-paw]')) q.setAttribute('aria-pressed', String((q as HTMLElement).dataset.paw === tool)); }; this.panel.append(b); }
    const size = document.createElement('input'); size.type = 'range'; size.min = '1.4'; size.max = '3'; size.step = '0.2'; size.value = String(this.radius); size.setAttribute('aria-label', EARTH.size); size.oninput = () => { this.radius = Number(size.value); };
    const label = document.createElement('label'); label.textContent = EARTH.size; label.append(size); this.panel.append(label);
    for (const [text, fn] of [[EARTH.undo, () => this.back()], [EARTH.done, () => this.close()]] as const) { const b = document.createElement('button'); b.textContent = text; b.onclick = fn; this.panel.append(b); }
    document.body.append(this.panel);
    addEventListener('keydown', e => {
      if ((e.target as HTMLElement)?.closest('input,textarea,[contenteditable=true]')) return;
      if (e.code === 'KeyR' && this.allowed() && !e.repeat) { e.preventDefault(); e.stopImmediatePropagation(); this.active ? this.close() : this.open(); }
      if (this.active && (e.code === 'Escape' || (e.code === 'KeyZ' && (e.ctrlKey || e.metaKey)))) { e.preventDefault(); e.stopImmediatePropagation(); e.code === 'Escape' ? this.close() : this.back(); }
    }, true);
    const canvas = game.stage.gl.domElement;
    canvas.addEventListener('pointerdown', e => {
      if (!this.active || this.pointer !== null || e.button !== 0 || (e.pointerType === 'touch' && e.clientX > innerWidth * 0.72)) return;
      e.preventDefault(); e.stopImmediatePropagation(); canvas.setPointerCapture(e.pointerId); this.pointer = e.pointerId; this.cursor.set(e.clientX, e.clientY);
      this.before = structuredClone(this.view()!.stream.earth.earth); this.startDelta = this.view()!.stream.earth.delta.slice(); this.working = true; this.game.me.state = 'held'; this.clock = 1; this.tick(0);
    }, true);
    canvas.addEventListener('pointermove', e => { if (!this.active) return; if (this.pointer === null || this.pointer === e.pointerId) this.cursor.set(e.clientX, e.clientY); if (this.pointer === e.pointerId) { e.preventDefault(); e.stopImmediatePropagation(); } }, true);
    for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) canvas.addEventListener(type, e => { if (this.pointer !== (e as PointerEvent).pointerId) return; e.stopImmediatePropagation(); this.end(); }, true);
    addEventListener('blur', () => this.end());
  }
  open(): void { if (!this.allowed()) return; this.active = true; document.body.classList.add('shaping-earth'); this.panel.hidden = false; this.cursor.set(innerWidth / 2, innerHeight * 0.6); const first = !this.game.save.done.includes('earth'); this.game.ui.line(first ? EARTH.teach : EARTH.camera, 7); if (first) { this.game.save.done.push('earth'); this.game.keep(); } }
  close(): void { this.end(); this.active = false; document.body.classList.remove('shaping-earth'); this.panel.hidden = true; this.ring.visible = false; }
  private end(): void {
    const field = this.view()?.stream.earth;
    if (this.working && field && this.before && this.startDelta) {
      const cells: [number, number][] = []; field.delta.forEach((v, i) => { if (v !== this.startDelta![i]) cells.push([i, this.startDelta![i]!]); });
      const patches: EarthPatch[] = [];
      for (let i = 0; i < cells.length; i += 256) patches.push({ cells: cells.slice(i, i + 256) });
      if (JSON.stringify(field.earth.springs) !== JSON.stringify(this.before.springs) || JSON.stringify(field.earth.dams) !== JSON.stringify(this.before.dams)) patches.push({ cells: [], springs: this.before.springs, dams: this.before.dams });
      if (patches.length) { this.undo.push(patches); if (this.undo.length > 24) this.undo.shift(); }
    }
    if (this.working) this.game.me.state = 'free'; this.working = false; this.pointer = null; this.before = null; this.startDelta = null;
  }
  back(): void { this.end(); for (const p of this.undo.pop() ?? []) this.apply(p); }
  tick(dt: number): void {
    const v = this.view();
    this.dustAge += dt; this.particles.visible = this.dustAge < 0.45;
    if (this.particles.visible) { for (let i = 0; i < 24; i++) { this.dust[i * 3] = this.dust[i * 3]! + Math.sin(i * 5) * dt; this.dust[i * 3 + 1] = this.dust[i * 3 + 1]! + (1.7 - this.dustAge * 8) * dt; this.dust[i * 3 + 2] = this.dust[i * 3 + 2]! + Math.cos(i * 7) * dt; } this.dustGeometry.getAttribute('position').needsUpdate = true; }
    if (!v || !this.active) return;
    const ray = new Raycaster(); ray.setFromCamera(new Vector2(this.cursor.x / innerWidth * 2 - 1, 1 - this.cursor.y / innerHeight * 2), this.game.stage.camera);
    let last = ray.ray.origin.clone(), hit: Vector3 | null = null;
    for (let t = 0.2; t < 110; t += 0.2) { const p = ray.ray.at(t, new Vector3()); if (p.y <= v.floor(p.x, p.z)) { const f = (last.y - v.floor(last.x, last.z)) / Math.max(0.0001, last.y - v.floor(last.x, last.z) - p.y + v.floor(p.x, p.z)); hit = last.lerp(p, Math.min(1, f)); hit.y = v.floor(hit.x, hit.z); break; } last = p; }
    this.target = hit; const valid = hit && Math.hypot(hit.x - this.game.me.at.x, hit.z - this.game.me.at.z) < 9 && !v.stream.earth.protected[v.stream.earth.cell(hit.x, hit.z)];
    this.ring.visible = !!hit; if (hit) {
      this.ring.position.copy(hit); this.ring.scale.setScalar(this.radius); this.ring.material.color.set(valid ? this.tool === 'dig' ? '#edce91' : '#94d9c6' : '#bd7569');
      const p = this.ring.geometry.getAttribute('position'); for (let i = 0; i < p.count; i++) p.setZ(i, (v.floor(hit.x + p.getX(i) * this.radius, hit.z - p.getY(i) * this.radius) + 0.07 - hit.y) / this.radius); p.needsUpdate = true;
    }
    this.clock += dt;
    if (!this.working || !hit || !valid || this.clock < 0.11) return;
    this.clock = 0;
    const [vx, vz] = v.stream.current(hit.x, hit.z), axis = Math.hypot(vx, vz) > 0.05 ? Math.abs(vx) > Math.abs(vz) ? 1 : 0 : Math.abs(Math.sin(this.game.me.yaw)) > 0.7 ? 1 : 0;
    const patch = v.stream.earth.paw(this.tool, hit.x, hit.z, this.radius, axis);
    if (!patch.cells.length && !patch.dams && !patch.springs) return;
    this.apply(patch); this.game.me.yaw = Math.atan2(hit.x - this.game.me.at.x, hit.z - this.game.me.at.z);
    this.game.me.mode = 'chew'; this.game.ears.step([hit.x, hit.y, hit.z], v.stream.water(hit.x, hit.z) === null ? 'grass' : 'water', 2);
    for (let i = 0; i < 24; i++) this.dust.set([hit.x + Math.sin(i) * 0.2, hit.y + 0.15, hit.z + Math.cos(i) * 0.2], i * 3); this.dustAge = 0;
    if (this.tool === 'spring' || this.tool === 'log' || this.tool === 'pull') this.end();
  }
}
