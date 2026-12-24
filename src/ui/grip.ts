// The one round button. It starts in the middle of the dark as something to hold on to, and spends the rest of its life
// under your thumb. The drawing itself is in public/index.html, so that it is on screen before this file is.
import type { UiEvents } from './contract.ts';
import { cut } from './cut.ts';
import { h } from './dom.ts';
import { icon } from './icons.ts';
import { DOOR, HUD } from './words.ts';

interface Early { pressed: boolean; quiet: boolean; progress: number; off(): void }
export interface GripLook { label: string; icon: 'paw' | 'tail' | 'hop' | 'bite' | 'drop' | 'none'; charge?: number; small?: string; /** A press does something new here, so say it on a phone as well. */ now?: boolean }

export class Grip {
  readonly el: HTMLButtonElement;
  atDoor = true;
  private readonly root: HTMLElement;
  private readonly on: UiEvents;
  private readonly say: HTMLElement;
  private readonly mark = h('span', { class: 'mark' });
  private readonly strap = h('span', { class: 'strap late' });
  private readonly name = h('span', { class: 'name' });
  private readonly small = h('small');
  private readonly quiet: HTMLElement | null;
  private holding = false;
  private letGo = false;
  private progress = 0;
  private shown = '';

  constructor(root: HTMLElement, on: UiEvents) {
    this.root = root;
    this.on = on;
    this.el = root.querySelector<HTMLButtonElement>('#grip') ?? h('button', { id: 'grip', type: 'button' }, h('span', { class: 'say' }, DOOR.hold));
    if (!this.el.isConnected) root.append(this.el);
    this.say = this.el.querySelector<HTMLElement>('.say')!;
    this.quiet = root.querySelector<HTMLElement>('#quiet');
    this.el.setAttribute('aria-live', 'polite');
    this.strap.append(this.name, h('kbd', {}, HUD.key), this.small);
    cut(this.strap, 'night', { bite: 6, seed: 5 });
    this.el.append(this.mark, this.strap);

    const el = this.el;
    el.addEventListener('pointerdown', (e) => { if (e.button > 0) return; el.setPointerCapture(e.pointerId); this.press(); });
    el.addEventListener('pointerup', () => this.release());
    el.addEventListener('pointercancel', () => this.release());
    el.addEventListener('contextmenu', (e) => e.preventDefault());
    el.addEventListener('click', (e) => { if (e.detail === 0) { this.press(); this.release(); } });
    addEventListener('blur', () => this.release());
    this.quiet?.addEventListener('click', () => this.slip());
    this.adopt();
  }

  /** Take over from the few lines in index.html, and play back anything they caught. */
  private adopt(): void {
    const early = (window as unknown as { __early?: Early }).__early;
    this.root.classList.remove('unready');
    if (!early) return;
    early.off();
    this.progress = early.progress;
    if (early.quiet) { requestAnimationFrame(() => this.slip()); return; }
    if (early.pressed) requestAnimationFrame(() => { this.press(); this.release(); });
  }

  /** The stair. The door stays until the town is there to walk into. */
  private slip(): void {
    if (this.quiet) this.quiet.textContent = DOOR.waiting;

    this.on.quiet();
  }

  press(): void {
    if (this.holding) return;
    if (!this.atDoor && this.shown.includes('|bite|')) { this.on.use(); return; }
    this.holding = true;
    this.root.classList.add('held');
    if (this.atDoor) this.letGo = true;
    this.on.press();
    if (this.atDoor) this.say.textContent = DOOR.waiting;
  }
  release(): void {
    if (!this.holding) return;
    this.holding = false;
    this.root.classList.remove('held');
    if (this.atDoor) this.letGo = true;
    this.on.release();
  }

