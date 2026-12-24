// Shared live-town policy; adapters only move bytes and identify callers.
import { TownChat } from './chat.ts';
import { Comes } from './comes.ts';
import { spotOf } from '../shared/where.ts';
import { TalkService } from './talk.ts';
import type { TalkSettings } from './talk.ts';
import type { ToYou } from '../shared/protocol.ts';
import { Allowance, LASTS, RULES, Room, ledgerOf, paced, newKey, sha256 } from '../shared/room.ts';
import type { Store } from '../shared/room.ts';
import { AGENT, Agents, CODE_LETTERS, newCode } from './agents.ts';
import { OAuth } from './oauth.ts';
import { Architect } from './architect.ts';
import type { ArchitectSettings } from './architect.ts';
import { Pulse } from './pulse.ts';
import { DAY } from '../shared/pulse.ts';
import { BeaverReviews } from './beaver-reviews.ts';
import { beaverReports } from '../shared/meet.ts';
import type { ReadBeaverReports } from './beaver-reviews.ts';
export const HEAVIEST = 450_000;
const TOWN = 'town', COMFORTABLE = 30;
/** The most this one town takes on at once. */
const LINES = 600, ROOMS = 300;
export interface Socket { readyState: number; bufferedAmount: number; send(text: string): void; terminate(): void; close(code: number, why: string): void }
export interface Line { id: string; socket: Socket; address: string; origin: string; room: Room | null; alive: boolean; allow: Allowance; hellos: Allowance; pulse: Allowance; noTracking: boolean; said: boolean; /** The "Come to me" link they came by, until they have been put down. */ come: string | null; /** Messages sent far too fast, so far. */ rush: number }
export const SECURITY = { 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer', 'Content-Security-Policy': "object-src 'none'; base-uri 'self'; frame-ancestors 'self'" };
export function addressGroup(address: string): string {
  const a = address.toLowerCase().replace(/^::ffff:(?=\d+\.)/, '');
  if (!a.includes(':')) return a;
  const [head, tail] = a.split('::'), first = head ? head.split(':') : [], end = tail ? tail.split(':') : [];
  if (tail !== undefined && first.length + end.length < 8) first.push(...Array<string>(8 - first.length - end.length).fill('0'), ...end);
  return first.slice(0, 4).map(word => word.replace(/^0+(?=.)/, '')).join(':');
}
export function mayCall(origin: string | null | undefined, own: string, allowed: string[] = []): boolean {
  return !origin || origin === own || allowed.includes(origin);
}
export function liveTown(store: Store, options: { waitMs?: number; spaceMs?: number; cimd?: boolean; talk?: TalkSettings; architect?: ArchitectSettings; readBeaverReports?: ReadBeaverReports; now?: () => number } = {}) {
  const now = options.now ?? Date.now, started = now(), ledger = ledgerOf(store, now());
  const talk = new TalkService(store, options.talk, now);
  const architect = new Architect(ledger, store, options.architect, now), pulse = new Pulse(store, now);
  const beaverReviews = new BeaverReviews(store, options.readBeaverReports ?? beaverReports, now);
  const lines = new Map<string, Line>(), rooms = new Map<string, Room>(), knocks = new Map<string, Allowance>(), leaves = new Map<string, Allowance>(), shut = new Map<string, number>();
  const invites = new Map<string, number>(JSON.parse(store.privateGet?.('desk:invites') ?? '[]'));
  const oauth = new OAuth(store, ledger, now, fetch, options.cimd);
  /** Beavers whose page is asleep while their AI is still at work. They sit where they were, by line. */
  const dozing = new Map<string, { room: Room; owner: string; until: number }>();
  const agents = new Agents({ ledger, now, oauth, store, home: () => room(TOWN, false), awake: (client) => lines.has(client), origin: (client) => lines.get(client)?.origin ?? '', ...options });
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

  const chat = new TownChat(store, now, architect.switches, send);
  const comes = new Comes(store, now), making = new Map<string, Allowance>();
  ledger.beforeForget = id => { chat.forget(id); comes.forget(id); };
  let homeSalt: string | null = null;
  function household(client: string): string {
    const line = lines.get(client);
    if (!line?.address) return '';
    if (!homeSalt) {
      homeSalt = store.privateGet?.('homes:household-salt') ?? newKey();
      store.privateSet?.('homes:household-salt', homeSalt);
    }
    return sha256(homeSalt + ':' + addressGroup(line.address));
  }
  function room(id: string, friends: boolean): Room {
    let r = rooms.get(id);
    if (!r) rooms.set(id, (r = new Room({ id, friends, store, now, send, door: agents, desk: true, household, brain: (owner,c) => talk.answer(owner,c) })));
    r.chat ??= chat.say.bind(chat);
    return r;
  }
  room(TOWN, false);
  /** `asked` is a friends code, 'new' for a fresh one, or null for the town. Null back means it is not a code at all. */
  function seat(asked: unknown): Room | null {
    if (rooms.size >= ROOMS && !(typeof asked === 'string' && rooms.has(asked.toUpperCase().replace(/[\s-]/g, '')))) asked = null;
    if (asked === 'new') {
      let code = newCode();
      while (invites.has(code) || rooms.has(code)) code = newCode();
      const time = now();
      for (const [old, until] of invites) if (until <= time) invites.delete(old);
      if (invites.size >= 512) invites.delete(invites.keys().next().value!);
      invites.set(code, time + 30 * DAY);
      store.privateSet?.('desk:invites', JSON.stringify([...invites]));
      return room(code, true);
    }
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
    pulse.depart(line.id);
    chat.leave(line.id);
    const r = line.room;
    line.room = null;
    const owner = r?.people.get(line.id)?.me.id;
    if(owner) talk.forget(owner);
    r?.leave(line.id);
    if (r) tidy(r);
  };
  /** A friends' room with nobody in it, not even asleep, is put away. */
  function tidy(r: Room): void { if (r.id !== TOWN && !r.people.size && ![...lines.values()].some((l) => l.room === r)) { chat.closeRoom(r); r.close(); rooms.delete(r.id); } }
  /** A phone puts a page to sleep as soon as another app is open, and that app may well be the one their AI lives in. So they nap instead of leaving. */
  function nodsOff(line: Line): boolean {
    const r = line.room, owner = r?.people.get(line.id)?.me.id;
    if (!r || !owner || !agents.keeps(owner)) return false;
    pulse.depart(line.id); chat.leave(line.id); talk.forget(owner);
    lines.delete(line.id);
    r.nap(line.id); agents.dozed(r, owner);
    dozing.set(line.id, { room: r, owner, until: now() + AGENT.napMs });
    return true;
  }
  function wakeUp(): void {
    for (const [id, d] of dozing) {
      const there = d.room.people.has(id);
      if (there && now() < d.until && agents.keeps(d.owner)) continue;
      dozing.delete(id);
      if (there) d.room.leave(id);
      tidy(d.room);
    }
  }

  /** A link that leads to where they stand, or the end of the way for somebody who came by one. */
  function cameBy(line: Line, t: 'come-here' | 'come-go', code: unknown): void {
    const r = line.room!, p = r.people.get(line.id)!, no = (why: string) => send(line.id, { t: 'no', what: t, why });
    if (t === 'come-here') {
      if (!paced(making, line.address, () => new Allowance(12, 1 / 20)).take(now())) return no('That was a little quick. Give it a moment and try again.');
      const why = comes.make(code, { by: p.me.id, name: p.me.name, room: r.id, friends: r.friends, at: p.me.place ? null : p.me.at, yaw: p.me.yaw });
      if (why) no(why); else send(line.id, { t: 'kept', id: String(code), what: t });
      return;
    }
    const c = comes.find(line.come);
    line.come = null;
    if (!c) return;
    const why = r.bring(line.id, c.by, c.at && { at: c.at, yaw: c.yaw });
    if (why) no(why);
  }

  function hear(line: Line, message: unknown, size: number): void {
    const m = message as { t?: unknown; room?: unknown; key?: unknown } | null, t = m && typeof m === 'object' ? m.t : null;
    if (size > 20_000 && t !== 'isle-save' && t !== 'isle-act' && t !== 'place') { send(line.id, { t: 'no', what: typeof t === 'string' ? t.slice(0, 20) : 'message', why: 'That is too big to carry.' }); return; }
    if (t === 'pulse-off') { pulse.depart(line.id); return; }
    if (t === 'pulse' || t === 'wish-paw') {
      const r = line.room, p = r?.people.get(line.id);
      if (!r || r.friends || !p) return;
      if (t === 'pulse') {
        if (!line.noTracking && architect.switches.pulse && size <= 2048 && line.pulse.take(now())) pulse.hear(line.id, line.address, message, { room: r.id, at: p.me.place ? null : p.me.at });
      } else {
        const id = (m as { id?: unknown }).id;
        if (typeof id === 'string' && id.length <= 32 && !p.me.place) {
          const ok = !ledger.full(now()) && paced(leaves, line.address, () => new Allowance(80, 1 / 20)).take(now()) && architect.paw(id, p.me.id, line.address, p.keeper);
          send(line.id, ok ? { t: 'kept', what: t, id } : { t: 'no', what: t, why: 'Could not add a paw. Each home gets one paw per wish.' });
        }
      }
      return;
    }
    if (t !== 'hello') {
      // Once somebody has come in elsewhere with the same key, this line has nobody on it.
      if (line.room?.people.has(line.id)) {
        if (t === 'chat-show') return chat.show(line.id, (m as { yes?: unknown }).yes);
        if (t === 'chat-report') return chat.report(line.id, (m as { id?: unknown }).id);
        if (t === 'come-here' || t === 'come-go') return cameBy(line, t, (m as { code?: unknown }).code);
        // One household may leave a good deal behind, but not a town's worth, however many beavers it sends in. Digging is gathered up and counted by the town itself.
        if (typeof t === 'string' && LASTS.has(t) && t !== 'isle-earth' && !paced(leaves, t === 'isle-save' ? `isles ${line.address}` : line.address, () => new Allowance(80, 1 / 20)).take(now())) { send(line.id, { t: 'no', what: t, why: 'A lot has been made from where you are. Let the town catch its breath for a minute.' }); return; }
        if (t === 'isle-link' && !paced(leaves, `links ${line.address}`, () => new Allowance(4, 4 / 86_400)).take(now())) { send(line.id, { t: 'no', what: t, why: 'That is enough links from where you are for one day.' }); return; }
        line.room.handle(line.id, message);
      }
      else if (!line.said) send(line.id, { t: 'no', what: 'hello', why: 'Say hello first.' });
      return;
    }
    line.said = true;
    // A "Come to me" link leads to the room its maker is in now, or was in then.
    const asked = (message as { come?: unknown }).come, c = comes.find(asked), maker = c && ledger.present.get(c.by)?.room;
    if (c) m!.room = c.friends ? c.room : maker && !maker.friends && maker.people.size < RULES.people ? maker.id : c.room;
    const inside = !!line.room?.people.has(line.id);
    if (!line.hellos.take(now())) { send(line.id, { t: 'no', what: 'hello', why: 'That was a little quick. Give it a moment and try again.', ...(inside ? {} : { out: 'shut' as const }) }); return; }
    if (!architect.switches.doors) {
      const code = typeof m!.room === 'string' ? m!.room.toUpperCase().replace(/[\s-]/g, '') : '';
      const invited = (invites.get(code) ?? 0) > now() || !!c?.friends;
      if (!invited && !(m!.room === 'new' && line.room?.people.has(line.id))) {
        send(line.id, { t: 'no', what: 'hello', why: 'The town is resting. A friend’s invite will still let you in.', ...(inside ? {} : { out: 'shut' as const }) });
        return;
      }
    }
    if (m!.room === 'new' && line.room && !line.room.friends && architect.switches.pulse) pulse.invited(line.id);
    depart(line);
    const r = seat(m!.room);
    if (!r) { send(line.id, { t: 'no', what: 'hello', why: 'A friend’s room has a code of six letters. That was not one.', out: 'room' }); return; }
    const returning = ledger.find(m!.key)?.keeper.id ?? ledger.visitorTag(m!.key);
    if (!r.friends && returning && (beaverReviews.hidden(returning) || chat.hidden(returning))) {
      send(line.id, { t: 'no', what: 'hello', why: 'The public town is closed to you for a day. A friend’s room is still open.', out: 'shut' });
      return;
    }
    line.room = r;
    if (!r.join(line.id, message)) { depart(line); return; }
    chat.join(r, r.people.get(line.id)!, line.address, (m as { chat?: unknown }).chat !== false);
    line.come = null;
    if (c && c.by !== r.people.get(line.id)!.me.id) {
      // Between two who have hidden each other, the maker counts as gone.
      const me = r.people.get(line.id)!, found = r.person(c.by), o = found && !found.hidden.has(me.me.id) && !me.hidden.has(c.by) ? found : null, at = o && !o.me.place ? o.me.at : c.at;
      line.come = c.code;
      send(line.id, { t: 'come-to', name: o?.me.name ?? c.name, spot: at ? spotOf(...at) : 'town', here: !!o });
    } else if (typeof asked === 'string' && asked && !c) send(line.id, { t: 'no', what: 'come-go', why: 'That link has ended. They work for one day. You are in the open town now, and it is nice here too.' });
  }

  function hidePublic(id: string) {
    const found = ledger.present.get(id), line = found && lines.get(found.client), asleep = found && dozing.get(found.client);
    if (asleep && !asleep.room.friends) asleep.until = 0;
    if (line && line.room && !line.room.friends) {
      depart(line);
      send(line.id, { t: 'no', what: 'hello', why: 'The public town is closed to you for a day. A friend\u2019s room is still open.', out: 'shut' });
    }
  }
  return { ledger, agents, oauth, talk, architect, pulse, chat, comes, beaverReviews, lines, rooms, hear, hidePublic,
    reviewBeaver(id: string, newest: number, hide: boolean): boolean {
      if (!beaverReviews.decide(id, newest, hide)) return false;
      if (hide) hidePublic(id);
      return true;
    },
    admit(address: string, limit = 40): boolean {
      if ((shut.get(address) ?? 0) > now()) return false;
      return lines.size < LINES && paced(knocks, address, () => new Allowance(40, 1)).take(now()) && [...lines.values()].filter(l => l.address === address).length < limit;
    },
    connect(socket: Socket, address: string, origin: string, noTracking = false): Line {
      const line: Line = { id: `c${++nextLine}`, socket, address, origin, room: null, alive: true, allow: new Allowance(150, 40), hellos: new Allowance(5, 0.2), pulse: new Allowance(4, 0.05), noTracking, said: false, come: null, rush: 0 };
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
    disconnect(line: Line) { if (nodsOff(line)) return; depart(line); lines.delete(line.id); },
    /** Somebody naps, so the town keeps its clock running even when no page is open. */
    get napping() { return dozing.size > 0; },
    tick() { chat.tick(); for (const r of rooms.values()) r.tick(); agents.tick(); pulse.tick(); wakeUp(); },
    health() { return { ok: true, people: [...rooms.values()].reduce((n,r) => n + r.people.size, 0), rooms: rooms.size, ring: ledger.world.ring, logs: ledger.world.rim.length, upSeconds: Math.round((now()-started)/1000) }; },
    close() { chat.tick(true); talk.off(); architect.stop(); agents.close(); for (const line of lines.values()) { depart(line); line.socket.close(1001, 'The town is restarting'); } for (const r of rooms.values()) r.close(); pulse.tick(true); ledger.close(now()); }
  };
}
