// The far valley, seen and stood on. It is fetched after the town is up, so nobody waits for it at the gate.
import { BufferAttribute, BufferGeometry, Color, Group, Mesh, MeshLambertMaterial, ShaderMaterial } from 'three';
import type { Part, Deck, Solid } from '../contract.ts';
import { quality } from '../engine/quality.ts';
import type { Stage, Lamp } from '../engine/stage.ts';
import { GLSL_WORLD, U } from '../engine/uniforms.ts';
import { groundHeight } from '../../shared/plan.ts';
import { RIVERS, WORLD, ZONES, wornAt, zonesAt, SOG, OLD_LAKE } from '../../shared/wilds.ts';
import type { ZoneId } from '../../shared/wilds.ts';

/** Town's own land reaches this far from the middle. The valley starts under its hem. */
const HEM = 94, TILE = 64;

/** One zone's landmarks, plants and lights. Zones are built one after another, and drawn only when near enough to matter. */
export type ZoneBuilder = () => Generator<void, Part>;

const EARTH: Record<ZoneId, Color> = {
  longgrass: new Color('#8f9a3e'), sogwood: new Color('#3f6a52'), redleaf: new Color('#b0592c'), olddam: new Color('#8a8064'),
  whitetooth: new Color('#d8e2ee'), windysteps: new Color('#a4a650'), drop: new Color('#6f8f86'),
};

/** Lit like everything else in the world, coloured per corner. A plain first version of the ground. */
function plainGround(): MeshLambertMaterial {
  const m = new MeshLambertMaterial({ vertexColors: true });
  m.defines = { LAMPS: quality.lamps };
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, U);
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vWPos;').replace('#include <project_vertex>', 'vWPos = (modelMatrix * vec4(transformed, 1.0)).xyz;\n#include <project_vertex>');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\n${GLSL_WORLD}\nvarying vec3 vWPos;`)
      .replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb *= 0.7 + 0.6 * texture2D(uDetail, vWPos.xz * 0.05).r;')
      .replace('#include <fog_fragment>', 'gl_FragColor.rgb = air(gl_FragColor.rgb, vWPos, cameraPosition);');
  };
  return m;
}

function tile(x0: number, z0: number, cells: number, mat: MeshLambertMaterial): Mesh {
  const n = cells + 1, step = TILE / cells, P = new Float32Array(n * n * 3), N = new Float32Array(n * n * 3), C = new Float32Array(n * n * 3), idx: number[] = [], c = new Color();
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const o = (j * n + i) * 3, x = x0 + i * step, z = z0 + j * step, y = groundHeight(x, z), nx = groundHeight(x - 1, z) - groundHeight(x + 1, z), nz = groundHeight(x, z - 1) - groundHeight(x, z + 1), l = Math.hypot(nx, 2, nz);
    P.set([x, y, z], o); N.set([nx / l, 2 / l, nz / l], o);
    const w = zonesAt(x, z), worn = wornAt(x, z), steep = Math.min(1, Math.max(0, (0.86 - 2 / l) * 5));
    c.setRGB(0, 0, 0); for (const q of ZONES) { const e = EARTH[q.id]; c.r += e.r * w[q.id]; c.g += e.g * w[q.id]; c.b += e.b * w[q.id]; }
    c.lerp(new Color('#7d7064'), steep).lerp(new Color('#b08a58'), worn * 0.8);
    C.set([c.r, c.g, c.b], o);
    if (i < cells && j < cells) {
      const hem = Math.max(Math.abs(x + step / 2), Math.abs(z + step / 2)) < HEM - step;
      if (!hem) { const a = j * n + i; idx.push(a, a + n, a + 1, a + 1, a + n, a + n + 1); }
    }
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(P, 3)); g.setAttribute('normal', new BufferAttribute(N, 3)); g.setAttribute('color', new BufferAttribute(C, 3));
  g.setIndex(idx);
  const m = new Mesh(g, mat); m.receiveShadow = true; m.name = 'wild-land'; m.matrixAutoUpdate = false;
  return m;
}

/** Flat water for now: a ribbon per river, a sheet for the bog and one for the old lake. */
function plainWater(): Mesh {
  const P: number[] = [], idx: number[] = [];
  for (const line of RIVERS) line.forEach(([x, z, y, w], i) => {
    const a = line[Math.max(0, i - 1)]!, b = line[Math.min(line.length - 1, i + 1)]!, dx = b[0] - a[0], dz = b[1] - a[1], l = Math.hypot(dx, dz), s = w + 3;
    P.push(x - (dz / l) * s, y, z + (dx / l) * s, x + (dz / l) * s, y, z - (dx / l) * s);
    if (i) { const o = P.length / 3 - 4; idx.push(o, o + 1, o + 2, o + 1, o + 3, o + 2); }
  });
  const sheet = (x: number, z: number, rx: number, rz: number, y: number) => { const o = P.length / 3; P.push(x - rx, y, z - rz, x + rx, y, z - rz, x - rx, y, z + rz, x + rx, y, z + rz); idx.push(o, o + 2, o + 1, o + 1, o + 2, o + 3); };
  sheet(-205, 232, 122, 122, SOG); sheet(OLD_LAKE.x, OLD_LAKE.z, 60, 50, OLD_LAKE.puddle);
  const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(new Float32Array(P), 3)); g.setIndex(idx);
  const mat = new ShaderMaterial({ uniforms: U, defines: { LAMPS: quality.lamps }, transparent: true, side: 2,
    vertexShader: 'varying vec3 w; void main() { w = position; gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0); }',
    fragmentShader: `${GLSL_WORLD} varying vec3 w; void main() { vec3 v = normalize(w - cameraPosition), n = normalize(vec3((texture2D(uDetailN, w.xz * 0.11 + uTime * 0.02).xy - 0.5) * 0.5, 1.0).xzy);
      vec3 r = reflect(v, n); r.y = abs(r.y); float f = 0.06 + 0.94 * pow(1.0 - max(dot(-v, n), 0.0), 5.0);
      gl_FragColor = vec4(air(mix(vec3(0.03, 0.10, 0.12), skyColor(r), f), w, cameraPosition), 0.9); }` });
  const m = new Mesh(g, mat); m.name = 'wild-water'; m.frustumCulled = false; return m;
}

export class Wilds {
  readonly group = new Group();
  readonly decks: Deck[] = [];
  readonly solids: Solid[] = [];
  readonly lamps: Lamp[] = [];
  private readonly parts: Part[] = [];
  built = false;

  /** Build in small bites between frames. */
  async build(stage: Stage, zones: ZoneBuilder[] = []): Promise<void> {
    const mat = plainGround(), breath = () => new Promise<void>((ok) => { requestAnimationFrame(() => setTimeout(ok, 0)); });
    for (let z = -64; z < WORLD.south; z += TILE) for (let x = -352; x < 352; x += TILE) {
      if (z < 0 && Math.abs(x + TILE / 2) < 64) continue;
      this.group.add(tile(x, z, quality.land > 200 ? 32 : 20, mat));
      await breath();
    }
    this.group.add(plainWater());
    for (const make of zones) {
      const it = make(); let r = it.next();
      while (!r.done) { await breath(); r = it.next(); }
      const part = r.value;
      await stage.prepare(part.group);
      this.parts.push(part); this.group.add(part.group);
      this.decks.push(...part.decks ?? []); this.solids.push(...part.solids ?? []); this.lamps.push(...part.lamps ?? []);
    }
    this.built = true;
  }
  tick(dt: number, time: number): void { for (const p of this.parts) p.tick?.(dt, time); }
}
