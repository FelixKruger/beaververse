// A small tool at the player's paw. Capture only the working thumb; the other still belongs to the camera.
import { DoubleSide, IcosahedronGeometry, InstancedMesh, Mesh, MeshBasicMaterial, MeshLambertMaterial, Object3D, Raycaster, RingGeometry, Vector2, Vector3 } from 'three';
import type { Game } from '../game/game.ts';
import type { IsleView } from './build.ts';
import type { Earth, EarthPatch, Paw } from '../../shared/earth.ts';
import { cut } from '../ui/cut.ts';
import { icon } from '../ui/icons.ts';
import { EARTH } from '../ui/words.ts';

export class Paws {
  active = false;
  working = false;
  tool: Paw = 'dig';
  radius = 1.8;
  readonly ring = new Mesh(new RingGeometry(0.96, 1, 80), new MeshBasicMaterial({ color: '#edce91', transparent: true, opacity: 0.92, side: DoubleSide, depthWrite: false, depthTest: false }));
  private readonly game: Game;
  private readonly view: () => IsleView | null;
  private readonly allowed: () => boolean;
  private readonly apply: (p: EarthPatch) => void;
  private readonly panel = document.createElement('div');
  private readonly undo: EarthPatch[][] = [];
  private before: Earth | null = null;
  private startDelta: Int16Array | null = null;
  private pointer: number | null = null;
  private readonly logName = document.createElement('span');
  private cursor = new Vector2();
  private clock = 0;
  private readonly particles = new InstancedMesh(new IcosahedronGeometry(1, 0), new MeshLambertMaterial({ color: '#805232' }), 26);
  private readonly clod = new Object3D();
  private dustAge = 2;
  private readonly digAt = new Vector3();
  private readonly scoop = new Vector3();
  private readonly ray = new Raycaster();
  private readonly ndc = new Vector2();
  constructor(game: Game, view: () => IsleView | null, allowed: () => boolean, apply: (p: EarthPatch) => void) {
    this.game = game; this.view = view; this.allowed = allowed; this.apply = apply;
    this.particles.frustumCulled = this.particles.visible = false;
    this.ring.renderOrder = 20; this.ring.rotation.x = -Math.PI / 2; this.ring.visible = false; this.ring.frustumCulled = false; game.stage.scene.add(this.ring, this.particles);
    this.panel.className = 'earth-tools'; this.panel.hidden = true; this.panel.setAttribute('role', 'toolbar'); this.panel.setAttribute('aria-label', EARTH.shape);
    const tools = document.createElement('div'), finish = document.createElement('div');
    tools.className = 'tools'; finish.className = 'finish';
    for (const tool of ['dig', 'pile', 'smooth', 'log', 'spring'] as const) {
      const b = document.createElement('button'), name = tool === 'log' ? this.logName : document.createElement('span');
      b.className = 'slip'; b.dataset.paw = tool; name.textContent = EARTH[tool];
      b.setAttribute('aria-pressed', String(tool === this.tool));
      b.append(icon(tool === 'dig' ? 'paw' : tool, 26), name);
      b.onclick = () => {
        this.end(); this.tool = tool; this.logName.textContent = EARTH.log;
        for (const q of tools.querySelectorAll('button')) q.setAttribute('aria-pressed', String(q === b));
        if (tool === 'log') this.game.ui.line(EARTH.damHint, 3);
      };
      tools.append(cut(b, 'card', { bite: 7 }));
    }
    const size = document.createElement('input'); size.type = 'range'; size.min = '1.4'; size.max = '3'; size.step = '0.2'; size.value = String(this.radius); size.setAttribute('aria-label', EARTH.size); size.oninput = () => { this.radius = Number(size.value); };
    const label = document.createElement('label'); label.textContent = EARTH.size; label.append(size); finish.append(label);
    for (const [text, fn] of [[EARTH.undo, () => this.back()], [EARTH.done, () => this.close()]] as const) { const b = document.createElement('button'); b.className = text === EARTH.undo ? 'peg' : 'slip'; b.textContent = text; b.onclick = fn; finish.append(cut(b, text === EARTH.undo ? 'board' : 'card')); }
    this.panel.append(tools, finish);
    document.getElementById('ui')!.append(cut(this.panel, 'board', { bite: 13 }));
    addEventListener('keydown', e => {
      if ((e.target as HTMLElement)?.closest('input,textarea,[contenteditable=true]')) return;
      if (e.code === 'KeyR' && this.allowed() && !e.repeat) { e.preventDefault(); e.stopImmediatePropagation(); this.active ? this.close() : this.open(); }
      if (this.active && (e.code === 'Escape' || (e.code === 'KeyZ' && (e.ctrlKey || e.metaKey)))) { e.preventDefault(); e.stopImmediatePropagation(); e.code === 'Escape' ? this.close() : this.back(); }
    }, true);
    const canvas = game.stage.gl.domElement;
    canvas.addEventListener('pointerdown', e => {
      if (!this.active || this.pointer !== null || e.button !== 0 || (e.pointerType === 'touch' && e.clientX > innerWidth * 0.72)) return;
      e.preventDefault(); e.stopImmediatePropagation(); canvas.setPointerCapture(e.pointerId); this.pointer = e.pointerId; this.cursor.set(e.clientX, e.clientY);
      const field = this.view()!.stream.earth;
      this.before = field.earth;
      this.startDelta = this.tool === 'log' || this.tool === 'spring' ? null : field.delta.slice();
      this.working = true; this.game.me.state = 'held'; this.clock = 1; this.tick(0);
    }, true);
    canvas.addEventListener('pointermove', e => { if (!this.active) return; if (this.pointer === null || this.pointer === e.pointerId) this.cursor.set(e.clientX, e.clientY); if (this.pointer === e.pointerId) { e.preventDefault(); e.stopImmediatePropagation(); } }, true);
    for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) canvas.addEventListener(type, e => { if (this.pointer !== (e as PointerEvent).pointerId) return; e.stopImmediatePropagation(); this.end(); }, true);
    addEventListener('blur', () => this.end());
  }
  open(): void { if (!this.allowed()) return; this.active = true; document.body.classList.add('shaping-earth'); this.panel.hidden = false; this.cursor.set(innerWidth / 2, innerHeight * 0.6); const first = !this.game.save.done.includes('earth'); this.game.ui.line(first ? EARTH.teach : EARTH.camera, 7); if (first) { this.game.save.done.push('earth'); this.game.keep(); } }
  close(): void { this.end(); this.active = false; document.body.classList.remove('shaping-earth'); this.panel.hidden = true; this.ring.visible = false; }
  private end(): void {
    const field = this.view()?.stream.earth;
    if (this.working && field && this.before) {
      const cells: [number, number][] = [], before = this.startDelta;
      if (before) field.delta.forEach((v, i) => { if (v !== before[i]) cells.push([i, before[i]!]); });
      const patches: EarthPatch[] = [];
      for (let i = 0; i < cells.length; i += 256) patches.push({ cells: cells.slice(i, i + 256) });
      if (JSON.stringify(field.earth.springs) !== JSON.stringify(this.before.springs) || JSON.stringify(field.earth.dams) !== JSON.stringify(this.before.dams)) patches.push({ cells: [], springs: this.before.springs, dams: this.before.dams });
      if (patches.length) { this.undo.push(patches); if (this.undo.length > 24) this.undo.shift(); }
    }
    this.view()?.stream.press(0, 0, 0, 0);
    if (this.working) this.game.me.state = 'free'; this.working = false; this.pointer = null; this.before = null; this.startDelta = null;
  }
  back(): void { this.end(); for (const p of this.undo.pop() ?? []) this.apply(p); }
  tick(dt: number): void {
    const v = this.view();
    this.dustAge += dt; this.particles.visible = this.dustAge < 0.58 && !!v;
    if (this.particles.visible) {
      const t = this.dustAge, c = this.clod;
      for (let i = 0; i < this.particles.count; i++) {
        const at = i < 11 ? this.digAt : this.scoop;
        const speed = i < 11 ? 0.75 : 2.7, k = 0.6 + 0.4 * Math.cos(i * 7.31);
        c.position.copy(at);
        c.position.x += Math.sin(i * 2.4) * (0.14 + t * 1.16) - Math.sin(this.game.me.yaw) * t * speed;
        c.position.z += Math.cos(i * 2.4) * (0.14 + t * 1.16) - Math.cos(this.game.me.yaw) * t * speed;
        c.position.y += 0.16 + t * (1.8 + k * 2.35 - 7.8 * t);
        c.rotation.set(t * 7, i, i + t * 12); c.scale.setScalar((0.025 + k * 0.064) * Math.min(1, (0.58 - t) * 8));
        c.updateMatrix(); this.particles.setMatrixAt(i, c.matrix);
      }
      this.particles.instanceMatrix.needsUpdate = true;
    }
    if (!v || !this.active) return;
    if (v.stream.breaches.length && !this.working) {
      this.ring.visible = false;
      if (this.logName.textContent !== EARTH.log) this.logName.textContent = EARTH.log;
      return;
    }
    const ray = this.ray;
    ray.setFromCamera(this.ndc.set(this.cursor.x / innerWidth * 2 - 1, 1 - this.cursor.y / innerHeight * 2), this.game.stage.camera);
    const last = ray.ray.origin.clone(), p = new Vector3();
    let hit: Vector3 | null = null;
    for (let t = 0.2; t < 110; t += 0.2) {
      ray.ray.at(t, p);
      const height = v.floor(p.x, p.z);
      if (p.y <= height) {
        const above = last.y - v.floor(last.x, last.z);
        hit = last.lerp(p, Math.min(1, above / Math.max(0.0001, above + height - p.y))); hit.y = v.floor(hit.x, hit.z); break;
      }
      last.copy(p);
    }
    const valid = hit && Math.hypot(hit.x - this.game.me.at.x, hit.z - this.game.me.at.z) < 9 && !v.stream.earth.protected[v.stream.earth.cell(hit.x, hit.z)];
    this.ring.visible = !!hit && !v.stream.breaches.length; if (hit) {
      this.ring.position.copy(hit); this.ring.scale.setScalar(this.radius); this.ring.material.color.set(valid ? this.tool === 'dig' ? '#edce91' : '#94d9c6' : '#bd7569');
      this.ring.position.y = Math.max(hit.y, v.stream.water(hit.x, hit.z) ?? -Infinity) + 0.07;
      if (this.tool === 'log') {
        const near = v.stream.earth.earth.dams.some(d => { const [x, z] = v.stream.earth.point(d.cell); return Math.hypot(hit.x - x, hit.z - z) < 2.4; });
        const text = near ? EARTH.pull : EARTH.log;
        if (this.logName.textContent !== text) this.logName.textContent = text;
      }
    }
    this.clock += dt;
    if (this.working && this.tool === 'dig' && hit && valid) v.stream.press(hit.x, hit.z, this.radius, 0.088 * Math.min(1, this.clock / 0.11));
    else v.stream.press(0, 0, 0, 0);
    if (!this.working || !hit || !valid || this.clock < 0.11) return;
    this.clock = 0;
    const [vx, vz] = v.stream.current(hit.x, hit.z), axis = Math.hypot(vx, vz) > 0.05 ? Math.abs(vx) > Math.abs(vz) ? 1 : 0 : Math.abs(Math.sin(this.game.me.yaw)) > 0.7 ? 1 : 0;
    const patch = v.stream.earth.paw(this.tool, hit.x, hit.z, this.radius, axis);
    if (!patch.cells.length && !patch.dams && !patch.springs) return;
    this.apply(patch); this.game.me.yaw = Math.atan2(hit.x - this.game.me.at.x, hit.z - this.game.me.at.z);
    if (patch.cells.length && this.dustAge > 0.34) {
      this.digAt.copy(hit); this.scoop.copy(this.game.me.at);
      const wet = v.water(hit.x, hit.z) !== null;
      this.game.ears.dig([hit.x, hit.y, hit.z], wet ? 'water' : hit.y < v.stream.earth.lake + 0.78 ? 'sand' : 'grass');
      this.particles.material.color.set(wet ? '#564336' : '#805232');
      this.dustAge = 0;
    }
    if (this.tool === 'spring' || this.tool === 'log' || this.tool === 'pull') this.end();
  }
}
