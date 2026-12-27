import { BackSide, BufferAttribute, BufferGeometry, Color, Group, Mesh, ShaderMaterial, SphereGeometry, Vector3 } from 'three';
import { GLSL_WORLD, U } from './uniforms.ts';
import { quality } from './quality.ts';
import { clamp, fbm, lerp } from './noise.ts';

/** One moment of the day. The town only ever lives between late gold and early morning. */
export interface Hour {
  at: number;
  sun: [elevation: number, azimuth: number];
  sunCol: string; sunPower: number;
  top: string; mid: string; low: string;
  fog: string; glow: string; density: number; mist: number;
  up: string; down: string; ambient: number;
  rim: string; exposure: number; night: number; lamps: number;
  shadowTint: string; lightTint: string;
}

export const HOURS: Hour[] = [
  { at: 0.0, sun: [30, 62], sunCol: '#ffdca6', sunPower: 4.6, top: '#3d86cf', mid: '#9fd2e6', low: '#ffe9c0', fog: '#a5cfd6', glow: '#ffd592', density: 0.0044, mist: 0.18, up: '#a8d2ee', down: '#8a7a4c', ambient: 1.55, rim: '#c9e6f5', exposure: 0.92, night: 0.0, lamps: 0.55, shadowTint: '#2a5573', lightTint: '#ffe9c4' },
  { at: 0.3, sun: [17, 66], sunCol: '#ffbd6c', sunPower: 5.2, top: '#3f7fc4', mid: '#a8c6d0', low: '#ffcf8a', fog: '#b3bfb4', glow: '#ffac55', density: 0.0050, mist: 0.28, up: '#9cc0e4', down: '#8d6a44', ambient: 1.5, rim: '#ffd9ac', exposure: 1.06, night: 0.12, lamps: 0.95, shadowTint: '#31466f', lightTint: '#ffdba6' },
  { at: 0.5, sun: [16, 70], sunCol: '#a49ad6', sunPower: 1.5, top: '#17356f', mid: '#4a72ab', low: '#dba08a', fog: '#3f6590', glow: '#d0907c', density: 0.0066, mist: 0.40, up: '#6d97d6', down: '#4a4a5e', ambient: 1.3, rim: '#9db4f0', exposure: 1.12, night: 0.55, lamps: 1.35, shadowTint: '#1f2f62', lightTint: '#ffd3a8' },
  { at: 0.72, sun: [44, 40], sunCol: '#8fb2f2', sunPower: 1.15, top: '#0e1d47', mid: '#24427c', low: '#4a6ea6', fog: '#2b4a7d', glow: '#6d93c8', density: 0.0074, mist: 0.5, up: '#5a80c6', down: '#2b3450', ambient: 1.12, rim: '#8fb4f4', exposure: 1.2, night: 1.0, lamps: 1.5, shadowTint: '#16254f', lightTint: '#ffd9ac' },
  { at: 0.92, sun: [12, 20], sunCol: '#ffc4a2', sunPower: 2.6, top: '#4d7ec0', mid: '#c6c4da', low: '#ffd3bd', fog: '#aebdd2', glow: '#ffb796', density: 0.0072, mist: 0.6, up: '#9fbce6', down: '#776a66', ambient: 1.4, rim: '#ffe0cf', exposure: 1.0, night: 0.2, lamps: 0.8, shadowTint: '#3a4f7e', lightTint: '#ffe6d2' },
];

export interface Light { sunDir: Vector3; sunCol: Color; up: Color; down: Color; ambient: number; exposure: number; shadowTint: Color; lightTint: Color; night: number }

const col = (a: string, b: string, t: number) => new Color(a).lerp(new Color(b), t);

