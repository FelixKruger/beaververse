// A paw held out open, big enough to live in. Its shape comes from palm-shape.ts, its floor from shared/palm.ts.
import { Bone, Color, Group, Matrix4, Quaternion, Skeleton, SkinnedMesh, Sphere, Vector3 } from 'three';
import type { BufferGeometry, MeshLambertMaterial } from 'three';
import { clamp } from '../engine/noise.ts';
import { makePaint } from '../engine/paint.ts';
import { FURS } from '../play/beaver.ts';
import type { BeaverLook } from '../play/beaver.ts';
import { PALM } from '../../shared/palm.ts';
import type { PalmAt } from '../../shared/palm.ts';
import { BONES, FINGERS } from './palm-shape.ts';

const SKIN_GLSL = /* glsl */ `
uniform vec3 uCoat, uCoatDark;
varying vec3 vRestN;
// Hair lies from the wrist to the fingers.
float combed(vec3 p, vec3 w, vec2 k) { return texture2D(uDetail, vec2(p.z * k.x, p.y * k.y)).g * w.x + texture2D(uDetail, vec2(p.z * k.x, p.x * k.y)).g * w.y + texture2D(uDetail, vec2(p.y * k.x, p.x * k.y)).g * w.z; }
float parted(vec3 p, vec3 w, vec2 k) { return texture2D(uDetailN, vec2(p.z * k.x, p.y * k.y)).w * w.x + texture2D(uDetailN, vec2(p.z * k.x, p.x * k.y)).w * w.y + texture2D(uDetailN, vec2(p.y * k.x, p.x * k.y)).w * w.z - 0.5; }
vec3 palmSurface(vec3 code) {
  vec3 n = normalize(vWNrm), p = vOPos, rn = normalize(vRestN), toCam = normalize(cameraPosition - vWPos);
  if (!gl_FrontFacing) n = -n;
  float far = length(cameraPosition - vWPos), mid = 1.0 - smoothstep(60.0, 260.0, far), near = 1.0 - smoothstep(12.0, 48.0, far), facing = max(dot(n, toCam), 0.0);
  vec3 w = pow(abs(rn), vec3(4.0)); w /= w.x + w.y + w.z;
  if (vSurf.x > 30.5) {
    float rings = texture2D(uDetail, vec2(p.x * 0.05, p.z * 0.34)).g;
    paintWorldN = n; paintGloss = 0.45;
    return code * mix(0.75, 1.25, rings);
  }
  vec3 warp = p + (tri(p * 0.03, rn).rbr - 0.5) * 2.2;
  float clump = combed(warp, w, vec2(0.011, 0.026)), hair = combed(warp, w, vec2(0.045, 0.13)), h = mix(clump, hair, 0.5);
  float fur = smoothstep(0.30, 0.66, vSurf.y + (hair - 0.5) * 0.7), pad = vSurf.z;
  // Leather: folds as long as a beaver, then cells as big as its paw.
  float fold = tri(warp * 0.052, rn).b, cell = tri(p * mix(0.21, 0.30, pad), rn).b, fine = tri(p * 0.83, rn).b;
  float shade = clamp(max(code.r / 0.205, 0.0), 0.35, 1.0); if (vSurf.y > 0.97) { shade = code.r; }
  vec3 skin = mix(code, vec3(0.205, 0.088, 0.062) * shade, smoothstep(0.75, 0.97, vSurf.y)) * mix(vec3(0.80, 0.74, 0.78), vec3(1.20, 1.12, 1.04), tri(p * 0.021, rn).r);
  skin *= (1.0 - 0.30 * smoothstep(0.12, 0.0, fold) * mid * (1.0 - 0.7 * pad)) * (1.0 - 0.34 * smoothstep(0.20, 0.0, cell) * (0.35 + 0.65 * near) * mid) * (1.0 - 0.20 * smoothstep(0.22, 0.0, fine) * near);
  vec3 dents = triSlope(warp * 0.052, rn) * 0.5 * (1.0 - 0.7 * pad) + triSlope(p * 0.21, rn) * 0.55 * near + triSlope(p * 0.83, rn) * 0.35 * near;
  vec3 coat = mix(uCoat, uCoatDark, 0.35 + 0.6 * smoothstep(-14.0, -48.0, p.z)) * shade * mix(vec3(0.60, 0.54, 0.56), vec3(1.34, 1.25, 1.10), smoothstep(0.26, 0.74, h));
  vec3 across = normalize(cross(n, vec3(0.0, 0.12, 1.0)));
  paintWorldN = normalize(n + mix(-dents, across * (parted(warp, w, vec2(0.011, 0.026)) * 0.7 + parted(warp, w, vec2(0.045, 0.13)) * 0.6) * mid, fur));
  paintGloss = mix(0.10 + 0.10 * pad, 0.05, fur);
  // Light comes through the edge of a finger, and catches in the loose ends of the coat.
  float edge = pow(1.0 - facing, 2.4), behind = max(dot(-toCam, uSunDir), 0.0);
  paintGlow = mix(skin * vec3(1.5, 0.55, 0.42) * edge * uSunCol * (0.10 + 0.34 * behind) + skin * 0.03, coat * edge * (uRimCol * 0.75 + uSunCol * (0.05 + 0.32 * behind * behind)), fur);
  return mix(skin, coat, fur);
}
`;

