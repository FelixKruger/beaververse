import { Box3, DirectionalLight, HemisphereLight, OrthographicCamera, Scene, Vector3, WebGLRenderer } from 'three';
import { buildThing } from '../make/build.ts';
import { U, makeDetailTextures } from '../engine/uniforms.ts';
import type { Thing } from '../../shared/thing.ts';

let renderer: WebGLRenderer | undefined;
export function picture(thing: Thing, label: string, night: boolean): HTMLCanvasElement {
  if (!renderer) {
    renderer = new WebGLRenderer({ alpha: true, antialias: true, powerPreference: 'low-power' });
    renderer.setSize(720, 380, false);
    makeDetailTextures(128);
  }
  U.uSunDir.value.set(-0.55, 0.8, 1).normalize();
  U.uSunCol.value.set(night ? '#dac5af' : '#fff1d1');
  U.uNight.value = night ? 0.52 : 0.04;
  U.uFog.value.set(0, 0, 0, 0);
  const stage = new Scene(), crafted = buildThing(thing), fit = new Box3().setFromObject(crafted.group);
  const sky = new HemisphereLight(night ? '#e4e3ff' : '#fff4de', '#ac8674', night ? 1.45 : 1.8);
  const key = new DirectionalLight('#ffdec0', night ? 1.65 : 2.2);
  key.position.set(-3, 5, 6);
  stage.add(sky, key);
  const centre = fit.getCenter(new Vector3()), size = fit.getSize(new Vector3());
  const scale = Math.max(.28, size.length() * .44), ratio = 720 / 380;
  const view = new OrthographicCamera(-scale * ratio, scale * ratio, scale, -scale, .01, 100);
  view.position.copy(centre).add(new Vector3(1.1, .85, 2.65).multiplyScalar(scale * 2.2));
  view.lookAt(centre);
  stage.add(crafted.group);
  stage.updateMatrixWorld(true);
  crafted.update(0, 0);
  for (const l of U.uLamp.value) l.set(0, -999, 0, 1);
  crafted.lamps.forEach((l, i) => {
    U.uLamp.value[i]?.set(l.x, l.y, l.z, l.radius);
    U.uLampCol.value[i]?.set(...l.color);
  });
  renderer.render(stage, view);
  const preview = document.createElement('canvas');
  preview.width = 720; preview.height = 380;
  preview.setAttribute('role', 'img'); preview.setAttribute('aria-label', label);
  preview.getContext('2d')?.drawImage(renderer.domElement, 0, 0);
  crafted.dispose();
  return preview;
}
