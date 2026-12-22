// Other people's islands seen from the dam: a small shape in the mist and one warm light, for every real island linked and no more.
import { AdditiveBlending, BufferAttribute, BufferGeometry, Color, Group, Mesh, PlaneGeometry, ShaderMaterial } from 'three';
import { LANDS, plainIsle } from '../../shared/isle.ts';
import { DAM } from '../../shared/plan.ts';
import type { IsleCard } from '../../shared/protocol.ts';
import type { Part } from '../contract.ts';
import { hashString, lerp, rng, smoothstep as ease } from '../engine/noise.ts';
import { quality } from '../engine/quality.ts';
import { GLSL_WORLD, U } from '../engine/uniforms.ts';
import { makeShape, plant } from './shape.ts';
import type { P3 } from './shape.ts';

const low = quality.land < 130;
/** More lights than this would be a coast, not a lake. The list in the panel still has them all. */
const MOST = 48;
// The far shore closes in at about 95 m, so the islands float well inside it.
const NEAR = -60, FAR = -88, APART = 17;

interface Light { card: IsleCard; at: P3; group: Group; glow: Mesh; streak: Mesh; rise: number; leaving: boolean }

export function makeFarIsles(cards: IsleCard[]): Part & { set(cards: IsleCard[]): void; at(id: string): [number, number, number] | null } {
  const group = new Group(), lights = new Map<string, Light>(), glowShape = new PlaneGeometry(2, 2);
  group.name = 'islands on the lake';

  function berth(card: IsleCard): P3 {
    const R = rng(hashString(card.id) || 1), taken = [...lights.values()];
    let best: P3 = [0, DAM.lake, NEAR], room = -1;
    for (let k = 0; k < 60; k++) {
      // Nearer places are narrower, so everything stays in view of someone standing on the dam.
      const z = lerp(NEAR, FAR, Math.pow(R(), 1.25)), wide = (Math.abs(z) - 38) * 0.72 + 14, x = (R() * 2 - 1) * wide, gap = Math.min(...taken.map((t) => Math.hypot(t.at[0] - x, t.at[2] - z)), 999);
      if (gap > room) { room = gap; best = [x, DAM.lake, z]; }
      if (gap > APART) break;
    }
    return best;
  }

  function set(next: IsleCard[]): void {
    const want = new Map(next.slice(0, MOST).map((c) => [c.id, c]));
    for (const l of lights.values()) l.leaving = !want.has(l.card.id);
    for (const c of [...want.values()].sort((a, b) => (a.id < b.id ? -1 : 1))) {
      const old = lights.get(c.id);
      if (old && old.card.seed === c.seed && old.card.hue === c.hue) { old.card = c; continue; }
      const at = old?.at ?? berth(c);
      if (old) drop(old);
      const g = new Group(), body = new Mesh(silhouette(c), misty()), glow = new Mesh(glowShape, lamp(c.seed, false)), streak = new Mesh(glowShape, lamp(c.seed, true));
      g.position.set(at[0], at[1] - 9, at[2]); glow.position.set(0, 1.5, 2.6); streak.position.set(0, 0, 3); streak.visible = !quality.mirror;
      glow.renderOrder = streak.renderOrder = 8; body.name = c.name;
      g.add(body, glow, streak); group.add(g);
      lights.set(c.id, { card: c, at, group: g, glow, streak, rise: 0, leaving: false });
    }
  }
  function drop(l: Light): void { l.group.removeFromParent(); for (const o of l.group.children) if (o instanceof Mesh) { if (o.geometry !== glowShape) o.geometry.dispose(); } lights.delete(l.card.id); }

  set(cards);
  // Those here from the start are simply there. Later ones come up out of the water.
  for (const l of lights.values()) l.rise = 1;
  return {
    group, set, at: (id) => lights.get(id)?.at ?? null,
    tick(dt, time) {
      for (const l of [...lights.values()]) {
        l.rise = Math.min(1, Math.max(0, l.rise + (l.leaving ? -dt / 2 : dt / 4)));
        if (l.leaving && l.rise <= 0) { drop(l); continue; }
        l.group.position.y = l.at[1] - 9 * (1 - ease(0, 0.8, l.rise)) + Math.sin(time * 0.3 + l.at[0]) * 0.05;
        for (const m of [l.glow, l.streak]) (m.material as ShaderMaterial).uniforms.uOn!.value = ease(0.6, 1, l.rise);
      }
    },
  };
}

