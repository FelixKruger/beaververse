// The line to the town. If no server answers, the same room runs right here in the tab, alone and honest about it.
import { KeyValueStore, Room } from '../../shared/room.ts';
import { beatAt } from '../../shared/pond.ts';
import { PROTOCOL } from '../../shared/protocol.ts';
import type { Coat, ToRoom, ToYou } from '../../shared/protocol.ts';

export interface Hello { key: string | null; name: string | null; coat: Coat; room: string | null }

/** Where the town lives. A page can name another server; GitHub Pages has none of its own. */
function townUrl(): string | null {
  const asked = new URLSearchParams(location.search).get('server') ?? document.querySelector<HTMLMetaElement>('meta[name="beaver-server"]')?.content;
  if (asked) { try { const u = new URL(asked); return u.protocol === 'https:' || u.protocol === 'http:' ? `${u.protocol === 'https:' ? 'wss' : 'ws'}://${u.host}/live` : null; } catch { return null; } }
  if (location.hostname.endsWith('github.io') || !location.protocol.startsWith('http')) return null;
  return `${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/live`;
}

export class Link {
  state: 'opening' | 'live' | 'alone' | 'lost' = 'opening';
  private zero = Date.now();
  private offset = 0;
  private best = Infinity;
  private socket: WebSocket | null = null;
  private room: Room | null = null;
  private tries = 0;
  private hello: Hello;
  private readonly hear: (m: ToYou) => void;
  private readonly change: (state: Link['state']) => void;

  constructor(hello: Hello, hear: (m: ToYou) => void, change: (state: Link['state']) => void) {
    this.hello = hello; this.hear = hear; this.change = change;
    const url = townUrl();
    if (url) this.dial(url); else void this.alone();
    setInterval(() => { this.send({ t: 'ping', at: Date.now() }); }, 4000);
  }

  /** The town's clock, in beats. */
  get beat(): number { return beatAt(Date.now() + this.offset, this.zero); }
  get now(): number { return Date.now() + this.offset; }

  send(m: ToRoom): void {
    if (this.socket?.readyState === WebSocket.OPEN) this.socket.send(JSON.stringify(m));
    else if (this.room) { if (navigator.locks) void navigator.locks.request('beaver.town.write', () => { this.room?.handle('me', m); }); else this.room.handle('me', m); }
  }
  remember(hello: Partial<Hello>): void { this.hello = { ...this.hello, ...hello }; }

  private set(state: Link['state']): void { if (this.state !== state) { this.state = state; this.change(state); } }

  private take(m: ToYou): void {
    if (m.t === 'welcome') { this.zero = m.zero; this.offset = m.now - Date.now(); this.best = Infinity; this.hello.key = m.key; for (const wait of [50, 350, 900]) setTimeout(() => this.send({ t: 'ping', at: Date.now() }), wait); }
    // Trust the quickest round trip: it has the least guesswork in it.
    if (m.t === 'pong') { const trip = Date.now() - m.at; if (trip <= this.best + 4) { this.best = trip; this.offset = m.now + trip / 2 - Date.now(); } else this.best += 2; return; }
    this.hear(m);
  }

  private dial(url: string): void {
    const s = new WebSocket(url);
    let open = false;
    const slow = setTimeout(() => { if (!open) s.close(); }, 3500);
    s.onopen = () => { open = true; clearTimeout(slow); this.socket = s; this.tries = 0; s.send(JSON.stringify({ t: 'hello', v: PROTOCOL, ...this.hello } satisfies ToRoom)); this.set('live'); };
    s.onmessage = (e) => { try { this.take(JSON.parse(String(e.data)) as ToYou); } catch (err) { console.error('unreadable message', err); } };
    s.onclose = () => {
      clearTimeout(slow);
      this.socket = null;
      // Never been in: play alone. Dropped out: keep trying, the town is probably restarting.
      if (!open && this.state === 'opening') { void this.alone(); return; }
      this.set('lost');
      setTimeout(() => this.dial(url), Math.min(8000, 400 * 2 ** this.tries++) * (0.7 + Math.random() * 0.6));
    };
  }

  private async alone(): Promise<void> {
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
