// The big maple leaf that beavers float under, and how a body lies on the ground or hangs in the air. All leaves are one draw.
import { BufferGeometry, Color, DynamicDrawUsage, Euler, InstancedMesh, Matrix4, Quaternion, Vector3 } from 'three';
import type { Object3D } from 'three';
import { Kit, mixHex } from '../engine/kit.ts';
import { clamp, fbm, smoothstep } from '../engine/noise.ts';
import { paint } from '../engine/paint.ts';
import type { Mode } from '../../shared/protocol.ts';

/** Half of a maple leaf, from the stem round to the tip: angle from the tip in degrees, and reach. The other half is its mirror. */
const EDGE: readonly (readonly [deg: number, reach: number])[] = [
  [180, 0.16], [164, 0.3], [150, 0.47], [139, 0.55], [133, 0.46], [122, 0.5], [112, 0.6], [103, 0.74], [96, 0.66], [88, 0.78], [79, 0.99], [73, 0.84], [67, 0.8], [60, 0.56], [53, 0.47], [47, 0.52], [40, 0.78], [35, 0.79], [31, 0.93], [25, 0.82], [18, 0.77], [12, 0.92], [7, 0.93], [0, 1.16],
];
const WIDE = 1.12;
/** Where the paws hold it, in the leaf's own space, and how high that is on a hanging beaver. */
export const STEM = { y: -0.82, hand: 1.13, z: 0.1 } as const;

/** Lying on the air, stem down: the blade is cupped like a hand, with five ribs from one point. */
export function leafGeometry(): BufferGeometry {
  const kit = new Kit(41), around: [number, number][] = [];
  for (const [d, r] of EDGE) around.push([d, r]);
  for (const [d, r] of [...EDGE].reverse().slice(1, -1)) around.push([-d, r]);
  const rings = [0, 0.3, 0.62, 0.86, 1], P: number[] = [], N: number[] = [], T: number[] = [], C: number[] = [], I: number[] = [], n = around.length;
  const at = (k: number, u: number): [number, number, number] => {
    const [deg, reach] = around[k % n]!, a = (deg * Math.PI) / 180, r = reach * u * WIDE, x = Math.sin(a) * r, z = Math.cos(a) * r - 0.18 * u;
    // Ribs stand up a little, the fields between them sag, and the tips curl down.
    const rib = Math.max(...[0, 42, 80, 138].map((q) => Math.exp(-(((Math.abs(deg) - q) / 9) ** 2))));
    return [x, 0.1 - 0.34 * (r / WIDE) ** 2 * u + 0.05 * rib * u + (fbm(x * 3 + 9, z * 3, 2, 2) - 0.5) * 0.1 * u, z];
  };
  for (const side of [1, -1]) {
    const base = P.length / 3;
    for (const u of rings) for (let k = 0; k < n; k++) {
      const p = at(k, u), q = new Vector3(...at(k + 1, Math.max(u, 0.2))).sub(new Vector3(...at(k, Math.max(u, 0.2)))), w = new Vector3(...at(k, Math.max(u, 0.2) + 0.05)).sub(new Vector3(...at(k, Math.max(u, 0.2)))), nn = q.cross(w).normalize();
      if (nn.y < 0) nn.negate();
      P.push(p[0], p[1] + side * 0.006, p[2]); N.push(nn.x * side, nn.y * side, nn.z * side); T.push(p[0], p[2]);
      const deg = Math.abs(around[k]![0]), rib = Math.max(...[0, 42, 80, 138].map((v) => Math.exp(-(((deg - v) / 5) ** 2)))) * (1 - u * 0.6);
      const c = new Color(...mixHex('#c23a1e', '#e88a2c', clamp(0.15 + 0.7 * (1 - u) + (fbm(p[0] * 4, p[2] * 4, 5, 2) - 0.5) * 0.9))).lerp(new Color(...mixHex('#f0b45a', '#ffd98a', 0.4)), rib * 0.75);
      if (side < 0) c.multiplyScalar(1.12);
      C.push(c.r, c.g, c.b);
    }
    for (let i = 0; i + 1 < rings.length; i++) for (let k = 0; k < n; k++) { const a = base + i * n + k, b = base + i * n + ((k + 1) % n), c = a + n, d = b + n; if (side > 0) I.push(a, b, c, b, d, c); else I.push(a, c, b, b, c, d); }
  }
  // Indices are wound for a clockwise walk round the tip; turn them if the first face looks the wrong way.
  const v = (i: number) => new Vector3(P[i * 3], P[i * 3 + 1], P[i * 3 + 2]), t = n * 2 * 3 * 2, f = [I[t]!, I[t + 1]!, I[t + 2]!], up = v(f[1]!).sub(v(f[0]!)).cross(v(f[2]!).sub(v(f[0]!)));
  if (up.y < 0) for (let i = 0; i < I.length; i += 3) [I[i + 1], I[i + 2]] = [I[i + 2]!, I[i + 1]!];
  kit.tris(P, N, T, I, { color: '#ffffff', kind: 'leaf' }, C);
  // A stem that somebody could really hold on to.
  kit.tube([[0, 0.1, -0.15], [0.01, -0.2, -0.05], [-0.01, -0.55, 0.02], [0, -1.02, 0]], (u) => 0.028 + 0.014 * u, { color: '#a5512b', kind: 'wood' }, 7);
  return kit.build();
}

