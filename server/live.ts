// Shared live-town policy; adapters only move bytes and identify callers.
import { TalkService } from './talk.ts';
import type { TalkSettings } from './talk.ts';
import type { ToYou } from '../shared/protocol.ts';
import { Allowance, LASTS, RULES, Room, ledgerOf, paced } from '../shared/room.ts';
import type { Store } from '../shared/room.ts';
import { Agents, CODE_LETTERS, newCode } from './agents.ts';
import { OAuth } from './oauth.ts';
export const HEAVIEST = 450_000;
const TOWN = 'town', COMFORTABLE = 16;
/** The most this one town takes on at once. */
const LINES = 600, ROOMS = 300;
export interface Socket { readyState: number; bufferedAmount: number; send(text: string): void; terminate(): void; close(code: number, why: string): void }
export interface Line { id: string; socket: Socket; address: string; origin: string; room: Room | null; alive: boolean; allow: Allowance; hellos: Allowance; said: boolean; /** Messages sent far too fast, so far. */ rush: number }
export const SECURITY = { 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer', 'Content-Security-Policy': "object-src 'none'; base-uri 'self'; frame-ancestors 'self'" };
export const addressGroup = (address: string): string => { const a = address.replace(/^::ffff:/, ''); return a.includes(':') ? a.split(':').slice(0, 4).join(':') : a; };
export function mayCall(origin: string | null | undefined, own: string, allowed: string[] = []): boolean {
  return !origin || origin === own || allowed.includes(origin);
}
export function liveTown(store: Store, options: { waitMs?: number; spaceMs?: number; cimd?: boolean; talk?: TalkSettings; now?: () => number } = {}) {
  const now = options.now ?? Date.now, started = now(), ledger = ledgerOf(store, now());
  const talk = new TalkService(store, options.talk, now);
  const lines = new Map<string, Line>(), rooms = new Map<string, Room>(), knocks = new Map<string, Allowance>(), leaves = new Map<string, Allowance>(), shut = new Map<string, number>();
  const oauth = new OAuth(store, ledger, now, fetch, options.cimd);
  const agents = new Agents({ ledger, now, oauth, origin: (client) => lines.get(client)?.origin ?? '', ...options });
  let nextLine = 0;
  // The same message usually goes to everyone in a room, so it is only written out once.
  const written = new WeakMap<ToYou, string>();
  function send(to: string, message: ToYou): void {
    const socket = lines.get(to)?.socket;
    if (!socket || socket.readyState !== 1) return;
    // A slow reader misses steps, not events. One that has stopped reading is let go.
    if (message.t === 'moves' && socket.bufferedAmount > 64_000) return;
    if (socket.bufferedAmount > 4_000_000) { socket.terminate(); return; }
    let text = written.get(message);
    if (!text) written.set(message, (text = JSON.stringify(message)));
    socket.send(text);
  }

  function room(id: string, friends: boolean): Room {
    let r = rooms.get(id);
    if (!r) rooms.set(id, (r = new Room({ id, friends, store, now, send, door: agents, brain: (owner,c) => talk.answer(owner,c) })));
    return r;
  }
  room(TOWN, false);
  /** `asked` is a friends code, 'new' for a fresh one, or null for the town. Null back means it is not a code at all. */
  function seat(asked: unknown): Room | null {
    if (rooms.size >= ROOMS && !(typeof asked === 'string' && rooms.has(asked.toUpperCase().replace(/[\s-]/g, '')))) asked = null;
    if (asked === 'new') return room(newCode(), true);
    const code = typeof asked === 'string' ? asked.toUpperCase().replace(/[\s-]/g, '') : '';
    if (code.length === 6 && [...code].every((c) => CODE_LETTERS.includes(c))) return room(code, true);
    if (asked !== null && asked !== undefined && !/^town(-\d+)?$/.test(String(asked))) return null;
    // A link to one copy of the town leads to that copy, so the two of you really meet.
    const named = typeof asked === 'string' ? rooms.get(asked) : undefined;
    if (named && named.people.size < RULES.people) return named;
    const copies = [...rooms.values()].filter((r) => !r.friends);
    // The busiest copy that is still comfortable, so nobody stands in an empty town beside a full one.
    const best = copies.filter((r) => r.people.size < COMFORTABLE).sort((a, b) => b.people.size - a.people.size)[0];
    if (best) return best;
    let n = 2;
    while (rooms.has(`${TOWN}-${n}`)) n++;
    return room(`${TOWN}-${n}`, false);
  }
  const depart = (line: Line) => {
    const r = line.room;
    line.room = null;
    const owner = r?.people.get(line.id)?.me.id;
    if(owner) talk.forget(owner);
    r?.leave(line.id);
    if (r && r.id !== TOWN && !r.people.size && ![...lines.values()].some((l) => l.room === r)) { r.close(); rooms.delete(r.id); }
  };

  function hear(line: Line, message: unknown, size: number): void {
    const m = message as { t?: unknown; room?: unknown } | null, t = m && typeof m === 'object' ? m.t : null;
    if (size > 20_000 && t !== 'isle-save' && t !== 'isle-act' && t !== 'place') { send(line.id, { t: 'no', what: typeof t === 'string' ? t.slice(0, 20) : 'message', why: 'That is too big to carry.' }); return; }
    if (t !== 'hello') {
      // Once somebody has come in elsewhere with the same key, this line has nobody on it.
      if (line.room?.people.has(line.id)) {
        // One household may leave a good deal behind, but not a town's worth, however many beavers it sends in. Digging is gathered up and counted by the town itself.
        if (typeof t === 'string' && LASTS.has(t) && t !== 'isle-earth' && !paced(leaves, t === 'isle-save' ? `isles ${line.address}` : line.address, () => new Allowance(80, 1 / 20)).take(now())) { send(line.id, { t: 'no', what: t, why: 'A lot has been made from where you are. Let the town catch its breath for a minute.' }); return; }
        line.room.handle(line.id, message);
      }
      else if (!line.said) send(line.id, { t: 'no', what: 'hello', why: 'Say hello first.' });
      return;
    }
    line.said = true;
    if (!line.hellos.take(now())) { send(line.id, { t: 'no', what: 'hello', why: 'That was a little quick. Give it a moment and try again.' }); return; }
    depart(line);
    const r = seat(m!.room);
    if (!r) { send(line.id, { t: 'no', what: 'hello', why: 'A friend’s room has a code of six letters. That was not one.' }); return; }
    line.room = r;
    if (!r.join(line.id, message)) depart(line);
  }

  return { ledger, agents, oauth, talk, lines, rooms, hear,
    admit(address: string, limit = 24): boolean {
      if ((shut.get(address) ?? 0) > now()) return false;
      return lines.size < LINES && paced(knocks, address, () => new Allowance(40, 1)).take(now()) && [...lines.values()].filter(l => l.address === address).length < limit;
    },
    connect(socket: Socket, address: string, origin: string): Line {
      const line: Line = { id: `c${++nextLine}`, socket, address, origin, room: null, alive: true, allow: new Allowance(150, 40), hellos: new Allowance(5, 0.2), said: false, rush: 0 };
      lines.set(line.id, line); return line;
    },
    /** A walking beaver sends about thirteen messages a second. Something that never stops sending far more is not a beaver, and every message counts against the town's day. */
    mayHear(line: Line): boolean {
      if (line.allow.take(now())) return true;
      if (++line.rush < 600) return false;
      if (shut.size > 5000) shut.delete(shut.keys().next().value!);
      shut.set(line.address, now() + 10 * 60_000);
      line.socket.close(4008, 'Too many messages'); return false;
    },
    disconnect(line: Line) { depart(line); lines.delete(line.id); },
    tick() { for (const r of rooms.values()) r.tick(); agents.tick(); },
    health() { return { ok: true, people: [...rooms.values()].reduce((n,r) => n + r.people.size, 0), rooms: rooms.size, ring: ledger.world.ring, logs: ledger.world.rim.length, upSeconds: Math.round((now()-started)/1000) }; },
    close() { talk.off(); agents.close(); for (const line of lines.values()) { depart(line); line.socket.close(1001, 'The town is restarting'); } for (const r of rooms.values()) r.close(); ledger.close(now()); }
  };
}
