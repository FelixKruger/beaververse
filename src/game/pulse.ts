import { SAMPLE_MS, sketchMisses, utcDay } from '../../shared/pulse.ts';
import type { PulseBatch, Step } from '../../shared/pulse.ts';
import type { ToRoom, ToYou } from '../../shared/protocol.ts';
import { inPond } from '../../shared/pond.ts';

const KEPT: Readonly<Record<string, Step>> = { log: 'set-log', thing: 'made-thing', 'plonk-hat': 'made-thing', wish: 'hung-wish' };
const PANELS: Readonly<Record<string, Step>> = { menu: 'opened-pockets', lake: 'opened-islands', isle: 'opened-islands' };

export class GamePulse {
  private readonly visit = Array.from(crypto.getRandomValues(new Uint8Array(16)), n => n.toString(16).padStart(2, '0')).join('');
  private readonly born = performance.now();
  private readonly phone = matchMedia('(pointer: coarse)').matches;
  private readonly privateBrowser = navigator.doNotTrack === '1' || (navigator as Navigator & { globalPrivacyControl?: boolean }).globalPrivacyControl === true;
  private readonly seen = new Set<Step>();
  private pending: PulseBatch['steps'] = [];
  private readonly words = new Set<string>();
  private readonly send: (batch: PulseBatch) => boolean;
  private readonly consent: () => boolean;
  private readonly returning: boolean;
  private started = false;
  private here = false;
  private elsewhere = false;
  private last = -Infinity;
  private observed = -Infinity;
  private slow = 0;

  constructor(send: (batch: PulseBatch) => boolean, consent: () => boolean, returns: boolean, lastVisit: number) {
    this.send = send; this.consent = consent; this.returning = returns;
    this.step('came');
    if (lastVisit && utcDay(lastVisit) < utcDay(Date.now())) this.step('came-back');
    document.addEventListener('visibilitychange', () => { if (document.hidden) this.flush(true); });
    window.addEventListener('pagehide', e => { if (!e.persisted) this.flush(true, true); });
    window.addEventListener('error', () => this.step('page-error'));
    window.addEventListener('unhandledrejection', () => this.step('page-error'));
    setInterval(() => { if (!document.hidden) this.flush(); }, SAMPLE_MS);
  }
  private get allowed(): boolean { return !this.privateBrowser && this.consent(); }
  private get seconds(): number { return Math.min(86400, Math.floor((performance.now() - this.born) / 1000)); }
  step(step: Step): void {
    if (!this.allowed || this.elsewhere || this.seen.has(step)) return;
    this.seen.add(step); this.pending.push([step, this.seconds]);
  }
  misses(text: string): void { if (this.allowed && this.here) for (const word of sketchMisses(text)) if (this.words.size < 4) this.words.add(word); }
  panel(kind: string | null): void { if (kind && Object.hasOwn(PANELS, kind)) this.step(PANELS[kind]!); }
  setting(on: boolean): void {
    if (on) { this.step('came'); this.flush(); }
    else { this.pending = []; this.words.clear(); }
  }
  hear(m: ToYou, online: boolean): void {
    if (m.t === 'welcome') {
      this.here = online && !m.friends;
      this.elsewhere = !this.here;
      if (this.elsewhere) { this.pending = []; this.words.clear(); return; }
      if (m.people.some(p => p.id !== m.you.id && !p.place)) this.step('met-somebody');
      if (new URLSearchParams(location.search).has('meet')) this.step('came-by-invitation');
      this.flush();
    }
    if (!this.here) return;
    if (m.t === 'join' && !m.person.place) this.step('met-somebody');
    if (m.t === 'agent' && m.state === 'here') this.step('brought-agent');
    if (m.t === 'paw' && m.yes === true) this.step('took-paw');
    if (m.t === 'folk-answer') this.step('talked-to-folk');
    if (m.t === 'kept' && Object.hasOwn(KEPT, m.what)) this.step(KEPT[m.what]!);
  }
  sent(m: ToRoom): void {
    if (!this.here) return;
    if (m.t === 'say' || m.t === 'phrase') this.step('spoke');
    if (m.t === 'paw' && m.yes === true) this.step('took-paw');
    if (m.t === 'place' && m.where) this.step('sailed');
    if (m.t === 'isle-earth') this.step('dug');
    if (m.t === 'isle-act' && m.action === 'new') this.step('started-island');
  }
  observe(at: { x: number; z: number }, inTown: boolean, frameMs: number): void {
    const now = performance.now();
    if (!this.allowed || now - this.observed < 1000) return;
    this.observed = now;
    if (inTown && inPond(at.x, at.z, 2)) this.step('reached-pond');
    this.slow = frameMs > 42 ? this.slow + 1 : 0;
    if (this.slow >= 6) this.step('slow-device');
  }
  flush(hidden = false, end = false): void {
    if (!this.allowed || !this.here) return;
    const now = performance.now();
    if (!hidden && now - this.last < SAMPLE_MS) return;
    this.step('came');
    const batch: PulseBatch = { t: 'pulse', visit: this.visit, age: this.seconds, start: !this.started, phone: this.phone, returning: this.returning, steps: this.pending, words: [...this.words], hidden, end };
    if (this.send(batch)) { this.last = now; this.started = true; this.pending = []; this.words.clear(); }
  }
}