let mist: ShaderMaterial | null = null;
const misty = () => (mist ??= new ShaderMaterial({
  side: 2, vertexColors: true, uniforms: { ...U }, defines: { LAMPS: quality.lamps },
  vertexShader: 'varying vec3 vW, vN, vC; void main() { vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; vN = normalize(mat3(modelMatrix) * normal); vC = color; gl_Position = projectionMatrix * viewMatrix * w; }',
  fragmentShader: `${GLSL_WORLD} varying vec3 vW, vN, vC; void main() { vec3 n = normalize(vN), v = normalize(cameraPosition - vW); vec3 c = vC * (uSunCol * 0.24 * paintRamp(dot(n, uSunDir)) + uSkyMid * 0.30 + uSkyTop * 0.20 * n.y); c += uRimCol * pow(1.0 - abs(dot(n, v)), 3.0) * 0.05;
    c = air(c, vW, cameraPosition); float low = exp(-max(0.0, vW.y - ${DAM.lake.toFixed(1)}) * 0.9); vec3 veil = mix(uFogCol, skyColor(normalize(vec3(-v.x, 0.05, -v.z))), 0.45); gl_FragColor = vec4(mix(c, veil, 0.30 + low * 0.45), 1.0); }`,
}));

/** One window left lit, and on phones its long reflection. */
function lamp(seed: number, streak: boolean): ShaderMaterial {
  return new ShaderMaterial({
    transparent: true, depthWrite: false, blending: AdditiveBlending, uniforms: { ...U, uOn: { value: 0 }, uSeed: { value: (seed % 97) * 0.7 } }, defines: { LAMPS: quality.lamps, ...(streak ? { STREAK: '' } : {}) },
    vertexShader: `uniform float uSeed, uTime; varying vec2 vQ; void main() { vQ = position.xy; vec4 e = modelViewMatrix * vec4(0.0, 0.0, 0.0, 1.0); float far = -e.z;
      #ifdef STREAK
        e.xy += vec2(position.x * max(0.5, far * 0.006), (position.y - 1.0) * (2.0 + far * 0.012));
      #else
        e.xy += position.xy * max(2.2, far * 0.034); e.z += 4.0;
      #endif
      gl_Position = projectionMatrix * e; }`,
    fragmentShader: `${GLSL_WORLD} varying vec2 vQ; uniform float uOn, uSeed; void main() { float beat = 0.88 + 0.12 * sin(uTime * 1.7 + uSeed) * sin(uTime * 2.9 + uSeed * 2.0);
      #ifdef STREAK
        float broken = 0.5 + 0.5 * sin(vQ.y * 26.0 + uTime * 1.6 + uSeed); float a = exp(-vQ.x * vQ.x * 4.0) * smoothstep(-1.0, 1.0, vQ.y) * (0.35 + 0.65 * broken) * 0.55;
      #else
        float l = dot(vQ, vQ); if (l > 1.0) discard; float a = exp(-l * 210.0) * 6.0 + exp(-l * 26.0) * 0.75 + exp(-l * 4.5) * 0.20 * (1.0 - l);
      #endif
      gl_FragColor = vec4(vec3(1.0, 0.60, 0.24) * a * beat * uOn * (0.45 + 0.75 * uNight), 1.0); }`,
  });
}

