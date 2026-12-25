// One world, three sizes. The same scene is looked at up to three times in one frame: as it is; through an eye SCALE times bigger,
// which sees the valley lying in the nest; and through an eye SCALE times smaller, which sees whoever stands at the nest as giants.
// Nothing is copied, so the small valley is never a moment behind the real one.
import { BufferAttribute, BufferGeometry, Matrix4, Mesh, PerspectiveCamera, Vector3 } from 'three';
import type { Object3D, Scene, WebGLRenderer } from 'three';
import { U } from '../engine/uniforms.ts';
import { HEART, NEST, SCALE } from '../../shared/nest.ts';

const heart = new Vector3(...HEART), nest = new Vector3(...NEST);

/** The camera that sees with the same eyes, `k` times as big, standing where a body of that size would stand. */
class Eye extends PerspectiveCamera {
  constructor() { super(); this.matrixAutoUpdate = false; this.matrixWorldAutoUpdate = false; this.userData.other = true; }
  /** Same look, same picture, other metres: the lens reaches `k` times as far, so near and far fall on the same depths as in the main picture. */
  as(camera: PerspectiveCamera, at: Vector3, k: number): this {
    this.position.copy(at); this.quaternion.copy(camera.quaternion);
    this.matrixWorld.compose(at, camera.quaternion, ONE); this.matrixWorldInverse.copy(this.matrixWorld).invert(); this.matrix.copy(this.matrixWorld);
    this.projectionMatrix.copy(camera.projectionMatrix); this.projectionMatrix.elements[14]! *= k; this.projectionMatrixInverse.copy(this.projectionMatrix).invert();
    this.near = camera.near * k; this.far = camera.far * k; this.fov = camera.fov; this.aspect = camera.aspect; this.zoom = camera.zoom;
    this.coordinateSystem = camera.coordinateSystem;
    (this as unknown as { _reversedDepth: boolean })._reversedDepth = camera.reversedDepth;
    return this;
  }
}
const ONE = new Vector3(1, 1, 1);

export interface Cast {
  /** Never part of the valley in the nest: sky, far ridges, and everything that belongs to the treetop. */
  skip(): (Object3D | null | undefined)[];
  /** Drawn in the valley in the nest and nowhere else. */
  only?(): Object3D[];
  /** Whoever and whatever stands at the nest right now. Only these are drawn as giants. */
  giants(): Object3D[];
}

export class Sizes {
  private readonly big = new Eye();
  private readonly small = new Eye();
  private readonly at = new Vector3();
  private readonly cast: Cast;
  /** Draw ranges that end at the edge of the nest. */
  private readonly ends: { geometry: BufferGeometry; count: number }[] = [];
  private readonly swaps: { mesh: Mesh; to: BufferGeometry }[] = [];
  /** How far from the nest the small valley can still be seen. */
  sight = 15;
  /** Haze for giants: 1 would be as thick as for a real mountain there. */
  veil = 0.62;
  constructor(cast: Cast) { this.cast = cast; }

  /** Let this mesh stop at the edge of the nest when it is drawn small. Its triangles are sorted once, inside first. */
  trim(mesh: Mesh, radius: number): void {
    const g = mesh.geometry, p = g.getAttribute('position'), idx = g.getIndex();
    if (!idx) return;
    const from = Array.from(idx.array), inside: number[] = [], outside: number[] = [];
    for (let i = 0; i < from.length; i += 3) {
      const t = [from[i]!, from[i + 1]!, from[i + 2]!];
      (t.every((k) => Math.hypot(p.getX(k) - HEART[0], p.getZ(k) - HEART[2]) < radius) ? inside : outside).push(...t);
    }
    g.setIndex(new BufferAttribute(p.count > 65535 ? new Uint32Array([...inside, ...outside]) : new Uint16Array([...inside, ...outside]), 1));
    this.ends.push({ geometry: g, count: inside.length });
  }
  /** Use another shape for this mesh when it is drawn small. */
  swap(mesh: Mesh, to: BufferGeometry): void { this.swaps.push({ mesh, to }); }

  /** Called with the main picture still bound, right after the scene has been drawn into it. */
  draw(gl: WebGLRenderer, scene: Scene, camera: PerspectiveCamera): void {
    const clear = gl.autoClear, shadows = gl.shadowMap.autoUpdate, fog = U.uFog.value, was = fog.clone();
    gl.autoClear = false; gl.shadowMap.autoUpdate = false;
    if (camera.position.distanceTo(nest) < this.sight) {
      this.at.copy(camera.position).sub(nest).multiplyScalar(SCALE).add(heart);
      const hide = this.cast.skip().filter((o): o is Object3D => !!o && o.visible), full = this.swaps.map((s) => s.mesh.geometry);
      hide.forEach((o) => { o.visible = false; });
      const only = this.cast.only?.() ?? []; only.forEach((o) => { o.visible = true; });
      this.ends.forEach((e) => e.geometry.setDrawRange(0, e.count));
      this.swaps.forEach((s) => { s.mesh.geometry = s.to; });
      // Seen from two metres away there is hardly any air in between, however small the hills are.
      fog.x *= 0.045 * Math.min(1, 2.2 / camera.position.distanceTo(nest)); fog.w *= 0.4;
      gl.render(scene, this.big.as(camera, this.at, SCALE));
      fog.copy(was);
      this.swaps.forEach((s, i) => { s.mesh.geometry = full[i]!; });
      this.ends.forEach((e) => e.geometry.setDrawRange(0, Infinity));
      only.forEach((o) => { o.visible = false; });
      hide.forEach((o) => { o.visible = true; });
    }
    const giants = this.cast.giants();
    if (giants.length) {
      this.at.copy(camera.position).sub(heart).divideScalar(SCALE).add(nest);
      const seen = scene.children.map((o) => o.visible), keep = new Set<Object3D>(giants);
      // Whoever holds a giant has to stay lit, and everybody else in the same arms has to step aside.
      const aside: Object3D[] = [];
      for (const o of giants) for (let q = o.parent; q && q !== scene; q = q.parent) { for (const c of q.children) if (!keep.has(c) && c.visible && !holds(c, giants)) { c.visible = false; aside.push(c); } keep.add(q); }
      scene.children.forEach((o) => { if (!(o as { isLight?: boolean }).isLight) o.visible = o.visible && keep.has(o); });
      fog.x *= SCALE * this.veil; fog.y = 0; fog.w = 0;
      gl.render(scene, this.small.as(camera, this.at, 1 / SCALE));
      fog.copy(was);
      scene.children.forEach((o, i) => { o.visible = seen[i]!; });
      aside.forEach((o) => { o.visible = true; });
    }
    gl.autoClear = clear; gl.shadowMap.autoUpdate = shadows;
  }
}
const holds = (o: Object3D, giants: readonly Object3D[]): boolean => giants.some((g) => { for (let q = g.parent; q; q = q.parent) if (q === o) return true; return false; });
/** Straight from valley to nest, for anything that is placed by hand. */
export const toNest = new Matrix4().makeScale(1 / SCALE, 1 / SCALE, 1 / SCALE).setPosition(NEST[0] - HEART[0] / SCALE, NEST[1] - HEART[1] / SCALE, NEST[2] - HEART[2] / SCALE);