/** Set the whole world's light for a time of day in [0, 1). */
export function setHour(time: number): Light {
  const t = ((time % 1) + 1) % 1;
  let i = HOURS.length - 1;
  for (let k = 0; k < HOURS.length; k++) if (HOURS[k]!.at <= t) i = k;
  const a = HOURS[i]!, b = HOURS[(i + 1) % HOURS.length]!;
  const span = (b.at <= a.at ? b.at + 1 : b.at) - a.at;
  const raw = clamp((t - a.at) / span);
  const k = raw * raw * (3 - 2 * raw);
  const n = (key: 'density' | 'mist' | 'ambient' | 'exposure' | 'night' | 'lamps' | 'sunPower') => lerp(a[key], b[key], k);
  const el = (lerp(a.sun[0], b.sun[0], k) * Math.PI) / 180, az = (lerp(a.sun[1], b.sun[1], k) * Math.PI) / 180;
  const sunDir = new Vector3(Math.cos(el) * Math.cos(az), Math.sin(el), Math.cos(el) * Math.sin(az)).normalize();
  const sunCol = col(a.sunCol, b.sunCol, k).multiplyScalar(n('sunPower'));
  U.uSunDir.value.copy(sunDir);
  U.uSunCol.value.copy(sunCol);
  U.uSkyTop.value.copy(col(a.top, b.top, k));
  U.uSkyMid.value.copy(col(a.mid, b.mid, k));
  U.uSkyLow.value.copy(col(a.low, b.low, k));
  U.uFogCol.value.copy(col(a.fog, b.fog, k));
  U.uGlowCol.value.copy(col(a.glow, b.glow, k));
  U.uRimCol.value.copy(col(a.rim, b.rim, k));
  U.uFog.value.x = n('density');
  U.uFog.value.w = n('mist');
  U.uNight.value = n('night');
  U.uLampPower.value = n('lamps');
  return { sunDir, sunCol, up: col(a.up, b.up, k), down: col(a.down, b.down, k), ambient: n('ambient'), exposure: n('exposure'), shadowTint: col(a.shadowTint, b.shadowTint, k), lightTint: col(a.lightTint, b.lightTint, k), night: n('night') };
}

export function makeSky(): Mesh {
  const mat = new ShaderMaterial({
    side: BackSide, depthWrite: false, depthTest: false, uniforms: { ...U }, defines: { LAMPS: quality.lamps },
    vertexShader: /* glsl */ `varying vec3 vDir; void main() { vDir = position; vec4 p = projectionMatrix * mat4(mat3(viewMatrix)) * vec4(position, 1.0); gl_Position = p.xyww; }`,
    fragmentShader: /* glsl */ `
      varying vec3 vDir;
      ${GLSL_WORLD}
      uniform float uAurora;
      float cloud(vec2 p, vec2 drift) {
        vec2 q = p * 0.060 + drift;
        vec2 w = texture2D(uDetail, q * 0.6 + 0.2).ra - 0.5;
        q += w * 0.055;
        float big = texture2D(uDetail, q).r, mid = texture2D(uDetail, q * 2.7 + 0.31).r, fine = texture2D(uDetail, q * 8.0 + 0.13 + drift * 2.0).r;
        float puff = 1.0 - abs(mid * 2.0 - 1.0);
        float billow = 1.0 - abs(texture2D(uDetail, q * 6.1 + 0.57).r * 2.0 - 1.0);
        return big * 0.60 + puff * 0.15 + mid * 0.09 + billow * 0.075 + fine * 0.10;
      }
      float h21(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
      void main() {
        vec3 d = normalize(vDir);
        vec3 c = skyColor(d);
        // Banks of painted cloud: big soft masses, billowed edges, lit on the side that faces the sun.
        if (d.y > 0.0) {
          vec2 p = d.xz / (d.y + 0.34);
          vec2 drift = uTime * vec2(0.0010, 0.0004);
          float n = cloud(p, drift), toward = cloud(p + uSunDir.xz * 0.16, drift);
          float bank = smoothstep(0.03, 0.16, d.y) * (1.0 - 0.45 * smoothstep(0.45, 0.95, d.y));
          float cover = smoothstep(0.515, 0.555, n) * bank;
          float body = smoothstep(0.515, 0.74, n);
          float lit = clamp(0.5 + (n - toward) * 5.5, 0.0, 1.0);
          vec3 shade = mix(uSkyMid * 0.74 + uSkyTop * 0.10, uFogCol * 0.9, 0.35);
          vec3 bright = mix(uSkyLow, uGlowCol, 0.40) * mix(1.22, 0.42, uNight);
          vec3 cl = mix(shade, bright, lit * (1.0 - 0.45 * body));
          // Thin edges against the sun burn.
          cl += uGlowCol * pow(max(dot(d, uSunDir), 0.0), 9.0) * (1.0 - body) * 0.75 * (1.0 - 0.7 * uNight);
          c = mix(c, cl, cover * mix(0.92, 0.55, uNight));
        }
        if (uNight > 0.05) {
          vec3 a = d * 74.0; vec2 g = vec2(atan(d.z, d.x) * 62.0, d.y * 88.0);
          vec2 id = floor(g); float r = h21(id);
          vec2 f = fract(g) - 0.5 - (vec2(h21(id + 3.1), h21(id + 7.7)) - 0.5) * 0.7;
          float star = smoothstep(0.10, 0.0, length(f)) * step(0.90, r) * (0.55 + 0.45 * sin(uTime * (1.0 + r * 3.0) + r * 40.0));
          c += vec3(0.85, 0.92, 1.0) * star * uNight * smoothstep(0.05, 0.4, d.y) * 1.3;
          // The river of stars runs the same way as the river below.
          vec2 sk = vec2(atan(d.z, d.x) * 0.30, d.y * 0.62);
          float band = exp(-pow(abs(d.x * 0.62 - d.z * 0.35 + (texture2D(uDetail, sk).r - 0.5) * 0.4) * 3.4, 2.0));
          c += vec3(0.30, 0.38, 0.62) * band * uNight * 0.32 * smoothstep(0.08, 0.5, d.y) * (0.35 + 1.1 * texture2D(uDetail, sk * 2.3 + 0.4).r);
        }
        if(uAurora>.001 && d.y>.02){
          float x=atan(d.x,-d.z);
          float edge=.28+.09*sin(x*4.+uTime*.12)+.06*sin(x*9.+sin(x*3.)*4.);
          float t=d.y-edge;
          float fold=texture2D(uDetail,vec2(x*.16+uTime*.006,.18)).r;
          float silk=texture2D(uDetail,vec2(.2+t*.048,x*.85+uTime*.013)).g;
          c+=mix(vec3(.035,.52,.34),vec3(.32,.09,.51),smoothstep(.0,.24,t))
             *smoothstep(-.045,.015,t)*(1.-smoothstep(0.,.43,t))*fold*(.5+silk)*uAurora*uNight;
        }
        float sun = dot(d, uSunDir);
        vec3 disc = mix(uSunCol * 1.5, vec3(1.5, 1.6, 1.75), smoothstep(0.35, 0.8, uNight));
        c += disc * smoothstep(0.99935, 0.9996, sun) * smoothstep(-0.01, 0.02, d.y);
        gl_FragColor = vec4(c, 1.0);
      }`,
  });
  const mesh = new Mesh(new SphereGeometry(10, 48, 32), mat);
  mesh.frustumCulled = false;
  mesh.renderOrder = -1000;
  mesh.name = 'sky';
  return mesh;
}

