// The line to the town. If no server answers, the same room runs right here in the tab, alone and honest about it.
import type { Room } from '../../shared/room.ts';
import { beatAt } from '../../shared/pond.ts';
import { PROTOCOL } from '../../shared/protocol.ts';
import { SEND, STEPS_AT_ONCE } from '../../shared/near.ts';
import type { Coat, Mode, ToRoom, ToYou } from '../../shared/protocol.ts';
import { currentTown, usualTown } from './town.ts';

export interface Hello { key: string | null; name: string | null; /** Null: look the way the town remembers. */ coat: Coat | null; room: string | null; hidden?: string[]; chat?: boolean; /** The code of a "Come to me" link, until it has been used. */ come?: string | null }
/** One step of your own. */
export interface Move { at: [number, number, number]; yaw: number; mode: Mode; vy: number; pitch: number }

/** Where the town lives. A page can name another server; GitHub Pages has none of its own. */
function townUrl(): string | null {
  const town = currentTown();
  if (!town || (location.hostname.endsWith('github.io') && town === location.origin)) return null;
  return `${town.replace(/^http/, 'ws')}/live`;
}

export class Link {
  private forgotten = false;
  private askedOpen = false;
  private resting = false;
  forget(): void { const p = this.room?.people.get('me'), key = this.hello.key; if (p && key) this.room?.ledger.forget(p.me.id, true, key); this.forgotten=true;this.hello.key=null;this.socket?.close();this.socket=null;this.room=null; }
  /** Stop dialling: the beaver is in another window, or this page is too old to come in. */
  rest(): void { this.resting = true; this.socket?.close(); this.socket = null; }
  /** Back to the same room in this window, with everything on the page as it was. */
  wake(): void { const url = townUrl(); if (!this.resting || !url) return; this.resting = false; this.tries = 0; this.dial(url); }
  state: 'opening' | 'live' | 'alone' | 'lost' = 'opening';
  private zero = Date.now();
  private offset = 0;
  private best = Infinity;
  private socket: WebSocket | null = null;
  private room: Room | null = null;
  private tries = 0;
  /** How often the town wants to hear, and the steps that wait for the next message. */
  private every: number = SEND.close;
  private steps: { then: number; move: Move }[] = [];
  private last: Move['at'] | null = null;
  private later: ReturnType<typeof setTimeout> | null = null;
  private hello: Hello;
  private readonly hear: (m: ToYou) => void;
  private readonly change: (state: Link['state']) => void;
  sent: (m: ToRoom) => void = () => {};

  constructor(hello: Hello, hear: (m: ToYou) => void, change: (state: Link['state']) => void) {
    this.hello = hello; this.hear = hear; this.change = change;
    const url = townUrl();
    if (url) this.dial(url); else void this.alone();
    setInterval(() => { this.send({ t: 'ping', at: Date.now() }); if (url && this.state === 'live' && Date.now() - this.heardAt > 20_000) this.back(url); }, 4000);
    // A phone puts a page to sleep while another app is open, and the line often dies meanwhile without anybody saying so.
    if (typeof document !== 'undefined' && 'addEventListener' in document) document.addEventListener('visibilitychange', () => { if (!document.hidden && url) this.back(url); });
  }

  /** The town's clock, in beats. */
  get beat(): number { return beatAt(Date.now() + this.offset, this.zero); }
  get now(): number { return Date.now() + this.offset; }

  /** Take one step along. It goes out with the next few when nobody is near enough to see each one. */
  step(move: Move): void {
    if (this.room || this.every <= SEND.close) { this.steps.push({ then: Date.now(), move }); this.flush(); return; }
    this.steps.push({ then: Date.now(), move });
    // Arriving somewhere else is news at once.
    const was = this.last, jumped = was && Math.hypot(move.at[0] - was[0], move.at[2] - was[2]) > 12;
    this.last = move.at;
    if (jumped || this.steps.length >= STEPS_AT_ONCE) this.flush(); else this.later ??= setTimeout(() => this.flush(), this.every);
  }
  private flush(): void {
    if (this.later) { clearTimeout(this.later); this.later = null; }
    const steps = this.steps, now = Date.now();
    if (!steps.length) return;
    this.steps = [];
    if (steps.length === 1) this.post({ t: 'move', ...steps[0]!.move });
    else this.post({ t: 'path', p: steps.map(({ then, move: q }) => [Math.min(4000, Math.max(0, now - then)), ...q.at, q.yaw, q.mode, q.vy, q.pitch]) });
  }
  send(m: ToRoom): void {
    // Whatever else is said, it is said from where you are now.
    if (m.t !== 'ping' && m.t !== 'hello') this.flush();
    this.post(m);
  }
  private post(m: ToRoom): void {
    if(this.forgotten || this.resting)return;
    if (this.socket?.readyState === WebSocket.OPEN) { this.sent(m); this.socket.send(JSON.stringify(m)); }
    else if (this.room) { if (navigator.locks) void navigator.locks.request('beaver.town.write', () => { this.room?.handle('me', m); }); else this.room.handle('me', m); }
  }
  pulse(m: import('../../shared/pulse.ts').PulseBatch): boolean {
    if (this.socket?.readyState !== WebSocket.OPEN || this.socket.bufferedAmount > 8192) return false;
    this.socket.send(JSON.stringify(m));
    return true;
  }
  remember(hello: Partial<Hello>): void { this.hello = { ...this.hello, ...hello }; }