  /** The log goes, and the paws are left holding nothing. A copy does it, so the button itself is free at once. */
  private pop(): void {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const b = this.el.getBoundingClientRect(), copy = this.el.cloneNode(true) as HTMLElement, how = { duration: 460, fill: 'forwards' } as const;
    copy.style.cssText = `left:${b.left}px;top:${b.top}px;right:auto;bottom:auto;--size:${b.width}px;pointer-events:none;animation:none`;
    copy.inert = true;
    this.root.append(copy);
    for (const word of copy.querySelectorAll('.say, .mark, .strap')) word.remove();
    for (const arm of copy.querySelectorAll<SVGElement>('.arm')) arm.style.display = 'inline';
    copy.querySelector('.log')?.animate([{ transform: 'scale(.96)' }, { transform: 'scale(1.2) rotate(5deg)', opacity: 1, offset: 0.3, easing: 'ease-in' }, { transform: 'scale(1.75) rotate(-16deg)', opacity: 0 }], how);
    copy.querySelector('mask + g, svg > g')?.animate([{ opacity: 1 }, { opacity: 0 }], how);
    for (const p of copy.querySelectorAll('.paw')) p.animate([{ transform: 'none', opacity: 1 }, { transform: 'translate(-22px,-12px)', opacity: 1, offset: 0.35, easing: 'ease-in' }, { transform: 'translate(-74px,52px)', opacity: 0 }], how);
    setTimeout(() => copy.remove(), how.duration);
  }

  leaveDoor(): void {
    if (!this.atDoor) return;
    if (this.letGo) this.pop();
    this.atDoor = false;
    this.root.classList.remove('door', 'unready', 'nearly');
    this.quiet?.remove();
    this.root.querySelector('.door-title')?.remove();
    this.el.style.visibility = '';
    this.el.hidden = true;
    this.shown = '';
  }

  look(l: GripLook | null): void {
    if (this.atDoor) {
      if (!l && !this.letGo) return;
      if (!l || (l.icon !== 'none' && l.icon !== 'paw')) this.leaveDoor();
    }
    if (!l) { if (this.shown) { this.shown = ''; this.el.hidden = true; this.root.classList.remove('gripping'); } return; }
    this.root.classList.toggle('grip-says', !!l.now);
    const amount = Math.min(1, Math.max(0, l.charge ?? 0));
    if (this.atDoor) this.progress = Math.max(this.progress, amount);
    this.el.style.setProperty('--charge', String(this.atDoor ? this.progress : amount));
    this.strap.querySelector('kbd')!.textContent = (this.atDoor || l.icon === 'paw') ? 'Space' : l.icon === 'bite' ? 'E' : 'F';
    this.el.classList.toggle('over', (l.charge ?? 0) > 1);
    // Space, or a tap that stays held, winds it up without a finger on it.
    if (!this.atDoor) this.root.classList.toggle('held', this.holding || (l.charge ?? 0) > 0.02);
    const now = `${l.label}|${l.icon}|${l.small ?? ''}`;
    if (now === this.shown) return;
    this.shown = now;
    const waiting = this.atDoor && l.label === DOOR.waiting;
    this.root.classList.toggle('unready', waiting);
    this.root.classList.toggle('nearly', waiting);
    this.root.classList.add('gripping');
    this.el.hidden = false;
    const worded = this.atDoor || l.icon === 'none';
    this.el.classList.toggle('worded', worded);
    this.el.setAttribute('aria-label', l.small && !this.atDoor ? `${l.label}. ${l.small}` : l.label);
    // Keep the last two words together: "Now / let go", not "Now let / go".
    this.say.textContent = worded ? l.label.replace(/(\S+ \S+) (\S+)$/, (_, a: string, b: string) => `${a}\u00a0${b}`) : '';
    this.say.classList.toggle('long', l.label.length > 5);
    this.name.textContent = worded ? '' : l.label;
    this.small.textContent = l.small ?? '';
    this.mark.replaceChildren(...(l.icon === 'none' ? [] : [icon(l.icon, 40)]));
  }
}
