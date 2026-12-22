// A thumb stick that grows wherever the left thumb lands, and is gone when it lifts.
import { h } from './dom.ts';
import { icon } from './icons.ts';

const REACH = 46;

export class Stick {
  x = 0;
  /** Forward is positive. */
  y = 0;
  readonly el = h('div', { class: 'thumb late', 'aria-hidden': 'true' });
  private readonly ring = h('div', { class: 'stick' });
  private readonly knob: HTMLElement;
  private id: number | null = null;
  private ox = 0;
  private oy = 0;

  constructor() {
    const { el, ring } = this;
    ring.innerHTML = '<svg viewBox="-58 -58 116 116"><path fill="none" stroke="#1a0f0a" stroke-opacity=".55" stroke-width="7" d="M0-50L26-43L43-25L50 1L42 27L25 43L-1 50L-27 42L-44 25L-50-2L-42-27L-24-44Z"/><path fill="none" stroke="#e6cf9f" stroke-width="2.6" stroke-dasharray="9 5" d="M0-50L26-43L43-25L50 1L42 27L25 43L-1 50L-27 42L-44 25L-50-2L-42-27L-24-44Z"/></svg><i><svg viewBox="-28 -28 56 56"><path fill="#1a0f0a" d="M0-27L14-23L24-13L27 1L23 14L13 24L-1 27L-14 23L-24 13L-27-1L-23-14L-13-24Z"/><path fill="#d8ab6d" d="M0-23L12-20L20-11L23 1L20 12L11 20L-1 23L-12 20L-20 11L-23-1L-20-12L-11-20Z"/></svg></i>';
    this.knob = ring.querySelector('i')!;
    this.knob.append(icon('paw', 28));
    el.append(ring);
    let far = 0, since = 0;
    el.addEventListener('pointerdown', (e) => {
      if (this.id !== null) return;
      this.id = e.pointerId;
      el.setPointerCapture(e.pointerId);
      far = 0; since = e.timeStamp;
      this.ox = e.clientX; this.oy = e.clientY;
      ring.style.transform = `translate(${e.clientX}px,${e.clientY}px)`;
      ring.classList.add('on');
      this.nudge(0, 0);
    });
    el.addEventListener('pointermove', (e) => {
      if (e.pointerId !== this.id) return;
      const dx = e.clientX - this.ox, dy = e.clientY - this.oy, l = Math.hypot(dx, dy);
      far = Math.max(far, l);
      // Past its reach the whole stick follows the thumb, so turning back answers at once.
      if (l > REACH * 1.5) { const k = (l - REACH * 1.5) / l; this.ox += dx * k; this.oy += dy * k; ring.style.transform = `translate(${this.ox}px,${this.oy}px)`; }
      this.nudge(dx, dy);
    });
    const up = (e: PointerEvent) => {
      if (e.pointerId !== this.id) return;
      this.drop();
      if (e.type === 'pointerup' && far < 7 && e.timeStamp - since < 300) passOn(e);
    };
    el.addEventListener('pointerup', up);
    el.addEventListener('pointercancel', up);
    el.addEventListener('contextmenu', (e) => e.preventDefault());
    addEventListener('blur', () => this.drop());
  }

  private nudge(dx: number, dy: number): void {
    const l = Math.hypot(dx, dy), k = l > REACH ? REACH / l : 1, push = Math.min(1, l / REACH), soft = push < 0.14 ? 0 : (push - 0.14) / 0.86;
    this.knob.style.transform = `translate(${dx * k}px,${dy * k}px)`;
    this.x = l ? (dx / l) * soft : 0;
    this.y = l ? (-dy / l) * soft : 0;
  }

  drop(): void { this.id = null; this.x = this.y = 0; this.ring.classList.remove('on'); }
}

/** A tap on this side was meant for the world, so hand it down to the canvas. */
function passOn(e: PointerEvent): void {
  const canvas = document.elementsFromPoint(e.clientX, e.clientY).find((x) => x instanceof HTMLCanvasElement);
  for (const type of ['pointerdown', 'pointerup']) canvas?.dispatchEvent(new PointerEvent(type, { clientX: e.clientX, clientY: e.clientY, pointerId: e.pointerId, pointerType: e.pointerType, isPrimary: e.isPrimary, bubbles: true }));
}
