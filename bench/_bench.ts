import { Vector3 } from 'three';
import { Stage } from '../src/engine/stage.ts';

export interface View { from: [number, number, number]; to: [number, number, number]; hour?: number; fov?: number }

/** A small set for looking at one thing properly: same light, air and lens as the game. */
export function makeBench(views: Record<string, View>): Stage {
  const stage = new Stage(document.getElementById('c') as HTMLCanvasElement);
  const stats = () => ({ ms: +stage.frameMs.toFixed(1), calls: stage.gl.info.render.calls, tris: stage.gl.info.render.triangles, size: [innerWidth, innerHeight] });
  const go = (name: string, hour?: number) => {
    const v = views[name];
    if (!v) throw new Error(`No view called ${name}`);
    stage.camera.position.set(...v.from);
    stage.camera.lookAt(new Vector3(...v.to));
    if (v.fov) { stage.camera.fov = v.fov; stage.camera.updateProjectionMatrix(); }
    stage.focus.set(...v.to);
    stage.setHour(hour ?? v.hour ?? 0.3);
  };
  stage.gl.info.autoReset = false;
  stage.before.push(() => stage.gl.info.reset());
  Object.assign(window, { bench: { ready: false, views, go, stats, stage } });
  return stage;
}

export function ready(stage: Stage, first: string): void {
  (window as unknown as { bench: { go(n: string): void; ready: boolean } }).bench.go(first);
  stage.start();
  setTimeout(() => { (window as unknown as { bench: { ready: boolean } }).bench.ready = true; }, 300);
}