const q = new Quaternion(), e = new Euler(), v = new Vector3(), s = new Vector3(), m = new Matrix4();
interface Held { open: number; seen: number; tilt: number; phase: number }

export class Leaves {
  readonly mesh: InstancedMesh;
  private readonly held = new Map<string, Held>();
  private round = 0;
  private n = 0;
  private time = 0;
  private dt = 0;
  constructor(most = 48) {
    this.mesh = new InstancedMesh(leafGeometry(), paint({ local: true, gobo: 0.2 }, true), most);
    this.mesh.instanceMatrix.setUsage(DynamicDrawUsage); this.mesh.frustumCulled = false; this.mesh.castShadow = true; this.mesh.count = 0; this.mesh.visible = false; this.mesh.name = 'leaves';
  }
  begin(dt: number, time: number): void { this.round++; this.n = 0; this.time = time; this.dt = dt; }
  /** Somebody's leaf this frame. It springs open when it is new, and folds when they let go. */
  hold(id: string, on: boolean, beaver: Object3D, lean: number, speed: number, vy: number): void {
    let h = this.held.get(id);
    if (!h) { if (!on) return; this.held.set(id, (h = { open: 0, seen: 0, tilt: 0, phase: id.length * 1.7 + (id.charCodeAt(1) || 0) })); }
    h.seen = this.round;
    h.open = clamp(h.open + (on ? this.dt / 0.26 : -this.dt / 0.18));
    if (!on && h.open <= 0) { this.held.delete(id); return; }
    if (this.n >= this.mesh.instanceMatrix.count) return;
    h.tilt += (clamp(speed / 12) * 0.4 - clamp(vy / 9) * 0.35 - h.tilt) * (1 - Math.exp(-5 * this.dt));
    // Open with a snap that goes a little too far, then breathe.
    const k = smoothstep(0, 1, h.open) * (1 + 0.24 * Math.sin(Math.min(1, h.open) * Math.PI)), air = Math.sin(this.time * 2.3 + h.phase) * 0.04;
    beaver.updateMatrixWorld();
    v.set(0, STEM.hand - STEM.y * 0.86, STEM.z + 0.03).applyMatrix4(beaver.matrixWorld);
    e.set(h.tilt + air, 0, lean * 0.22 + Math.sin(this.time * 1.7 + h.phase) * 0.05, 'YXZ');
    q.setFromRotationMatrix(m.extractRotation(beaver.matrixWorld)).multiply(new Quaternion().setFromEuler(e));
    s.set(k, 0.55 + 0.45 * k + (1 - k) * 0.5, k).multiplyScalar(1);
    this.mesh.setMatrixAt(this.n++, m.compose(v, q, s));
  }
  end(): void {
    for (const [id, h] of this.held) if (this.round - h.seen > 2) this.held.delete(id);
    this.mesh.count = this.n; this.mesh.visible = this.n > 0;
    if (this.n) this.mesh.instanceMatrix.needsUpdate = true;
  }
}

/** How a whole body leans: flat on the slope it slides down, or swinging under its leaf. */
export class Lie {
  private pitch = 0;
  private bank = 0;
  /** Turn and place the group. `lean` is positive to the beaver's own right. */
  pose(group: Object3D, at: Vector3, yaw: number, mode: Mode, speed: number, vy: number, lean: number, dt: number, still = 0): void {
    const slides = mode === 'slide', hangs = mode === 'glide', goal = slides || mode === 'slip' ? clamp(Math.atan2(-vy, Math.max(2.5, speed)), -0.9, 1.15) * (slides ? 1 : -0.5) : 0, k = 1 - Math.exp(-(slides ? 12 : 9) * dt);
    this.pitch += (goal - this.pitch) * k;
    this.bank += ((hangs ? -lean * 0.62 : slides ? -lean * 0.12 : 0) - this.bank) * (1 - Math.exp(-(hangs ? 4 : 9) * dt));
    group.position.copy(at);
    if (Math.abs(this.pitch) < 0.002 && Math.abs(this.bank) < 0.002) { group.rotation.set(0, yaw, still); return; }
    group.rotation.set(this.pitch, yaw, this.bank + still, 'YXZ');
    if (!hangs && Math.abs(this.bank) < 0.02) return;
    // It swings from the leaf, so the feet go out and the paws stay where they are.
    const high = hangs ? 1.7 : 0;
    group.position.y += high; group.position.add(v.set(0, -high, 0).applyEuler(group.rotation));
  }
}
