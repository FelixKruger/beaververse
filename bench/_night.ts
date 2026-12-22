// One thing in one open spot, from about where you would first notice it. tools/night/look.ts drives this.
import { Box3, Mesh, Vector3 } from 'three';
import { makeBench } from './_bench.ts';
import type { View } from './_bench.ts';
import { SPOTS } from '../shared/plan.ts';
import type { Spot } from '../shared/plan.ts';
import { BPM } from '../shared/pond.ts';
import type { Thing } from '../shared/thing.ts';
import type { Stage } from '../src/engine/stage.ts';
import { Kit, WOOD } from '../src/engine/kit.ts';
import { paint } from '../src/engine/paint.ts';
import { U } from '../src/engine/uniforms.ts';
import { buildThing } from '../src/make/build.ts';

/** `floor` says how high the ground is under the spot. */
export function openSpot(floor: (x: number, z: number, y: number) => number): { stage: Stage; spot: Spot } {
  const spot = SPOTS.find((s) => s.id === new URLSearchParams(location.search).get('spot')) ?? SPOTS[0]!;
  const [x, y, z] = spot.at, turn = spot.yaw + 0.4;
  /** Frame something `big` metres across whose middle is `mid` metres up. Hanging things are seen from below, or the camera sits in the leaves. */
  const frame = (big: number, mid: number): View => { const back = innerWidth < innerHeight ? 1.2 + big * 1.7 : 1 + big * 1.05; return { from: [x + Math.sin(turn) * back, spot.hangs ? mid - 0.75 : mid + 0.3 + big * 0.3, z + Math.cos(turn) * back], to: [x, mid, z], hour: 0.5 }; };
  const views = { here: frame(spot.size, y + spot.size * (spot.hangs ? -0.45 : 0.4)) }, stage = makeBench(views);
  let view: ReturnType<typeof buildThing> | null = null;
  stage.onTick((dt) => view?.update(dt, (U.uTime.value * BPM) / 60));
  Object.assign(window, { stand: (packed: string) => {
    view?.dispose();
    const thing = JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(packed), (c) => c.charCodeAt(0)))) as Thing, foot = spot.hangs ? y : floor(x, z, y);
    view = buildThing(thing);
    view.group.position.set(x, foot, z);
    // Old Plonk is not in this room, so a hat gets a post to sit on.
    const box = new Box3().setFromObject(view.group), size = box.getSize(new Vector3());
    if (thing.kind === 'hat') { view.group.position.y += 0.8; const post = new Mesh(new Kit(2).log([x, foot - 0.2, z], [x, foot + 0.8, z], 0.26, 0.24, { color: WOOD.oak, kind: 'bark' }).build(), paint()); post.castShadow = true; stage.scene.add(post); }
    view.group.rotation.y = spot.yaw;
    stage.scene.add(view.group);
    views.here = frame(Math.max(size.x, size.y, size.z, spot.size * 0.5), box.min.y + size.y / 2 + (thing.kind === 'hat' ? 0.8 : 0));
    stage.lamps.push(...view.lamps);
    return [view.radius, view.height].map((v) => Math.round(v * 100) / 100);
  } });
  return { stage, spot };
}