/** Far ridges with trees along them. Cheap depth: each ring sits further into the air. */
export function makeRidges(rings: { radius: number; height: number; seed: number; color: string; base?: number }[]): Group {
  const group = new Group();
  for (const ring of rings) {
    const steps = 520, pos: number[] = [], idx: number[] = [], hgt: number[] = [];
    for (let i = 0; i <= steps; i++) {
      const a = (i / steps) * Math.PI * 2, x = Math.cos(a), z = Math.sin(a);
      const hill = fbm(x * 2.1 + ring.seed, z * 2.1, ring.seed, 4);
      const spikes = Math.pow(fbm(x * 58 + ring.seed, z * 58, 4, 2), 2) * 0.16;
      const h = ring.height * (Math.pow(hill, 1.7) * 1.75 + spikes);
      pos.push(x * ring.radius, (ring.base ?? 0) - 60, z * ring.radius, x * ring.radius, (ring.base ?? 0) + h, z * ring.radius);
      hgt.push(0, 1);
      if (i < steps) { const o = i * 2; idx.push(o, o + 1, o + 2, o + 1, o + 3, o + 2); }
    }
    const geo = new BufferGeometry();
    geo.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
    geo.setAttribute('aTop', new BufferAttribute(new Float32Array(hgt), 1));
    geo.setIndex(idx);
    const mat = new ShaderMaterial({
      side: 2, uniforms: { ...U, uBase: { value: new Color(ring.color) } }, defines: { LAMPS: quality.lamps },
      vertexShader: `varying vec3 vW; void main() { vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`,
      fragmentShader: `varying vec3 vW; uniform vec3 uBase; ${GLSL_WORLD}
        void main() { vec3 light = uSunCol * 0.16 + uSkyMid * 0.34; gl_FragColor = vec4(air(uBase * light, vW, cameraPosition), 1.0); }`,
    });
    const mesh = new Mesh(geo, mat);
    mesh.frustumCulled = false;
    group.add(mesh);
  }
  group.name = 'ridges';
  return group;
}
