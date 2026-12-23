// The moment an AI is let in: a spark leaves the top of the great tree in the colour it chose, comes down, goes once round its beaver and settles at the shoulder.
import { AdditiveBlending, BufferAttribute, BufferGeometry, CatmullRomCurve3, Color, Mesh, ShaderMaterial, Vector3 } from 'three';
import { TREE } from '../../shared/plan.ts';

const MOTES = 64, TAU = Math.PI * 2;
/** Seconds: down from the tree, once round, and to the shoulder. */
export const SPARK = { fall: 2.3, round: 1.25 } as const;
const ease = (t: number) => t * t * (3 - 2 * t);

export class Spark {
  readonly mesh: Mesh<BufferGeometry, ShaderMaterial>;
  readonly at = new Vector3();
  private time = 0;
  private due = 0;
  private next = 0;
  private readonly from: Vector3;
  private readonly spin: number;
  private readonly motes = Array.from({ length: MOTES }, () => ({ at: new Vector3(0, -999, 0), v: new Vector3(), life: 0, size: 0 }));
  private readonly spots = new Float32Array(MOTES * 4 * 3);
  private readonly looks = new Float32Array(MOTES * 4 * 2);

  /** `me` is the beaver. Far from the tree it comes from the side the tree is on. */
  constructor(me: Vector3, hue: number, inTown: boolean) {
    const tree = new Vector3(TREE.x, TREE.height - 3, TREE.z), way = new Vector3().subVectors(tree, me).setY(0), far = way.length();
    this.from = inTown && far < 75 ? tree : me.clone().addScaledVector(way.normalize(), 46).add(new Vector3(0, 34, 0));
    this.at.copy(this.from);
    this.spin = Math.atan2(this.from.x - me.x, this.from.z - me.z);
    const g = new BufferGeometry(), corner = new Float32Array(MOTES * 4 * 2), index: number[] = [];
    for (let i = 0; i < MOTES; i++) { corner.set([-1, -1, 1, -1, 1, 1, -1, 1], i * 8); const o = i * 4; index.push(o, o + 1, o + 2, o, o + 2, o + 3); }
    g.setAttribute('position', new BufferAttribute(this.spots, 3)); g.setAttribute('aLook', new BufferAttribute(this.looks, 2)); g.setAttribute('aCorner', new BufferAttribute(corner, 2)); g.setIndex(index);
    this.mesh = new Mesh(g, new ShaderMaterial({
      transparent: true, depthWrite: false, blending: AdditiveBlending, uniforms: { uTint: { value: new Color().setHSL((((hue % 360) + 360) % 360) / 360, 0.92, 0.55) } },
      vertexShader: 'attribute vec2 aLook, aCorner; varying vec2 vAt; varying float vLit; void main(){ vAt=aCorner; vLit=aLook.y; vec4 p=modelViewMatrix*vec4(position,1.0); p.xy+=aCorner*aLook.x; gl_Position=projectionMatrix*p; }',
      fragmentShader: 'uniform vec3 uTint; varying vec2 vAt; varying float vLit; void main(){ float d=length(vAt); float glow=max(0.0,1.0-d); vec3 c=mix(uTint,vec3(1.0,0.95,0.86),smoothstep(0.78,1.0,glow)); gl_FragColor=vec4(c*(pow(glow,2.4)*1.15+pow(glow,12.0)*2.2)*vLit,1.0); }',
    }));
    this.mesh.frustumCulled = false; this.mesh.renderOrder = 20;
  }

  /** True once it is where the light belongs. `home` is that place at the shoulder, which may move. */
  tick(dt: number, me: Vector3, home: Vector3): boolean {
    this.time += dt;
    const { fall, round } = SPARK, t = this.time;
    if (t < fall) {
      // Out from the crown first, then a long curve down in front of whoever is looking.
      const k = ease(Math.min(1, t / fall)), a = this.spin, top = this.from, out = top.clone().lerp(me, 0.3).add(new Vector3(Math.cos(a) * 7, 3 - top.y * 0.1, -Math.sin(a) * 7)), low = me.clone().add(new Vector3(Math.sin(a) * 4 - Math.cos(a) * 3, 5.5, Math.cos(a) * 4 + Math.sin(a) * 3)), start = me.clone().add(new Vector3(Math.sin(a) * 1.5, 2.5, Math.cos(a) * 1.5));
      new CatmullRomCurve3([top, out, low, start]).getPoint(k, this.at);
    } else {
      const k = Math.min(1, (t - fall) / round), a = this.spin + k * TAU, r = 1.5 - 0.5 * k, circle = new Vector3(me.x + Math.sin(a) * r, me.y + 2.5 - 1.1 * k, me.z + Math.cos(a) * r);
      this.at.copy(circle).lerp(home, ease(Math.max(0, (k - 0.72) / 0.28)));
    }
    // It leaves a little of itself behind all the way.
    for (this.due += dt * 46; this.due > 1; this.due--) {
      const m = this.motes[1 + (this.next++ % (MOTES - 1))]!;
      m.at.copy(this.at); m.v.set((Math.random() - 0.5) * 0.9, -0.25 - Math.random() * 0.5, (Math.random() - 0.5) * 0.9); m.life = 0.75 + Math.random() * 0.75; m.size = 0.1 + Math.random() * 0.14;
    }
    const far = Math.min(3, Math.max(1, this.at.distanceTo(me) / 9));
    this.motes[0]!.at.copy(this.at); this.motes[0]!.life = 1; this.motes[0]!.size = (0.62 + 0.08 * Math.sin(t * 23)) * far;
    this.motes.forEach((m, i) => {
      if (i) { m.life -= dt; m.at.addScaledVector(m.v, dt); }
      const lit = Math.max(0, i ? m.life : 1.25), size = i ? m.size * far * Math.min(1, lit * 1.6) : m.size;
      for (let k = 0; k < 4; k++) { this.spots.set([m.at.x, m.at.y, m.at.z], (i * 4 + k) * 3); this.looks.set([lit ? size : 0, Math.min(1.25, lit)], (i * 4 + k) * 2); }
    });
    this.mesh.geometry.getAttribute('position').needsUpdate = true; this.mesh.geometry.getAttribute('aLook').needsUpdate = true;
    return t >= fall + round;
  }
  dispose(): void { this.mesh.removeFromParent(); this.mesh.geometry.dispose(); this.mesh.material.dispose(); }
}
