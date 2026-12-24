// Souvenirs. Each one comes from one story, is drawn from the same shapes as everything else people make, and can be worn on the head or kept in a pocket.
import { AmbientLight, DirectionalLight, PerspectiveCamera, Scene, SRGBColorSpace, WebGLRenderTarget } from 'three';
import type { Game } from '../game/game.ts';
import { buildThing } from '../make/build.ts';
import type { ThingView } from '../make/build.ts';
import { BOOK } from '../../shared/quest-room.ts';

export class Trinkets {
  private readonly g: Game;
  private worn: { id: string; view: ThingView } | null = null;
  private readonly pictures = new Map<string, string>();
  constructor(g: Game) { this.g = g; }
  wear(id: string | null): void {
    if (this.worn?.id === id) return;
    if (this.worn) { this.worn.view.group.removeFromParent(); this.worn.view.dispose(); this.worn = null; }
    const look = id ? BOOK.get(id)?.gives.souvenir.look : null;
    if (!id || !look) return;
    const view = buildThing(look); view.group.scale.setScalar(0.62); this.g.beaver.crown.add(view.group); this.worn = { id, view };
  }
  tick(dt: number, time: number): void { this.worn?.view.update(dt, time / 0.6); }
  /** A small portrait, painted once by the same brush as the world. */
  picture(id: string): string | null {
    const had = this.pictures.get(id), look = BOOK.get(id)?.gives.souvenir.look;
    if (had || !look) return had ?? null;
    const { gl } = this.g.stage, n = 144, target = new WebGLRenderTarget(n, n, { colorSpace: SRGBColorSpace }), scene = new Scene(), camera = new PerspectiveCamera(30, 1, 0.05, 20), view = buildThing(look);
    scene.add(view.group, new AmbientLight('#fff2dc', 2.4)); const sun = new DirectionalLight('#ffe6b0', 3); sun.position.set(2, 3, 3); scene.add(sun);
    const r = Math.max(view.radius, view.height * 0.6, 0.16), y = view.height * 0.5; camera.position.set(r * 1.5, y + r * 1.3, r * 4.2); camera.lookAt(0, y, 0);
    const was = gl.getRenderTarget(), alpha = gl.getClearAlpha(); gl.setClearAlpha(0); gl.setRenderTarget(target); gl.clear(); gl.render(scene, camera);
    const px = new Uint8Array(n * n * 4); gl.readRenderTargetPixels(target, 0, 0, n, n, px); gl.setRenderTarget(was); gl.setClearAlpha(alpha);
    const c = document.createElement('canvas'); c.width = c.height = n; const g = c.getContext('2d')!, img = g.createImageData(n, n);
    for (let j = 0; j < n; j++) for (let i = 0; i < n * 4; i++) { const v = px[(n - 1 - j) * n * 4 + i]!; img.data[j * n * 4 + i] = i % 4 === 3 ? v : Math.min(255, Math.round(255 * Math.pow(v / 255, 1 / 1.9))); }
    g.putImageData(img, 0, 0); view.dispose(); target.dispose();
    const url = c.toDataURL('image/png'); this.pictures.set(id, url); return url;
  }
}