const SIDE = FINGERS.map((f) => new Vector3(Math.cos(f.fan), 0, -Math.sin(f.fan)));
const REST = new Vector3(0, 0.02, -1).normalize(), v = new Vector3(), q = new Quaternion(), INVERSE = BONES.map((b) => new Matrix4().makeTranslation(-b.head[0], -b.head[1], -b.head[2]));

export class Palm {
  readonly group = new Group();
  readonly at: PalmAt = { x: 0, y: -999, z: 0, yaw: 0 };
  /** 0 is how a paw lies when nobody thinks about it. 1 closes round whoever is in it, -1 is flat out. */
  curl = 0;
  /** It leans into a turn and gives under a landing, in radians: nose down and thumb down. */
  tip = 0; roll = 0;
  /** Where the arm comes from, in the valley's own metres. */
  readonly elbow = new Vector3(0, 0, -1);
  private readonly bones: Bone[];
  private readonly mesh: SkinnedMesh;
  private readonly dye = { uCoat: { value: new Color() }, uCoatDark: { value: new Color() } };
  private readonly bent = FINGERS.map(() => ({ at: 0, v: 0 }));

  constructor(shape: BufferGeometry) {
    const material = makePaint({ local: true, doubleSided: true, gobo: 0.25 }), shared = material.onBeforeCompile;
    material.onBeforeCompile = (s, gl) => {
      shared.call(material, s, gl);
      Object.assign(s.uniforms, this.dye);
      s.vertexShader = s.vertexShader.replace('void main() {', 'varying vec3 vRestN;\nvoid main() { vRestN = normal;');
      s.fragmentShader = s.fragmentShader.replace('void main() {', `${SKIN_GLSL}\nvoid main() {`).replace('diffuseColor.rgb = paintSurface(diffuseColor.rgb);', 'diffuseColor.rgb = palmSurface(diffuseColor.rgb);');
    };
    material.customProgramCacheKey = () => 'palm';
    this.bones = BONES.map((b) => { const o = new Bone(); o.name = b.name; return o; });
    BONES.forEach((b, i) => { const o = this.bones[i]!, up = b.parent < 0 ? [0, 0, 0] : BONES[b.parent]!.head; o.position.set(b.head[0] - up[0]!, b.head[1] - up[1]!, b.head[2] - up[2]!); if (b.parent >= 0) this.bones[b.parent]!.add(o); });
    this.mesh = new SkinnedMesh(shape, material);
    this.mesh.add(this.bones[0]!);
    this.mesh.bind(new Skeleton(this.bones, INVERSE.map((m) => m.clone())), new Matrix4());
    this.mesh.castShadow = this.mesh.receiveShadow = true;
    this.mesh.boundingSphere = new Sphere(new Vector3(0, 0, -6), 62); this.mesh.name = 'palm';
    this.group.name = 'palm'; this.group.add(this.mesh);
    this.group.rotation.order = 'YXZ';
  }

  dress(look: BeaverLook): void { const fur = look.coat ?? FURS[((look.fur % FURS.length) + FURS.length) % FURS.length]!; this.dye.uCoat.value.set(fur.coat); this.dye.uCoatDark.value.set(fur.dark); }

  update(dt: number): void {
    const { at, group, bones } = this;
    group.position.set(at.x, at.y, at.z); group.rotation.set(this.tip, at.yaw, this.roll);
    this.bent.forEach((b, i) => {
      // One after the other, from the little finger on, like anybody's.
      const n = Math.max(1, Math.ceil(dt / 0.01)), h = dt / n, w = 9 - i * 0.7;
      for (let s = 0; s < n; s++) { b.v += ((this.curl - b.at) * w * w - b.v * 2 * 0.62 * w) * h; b.at += b.v * h; }
      const c = clamp(b.at, -1.2, 1.4), thumb = i === FINGERS.length - 1 ? 0.7 : 1;
      bones[2 + i * 2]!.quaternion.setFromAxisAngle(SIDE[i]!, -(c > 0 ? 0.62 : 0.2) * c * thumb);
      bones[3 + i * 2]!.quaternion.setFromAxisAngle(SIDE[i]!, -(c > 0 ? 0.8 : 0.55) * c * thumb);
    });
    group.updateMatrixWorld();
    const wrist = bones[1]!, from = v.setFromMatrixPosition(wrist.matrixWorld), to = this.elbow.clone().sub(from).normalize().applyQuaternion(q.setFromRotationMatrix(group.matrixWorld).invert());
    if (to.z > -0.35) to.setZ(-0.35).normalize();
    // The wrist gives only so far. The rest of the bend is the arm's own.
    wrist.quaternion.setFromUnitVectors(REST, to.lerp(REST, 0.35).normalize());
    wrist.updateMatrixWorld(true);
  }
  /** Where the arm of whoever owns this paw has to end, a little way inside the sleeve. */
  wristAt(out = new Vector3()): Vector3 { return out.set(0, -2.6, PALM.elbow + 24).applyMatrix4(this.bones[1]!.matrixWorld); }
}
