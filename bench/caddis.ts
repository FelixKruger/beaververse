// The light at your shoulder, seen the way you will see it: from behind a beaver, at dusk, about 35 pixels tall.
import { Matrix4, Mesh, Quaternion, Vector3 } from 'three';
import { makeBench, ready } from './_bench.ts';
import { Kit, WOOD, curve } from '../src/engine/kit.ts';
import { canopy, canopyGeometry } from '../src/engine/foliage.ts';
import { makeGrass, makeLand } from '../src/engine/land.ts';
import { fbm, rng, smoothstep } from '../src/engine/noise.ts';
import { paint } from '../src/engine/paint.ts';
import { ball, blend, egg, limb, meshSdf, slab } from '../src/engine/sdf.ts';
import { makeRidges } from '../src/engine/sky.ts';
import { U } from '../src/engine/uniforms.ts';
import { Kind } from '../src/engine/paint.ts';
import { hex } from '../src/engine/kit.ts';
import { Caddis } from '../src/play/caddis.ts';
import type { CaddisMood } from '../src/play/caddis.ts';
import { LEANINGS } from '../src/play/taste.ts';

const MOODS: CaddisMood[] = ['rest', 'curious', 'lead', 'think', 'talk', 'glad', 'sleep'];
const HOME = new Vector3(0.62, 1.5, 0);
const stage = makeBench({
  shoulder: { from: [0, 2.1, 4.6], to: [0, 1.17, 0], hour: 0.5 },
  night: { from: [0, 2.1, 4.6], to: [0, 1.17, 0], hour: 0.72 },
  day: { from: [0, 2.1, 4.6], to: [0, 1.17, 0], hour: 0.3 },
  near: { from: [0.75, 1.72, 1.25], to: [0.6, 1.46, 0], hour: 0.5, fov: 34 },
  back: { from: [0.75, 1.95, 1.3], to: [0.62, 1.5, 0], hour: 0.5, fov: 30 },
  live: { from: [12, 1.95, 1.9], to: [12, 1.5, 0], hour: 0.5, fov: 40 },
  livenight: { from: [12, 1.95, 1.9], to: [12, 1.5, 0], hour: 0.72, fov: 40 },
  moods: { from: [24, 2.0, 2.9], to: [24, 1.43, 0], hour: 0.5, fov: 40 },
  moodsfront: { from: [24, 1.7, -2.9], to: [24, 1.45, 0], hour: 0.5, fov: 40 },
  house: { from: [36.12, 1.66, 0.75], to: [36, 1.46, 0.0], hour: 0.5, fov: 30 },
  housefront: { from: [35.70, 1.62, -0.58], to: [36, 1.47, 0.0], hour: 0.5, fov: 30 },
  meet: { from: [48, 2.1, 3.4], to: [48, 1.5, 0], hour: 0.5, fov: 40 },
  crowd: { from: [60, 2.6, 5.5], to: [60, 1.5, 0], hour: 0.5 },
});

const height = (x: number, z: number) => fbm(x * 0.03 + 9, z * 0.03, 2, 4) * 7 * smoothstep(12, 60, Math.abs(z + 1)) + fbm(x * 0.2, z * 0.2, 7, 3) * 0.12;
const land = makeLand({ half: 90, height, cover: (x, z) => { const path = 1 - smoothstep(0.7, 2.2, Math.abs(z + Math.sin(x * 0.2) * 0.6)); return [Math.max(0, 1 - path * 1.3), path, 0, 0]; } });
stage.scene.add(land.mesh, makeGrass(), makeRidges([{ radius: 210, height: 46, seed: 3, color: '#4f7a4c' }, { radius: 330, height: 92, seed: 8, color: '#5a7f7a' }]));

const kit = new Kit(4), rand = rng(9), at: Matrix4[] = [];
for (const x of [-3.4, 9.4, 21.4, 33.6, 45, 57]) {
  kit.log([x, -0.4, -2.2], [x, 2.6, -2.2], 0.11, 0.09, { color: WOOD.dark, kind: 'bark', moss: 0.3 });
  kit.beam([x - 0.1, 2.45, -2.2], [x + 0.75, 2.45, -2.2], 0.1, 0.1, { color: WOOD.oak, kind: 'wood' });
  kit.lantern(x + 0.6, 2.3, -2.2, 0.9, 0);
  stage.lamps.push({ x: x + 0.6, y: 2.1, z: -2.2, radius: 8, color: [1.5, 0.78, 0.28], phase: 0 });
}
for (let i = 0; i < 46; i++) {
  const x = -30 + rand() * 110, z = (rand() < 0.75 ? -1 : 1) * (12 + rand() * 34), y = height(x, z), s = 0.9 + rand() * 0.8;
  at.push(new Matrix4().compose(new Vector3(x, y, z), new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), rand() * 6.28), new Vector3(s, s, s)));
  kit.tube(curve([[x, y - 0.5, z], [x + 0.1, y + 1.5 * s, z], [x, y + 7 * s, z]], 4), (t) => s * (0.42 - 0.26 * t), { color: '#7a5a43', kind: 'bark', moss: 0.35 }, 9, false);
}
// The thing the curious one is asked about.
kit.log([24.2 - 0.95 + 0.33, 0, 0.1], [24.2 - 0.95 + 0.33, 1.2, 0.1], 0.13, 0.12, { color: WOOD.honey, kind: 'bark' });
const props = new Mesh(kit.build(), paint());
props.castShadow = props.receiveShadow = true;
const puffs = [{ c: [0, 7.6, 0] as [number, number, number], r: 2.6 }, ...Array.from({ length: 7 }, (_, i) => ({ c: [Math.cos(i * 0.9) * 2.2, 6.2 + (i % 3), Math.sin(i * 0.9) * 2.2] as [number, number, number], r: 1.6 }))];
stage.scene.add(props, canopy(canopyGeometry(puffs, { leaf: 'broad', dark: '#234a2a', mid: '#4f8a34', light: '#b7c94a', size: 1.15, density: 1.5, seed: 2 }), 'broad', at));

