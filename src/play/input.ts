// Keys, mouse and thumbs, reduced to: a direction, a look, jump, tail, use, and pointing at things.
import type { Ui } from '../ui/contract.ts';

export interface InputEvents {
  jump(): void;
  jumpRelease(): void;
  light(): void;
  press(): void;
  release(): void;
  /** E, or a number for a later choice. */
  choose(n: number): void;
  /** Tab. True if something took it. */
  accept(): boolean;
  escape(): void;
  /** A tap or click on the world that was not a drag. */
  point(x: number, y: number): void;
  talk(): void;
}

export class Input {
  /** Drag since last read, in pixels. */
  lookX = 0;
  lookY = 0;
  zoom = 0;
  /** Seconds since the player last turned the camera by hand. */
  sinceLook = 99;
  private readonly keys = new Set<string>();
  private readonly ui: Ui;

  constructor(canvas: HTMLElement, ui: Ui, on: InputEvents) {
    this.ui = ui;
    addEventListener('keydown', (e) => {
      if (e.code === 'Escape') { on.escape(); return; }
      if (e.code === 'Tab' && !ui.busy && on.accept()) { e.preventDefault(); return; }
      if (ui.busy || e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.code === 'Space') { e.preventDefault(); if (!e.repeat) on.jump(); return; }
      if (e.repeat) return;
      this.keys.add(e.code);
      if (e.code === 'KeyF') { e.preventDefault(); on.press(); }
      if (e.code === 'KeyQ') { e.preventDefault(); on.light(); }
      if (e.code === 'KeyE') on.choose(1);
      if (e.code === 'Enter' || e.code === 'KeyT') { e.preventDefault(); on.talk(); }
      const n = /^Digit([1-4])$/.exec(e.code);
      if (n) on.choose(Number(n[1]));
    });
    addEventListener('keyup', (e) => {
      this.keys.delete(e.code);
      if (e.code === 'Space') on.jumpRelease();
      if (e.code === 'KeyF') on.release();
    });
    addEventListener('blur', () => { this.keys.clear(); on.release(); on.jumpRelease(); });

    const live = new Map<number, { x: number; y: number; moved: number }>();
    let pinch = 0;
    canvas.addEventListener('pointerdown', (e) => { live.set(e.pointerId, { x: e.clientX, y: e.clientY, moved: 0 }); canvas.setPointerCapture(e.pointerId); });
    canvas.addEventListener('pointermove', (e) => {
      const p = live.get(e.pointerId);
      if (!p) return;
      const dx = e.clientX - p.x, dy = e.clientY - p.y;
      p.x = e.clientX; p.y = e.clientY; p.moved += Math.abs(dx) + Math.abs(dy);
      if (live.size === 2) {
        const [a, b] = [...live.values()] as [typeof p, typeof p], d = Math.hypot(a.x - b.x, a.y - b.y);
        if (pinch) this.zoom += (pinch - d) * 0.01;
        pinch = d;
        return;
      }
      if (p.moved < 6) return;
      this.lookX += dx; this.lookY += dy; this.sinceLook = 0;
    });
    const up = (e: PointerEvent) => {
      const p = live.get(e.pointerId);
      live.delete(e.pointerId);
      pinch = 0;
      if (p && p.moved < 6 && e.type === 'pointerup') on.point(e.clientX, e.clientY);
    };
    canvas.addEventListener('pointerup', up);
    canvas.addEventListener('pointercancel', up);
    canvas.addEventListener('wheel', (e) => { e.preventDefault(); this.zoom += Math.sign(e.deltaY) * 0.45; }, { passive: false });
    canvas.addEventListener('contextmenu', (e) => e.preventDefault());
  }

  /** Right and forward, -1 to 1. */
  get axis(): { x: number; y: number } {
    if (this.ui.busy) return { x: 0, y: 0 };
    const k = (a: string, b: string) => (this.keys.has(a) || this.keys.has(b) ? 1 : 0);
    let x = k('KeyD', 'ArrowRight') - k('KeyA', 'ArrowLeft'), y = k('KeyW', 'ArrowUp') - k('KeyS', 'ArrowDown');
    const l = Math.hypot(x, y);
    if (l > 1) { x /= l; y /= l; }
    if (l && (this.keys.has('ShiftLeft') || this.keys.has('ShiftRight'))) { x *= 0.38; y *= 0.38; }
    return l ? { x, y } : { x: this.ui.stick.x, y: this.ui.stick.y };
  }

  tick(dt: number): void { this.sinceLook += dt; }
  /** Read and clear the drag. */
  drag(): [number, number, number] { const d: [number, number, number] = [this.lookX, this.lookY, this.zoom]; this.lookX = this.lookY = this.zoom = 0; return d; }
}