/** The same land its owner walks on would be too much to send, so its seed picks a likely one. */
function silhouette(card: IsleCard): BufferGeometry {
  const seed = Math.abs(Math.floor(card.seed)), R = rng(seed + 3), isle = plainIsle(seed);
  isle.land.shape = LANDS[seed % LANDS.length]!; isle.land.size = 24; isle.land.height = 5 + R() * 9; isle.trees.count = low ? 5 : 8;
  const shape = makeShape(isle), scale = 0.15 + R() * 0.06, P: number[] = [], C: number[] = [], I: number[] = [];
  const hue = ((card.hue > 1 ? card.hue / 360 : card.hue) % 1 + 1) % 1, land = new Color('#3f6152').lerp(new Color().setHSL(hue, 0.35, 0.38), 0.4), leaf = new Color('#2f5244').lerp(new Color().setHSL(hue, 0.45, 0.32), 0.5);
  const put = (x: number, y: number, z: number, c: Color) => { P.push(x * scale, y * scale, z * scale); C.push(c.r, c.g, c.b); return P.length / 3 - 1; };
  if (shape.chunks.length) for (const c of shape.chunks) {
    const n = low ? 8 : 12, y = c.y - 3, top = put(c.x, y + 0.6, c.z, land), rim = Array.from({ length: n }, (_, j) => { const a = (j / n) * 6.283, r = c.rim(a); return put(c.x + Math.cos(a) * r, y, c.z + Math.sin(a) * r, land); }), mid = rim.map((_, j) => { const a = (j / n) * 6.283, r = c.rim(a) * 0.55; return put(c.x + Math.cos(a) * r, y - c.deep * 0.55, c.z + Math.sin(a) * r, land); }), foot = put(c.x, y - c.deep, c.z, land);
    rim.forEach((a, j) => { const b = rim[(j + 1) % n]!, d = mid[j]!, e = mid[(j + 1) % n]!; I.push(top, b, a, a, b, d, b, e, d, d, e, foot); });
  } else {
    const n = low ? 18 : 30, step = (shape.half * 2) / n, seat = new Map<number, number>(), y = (i: number, j: number) => shape.height(-shape.half + i * step, -shape.half + j * step);
    const use = (i: number, j: number) => { const k = j * (n + 1) + i; if (!seat.has(k)) seat.set(k, put(-shape.half + i * step, Math.max(-1.5, y(i, j)), -shape.half + j * step, land)); return seat.get(k)!; };
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) if (Math.max(y(i, j), y(i + 1, j), y(i, j + 1), y(i + 1, j + 1)) > 0) { const a = use(i, j), b = use(i + 1, j), c = use(i, j + 1), d = use(i + 1, j + 1); I.push(a, c, b, b, c, d); }
  }
  const kind = Math.floor(R() * 3), floats = shape.chunks.length ? 3 : 0;
  for (const t of plant(isle, shape).slice(0, isle.trees.count)) {
    const y = shape.height(t.x, t.z) - floats, s = t.size * 1.25, n = low ? 6 : 9;
    const lathe = (rows: [number, number][]) => { let last: number[] = []; for (const [r, h] of rows) { const row = Array.from({ length: n }, (_, j) => { const a = (j / n) * 6.283 + h, q = r * s * (h > 1.8 ? 0.72 + 0.56 * R() : 1); return put(t.x + Math.cos(a) * q, y + (h + (h > 3 ? (R() - 0.5) * 0.9 : 0)) * s, t.z + Math.sin(a) * q, leaf); }); if (last.length) for (let j = 0; j < n; j++) { const a = last[j]!, b = last[(j + 1) % n]!, c = row[j]!, d = row[(j + 1) % n]!; I.push(a, c, b, b, c, d); } last = row; } };
    if (kind === 0) lathe([[0.22, -0.4], [0.2, 1.6], [2.1, 1.9], [0.05, 8.6]]); else lathe([[0.3, -0.4], [0.22, 2.9], [2.0, 3.4], [3.0, 4.6], [2.9, 5.7], [1.9, 6.9], [0.05, 7.6]].map(([r, h]) => [r!, h!] as [number, number]));
  }
  const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(new Float32Array(P), 3)); g.setAttribute('color', new BufferAttribute(new Float32Array(C), 3)); g.setIndex(I); g.computeVertexNormals();
  return g;
}