const fur = hex('#7a4c2c'), pale = hex('#b98a5a'), blue = hex('#2f4a78');
const beaver = new Mesh(meshSdf(blend(0.09, egg(0, 0.5, 0, 0.32, 0.42, 0.29), ball(0, 0.98, 0.04, 0.235), egg(0, 0.93, 0.23, 0.13, 0.1, 0.12), ball(-0.16, 1.17, 0, 0.065), ball(0.16, 1.17, 0, 0.065), limb([-0.28, 0.72, 0.05], [-0.38, 0.42, 0.2], 0.08, 0.06), limb([0.28, 0.72, 0.05], [0.38, 0.42, 0.2], 0.08, 0.06), slab(0, 0.1, -0.52, 0.16, 0.04, 0.3, 0.04)), {
  min: [-0.6, -0.05, -0.95], max: [0.6, 1.35, 0.5], cell: 0.028,
  color: (_x, y, z) => (y > 0.38 && y < 0.8 && z > -0.4 ? blue : z > 0.27 ? pale : fur), surf: (_x, y, z) => [y > 0.38 && y < 0.8 && z > -0.4 ? Kind.cloth : Kind.fur, 0, 0, 0],
}), paint({ local: true }));
beaver.rotation.y = Math.PI;
beaver.castShadow = true;
stage.scene.add(beaver);

interface Actor { c: Caddis; home: Vector3; look: Vector3 | null; mood: CaddisMood }
const actors: Actor[] = [];
/** Facing away from the camera, as at the shoulder. */
const add = (look: ConstructorParameters<typeof Caddis>[0], home: Vector3, mood: CaddisMood = 'rest', target: Vector3 | null = null, charms = 6): Caddis => {
  const c = new Caddis(look);
  stage.scene.add(c.group);
  // As if the beaver had just walked away from us.
  Object.assign(c, { ahead: Math.PI, yaw: Math.PI });
  if (charms) c.beads(LEANINGS.slice(0, charms).map((l) => l.color), LEANINGS.slice(0, charms).map((l) => l.id));
  actors.push({ c, home, look: target, mood });
  return c;
};
const plain = { wings: 2, hue: 40, beat: 4, live: false };
const LIVE = [{ wings: 2, hue: 190, beat: 3, live: true }, { wings: 4, hue: 285, beat: 5, live: true }, { wings: 5, hue: 105, beat: 7, live: true }, { wings: 6, hue: 340, beat: 9, live: true }];
stage.lamps.push(add(plain, HOME.clone(), 'rest', null, 3).lamp);
LIVE.forEach((l, i) => add(l, new Vector3(11.1 + i * 0.6, 1.5, 0), 'rest'));
MOODS.forEach((m, i) => add(i % 2 ? LIVE[(i - 1) / 2]! : plain, new Vector3(24 - 1.35 + i * 0.45, 1.42, 0), m, m === 'curious' ? new Vector3(23.58, 1.21, 0.1) : null, 2));
stage.lamps.push(add(plain, new Vector3(36, 1.5, 0), 'rest').lamp);
add(plain, new Vector3(47.4, 1.4, 0)); add(LIVE[1]!, new Vector3(48.6, 1.4, 0));
for (let i = 0; i < 10; i++) add(i % 2 ? plain : LIVE[(i / 2) % 4]!, new Vector3(56.4 + i * 0.8, 1.4, -1 + (i % 3)));
for (const a of actors) a.home.y += height(a.home.x, 0) * 0;

const query = new URLSearchParams(location.search);
let clock = 0;
stage.onTick((dt) => {
  clock += dt;
  for (const a of actors) {
    // `?walk=1` takes the first one for a walk, to see the lag, the lean and the trail.
    if (query.get('walk') && a === actors[0]) a.home.set(0.62 + Math.sin(clock * 1.6) * 1.6, 1.5, Math.cos(clock * 1.6) * 0.9);
    if (a.home.x > 11 && a.home.x < 14) Object.assign(a.c, { dance: null, whim: 'drift' });
    const shown = query.get('mood') && a === actors[0] ? (query.get('mood') as CaddisMood) : a.mood;
    a.c.update(dt, { home: a.home, look: a.look, mood: shown });
  }
});
U.uPlayer.value.set(0, 0, 0);
Object.assign(window, { actors });
ready(stage, 'shoulder');
