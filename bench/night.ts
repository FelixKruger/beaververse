// The real town, built just as the game builds it, with one new thing in one open spot. tools/night/look.ts drives this.
import { openSpot } from './_night.ts';
import { ready } from './_bench.ts';
import { Town } from '../src/game/town.ts';
import type { Stage } from '../src/engine/stage.ts';
import { U } from '../src/engine/uniforms.ts';
import { BPM } from '../shared/pond.ts';

let town: Town | null = null;
const { stage, spot }: { stage: Stage; spot: ReturnType<typeof openSpot>['spot'] } = openSpot((x, z, y) => (town ? town.walk.floor(x, z, y + 0.4).y : y));
town = new Town(stage);
stage.onTick((dt, time) => town!.tick(dt, time, (time * BPM) / 60));
stage.before.push(() => town!.mirror(stage.camera.position));
await town.build(() => {});
U.uPlayer.value.set(spot.at[0], -99, spot.at[2]);
ready(stage, 'here');