  private heardAt = 0;
  private redial: ReturnType<typeof setTimeout> | undefined;
  /** Back from another app: dial at once instead of waiting for the next try, and do not trust a line that stays silent. */
  private back(url: string): void {
    if (this.forgotten || this.resting) return;
    if (this.state === 'lost') { clearTimeout(this.redial); this.tries = 0; this.dial(url); return; }
    const s = this.socket, asked = Date.now();
    if (!s) return;
    this.send({ t: 'ping', at: asked });
    setTimeout(() => { if (this.socket !== s || this.heardAt >= asked) return; this.socket = null; s.close(); this.set('lost'); this.tries = 0; this.dial(url); }, 2500);
  }

  private set(state: Link['state']): void { if (this.state !== state) { this.state = state; this.change(state); } }

  private take(m: ToYou): void {
    this.heardAt = Date.now();
    if (m.t === 'welcome') { this.askedOpen = false; this.zero = m.zero; this.offset = m.now - Date.now(); this.best = Infinity; this.hello.key = m.key; this.hello.room = m.room; for (const wait of [50, 350, 900]) setTimeout(() => this.send({ t: 'ping', at: Date.now() }), wait); }
    // That friends' room will not do. The open town will, but ask only once, so a refusal can never go round in circles.
    if (m.t === 'no' && m.out === 'room' && !this.askedOpen) { this.askedOpen = true; this.hello.room = null; this.send({ t: 'hello', v: PROTOCOL, ...this.hello }); }
    // Trust the quickest round trip: it has the least guesswork in it.
    if (m.t === 'pong') { const trip = Date.now() - m.at; if (trip <= this.best + 4) { this.best = trip; this.offset = m.now + trip / 2 - Date.now(); } else this.best += 2; return; }
    if (m.t === 'pace') { this.every = m.every; if (m.every <= SEND.close) this.flush(); return; }
    if (m.t === 'welcome') { this.every = SEND.close; this.steps = []; }
    this.hear(m);
  }

  private dial(url: string): void {
    if(this.forgotten || this.resting)return;
    const s = new WebSocket(url);
    let open = false;
    const slow = setTimeout(() => { if (!open) s.close(); }, 3500);
    s.onopen = () => { open = true; clearTimeout(slow); this.heardAt = Date.now(); this.socket = s; this.tries = 0; s.send(JSON.stringify({ t: 'hello', v: PROTOCOL, ...this.hello } satisfies ToRoom)); this.set('live'); };
    s.onmessage = (e) => { if (this.socket !== s) return; try { this.take(JSON.parse(String(e.data)) as ToYou); } catch (err) { console.error('unreadable message', err); } };
    s.onclose = () => {
      clearTimeout(slow);
      // A line that was let go, or that another one has taken over from, has nothing left to do.
      if (this.forgotten || this.resting || (open && this.socket !== s)) return;
      this.socket = null;
      // Never been in: play alone. Dropped out: keep trying, the town is probably restarting.
      if (!open && this.state === 'opening') { void this.alone(); return; }
      this.set('lost');
      this.redial = setTimeout(() => this.dial(url), Math.min(8000, 400 * 2 ** this.tries++) * (0.7 + Math.random() * 0.6));
    };
  }

  private async alone(): Promise<void> {
    const {KeyValueStore,Room}=await import('../../shared/room.ts');
    // With no server the page still shows the town as it was last saved to GitHub.
    let seed: unknown;
    try { const r = await fetch('world/town.json'); if (r.ok) seed = await r.json(); } catch { /* start from the tree alone */ }
    const kv = { get: (k: string) => { try { return localStorage.getItem(k); } catch { return null; } }, set: (k: string, v: string) => { try { localStorage.setItem(k, v); } catch { /* private window */ } }, remove: (k: string) => { try { localStorage.removeItem(k); } catch { /* private window */ } } };
    this.room = new Room({ id: 'alone', friends: true, store: new KeyValueStore(kv, 'beaver.town', seed), now: () => Date.now(), send: (_to, m) => queueMicrotask(() => this.take(m)) });
    this.set('alone');
    this.room.join('me', { t: 'hello', v: PROTOCOL, ...this.hello });
    setInterval(() => this.room?.tick(), 50);
  }
}
