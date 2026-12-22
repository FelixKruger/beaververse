import { createHmac } from 'node:crypto';
import { ChatWriter, MINUTE } from '../shared/chat.ts';
import type { ChatLine, ChatProblem } from '../shared/chat.ts';
import type { ChatCard } from '../shared/desk.ts';
import { DAY, utcDay } from '../shared/pulse.ts';
import { Allowance, newKey, paced } from '../shared/room.ts';
import type { Here, Room, Store } from '../shared/room.ts';
import type { ToYou } from '../shared/protocol.ts';
import type { TownSwitches } from '../shared/ruling.ts';

interface Entry { line: ChatLine; group: string }
interface Report {
  at: number; reporter: string; home: string; subject: string; group: string;
  sample: ChatLine[]; stamp: string; flagged?: boolean;
}
interface Pause { id: string; groups: string[]; until: number; hide?: boolean }
interface Review { reports: Report[]; pauses: Pause[] }
interface Reader { room: Room; person: Here; group: string; show: boolean; seen: Set<string> }
const ROW = 'chat:review', COUNT = 'chat:today', SALT = 'chat:salt';

/** One town-wide moderation policy. Only the history and delivery lists belong to a room. */
export class TownChat {
  private readonly now: () => number;
  private readonly store: Store;
  private readonly send: (client: string, message: ToYou) => void;
  private readonly switches: TownSwitches;
  private readonly readers = new Map<string, Reader>();
  private readonly history = new Map<Room, Entry[]>();
  private readonly writers = new Map<string, ChatWriter>();
  private readonly pace = new Map<string, Allowance>();
  private review: Review;
  private counts: { day: number; written: number; refused: number };
  private dirty = false;
  private next = 0;
  private salt: string;

  constructor(store: Store, now: () => number, switches: TownSwitches, send: (client: string, message: ToYou) => void) {
    this.now = now; this.store = store; this.switches = switches; this.send = send;
    this.review = JSON.parse(store.privateGet?.(ROW) ?? '{"reports":[],"pauses":[]}');
    this.counts = JSON.parse(store.privateGet?.(COUNT) ?? '{"day":-1}');
    this.salt = store.privateGet?.(SALT) ?? '';
    if (!this.salt) { this.salt = newKey(32); store.privateSet?.(SALT, this.salt); }
    this.tick();
  }

  join(room: Room, person: Here, address: string, show: boolean) {
    const group = createHmac('sha256', this.salt).update(address).digest('hex').slice(0, 32);
    const reader = { room, person, group, show, seen: new Set<string>() };
    this.readers.set(person.client, reader);
    const lines = this.entries(room).map(e => e.line).filter(l => l.at > this.now() - 10 * MINUTE && this.visible(reader, l)).slice(-10);
    for (const l of lines) reader.seen.add(l.id);
    this.send(person.client, { t: 'chat-start', open: this.switches.chat, lines });
  }
  leave(client: string) { this.readers.delete(client); }
  closeRoom(room: Room) { this.history.delete(room); }
  changed() { for (const client of this.readers.keys()) this.send(client, { t: 'chat-open', open: this.switches.chat }); }

  private entries(room: Room) {
    const list = this.history.get(room) ?? [];
    if (list.length && list[0]!.line.at <= this.now() - 20 * MINUTE) {
      this.remove(l => l.at <= this.now() - 20 * MINUTE);
      return this.history.get(room)!;
    }
    return list;
  }
  private visible(r: Reader, l: ChatLine) {
    return !r.person.hidden.has(l.by) && (l.phrase || r.room.friends || r.show || l.by === r.person.me.id);
  }
  show(client: string, yes: unknown) {
    const r = this.readers.get(client);
    if (!r || typeof yes !== 'boolean') return;
    r.show = yes;
    if (!yes) this.send(client, { t: 'chat-remove', ids: this.entries(r.room).filter(e => !this.visible(r, e.line)).map(e => e.line.id) });
  }
  private today() {
    const day = utcDay(this.now());
    if (this.counts.day !== day) this.counts = { day, written: 0, refused: 0 };
    return this.counts;
  }
  private note(client: string, why: ChatProblem, minutes?: number) {
    this.send(client, { t: 'chat-note', why, minutes });
  }

  say(p: Here, raw: unknown, phrase: boolean, peer?: Here) {
    const r = this.readers.get(p.client);
    if (!r || r.person !== p) return;
    const now = this.now(), by = p.me.id, room = r.room;
    let text: string;
    if (phrase) text = String(raw); // Only called with a server-selected phrase.
    else {
      const refuse = (why: ChatProblem, until?: number) => {
        this.today().refused++; this.dirty = true;
        this.note(p.client, why, until ? Math.ceil((until - now) / MINUTE) : undefined);
      };
      if (!this.switches.chat) return refuse('rest');
      if (now - p.joined < 15_000 || !p.stepped) return refuse('wait');
      if (peer && (p.hidden.has(peer.me.id) || peer.hidden.has(by) || (!room.friends && !this.readers.get(peer.client)?.show))) return refuse('pair');
      const writer = this.writers.get(by) ?? new ChatWriter();
      const until = this.review.pauses.reduce((end, q) => q.id === by || q.groups.includes(r.group) ? Math.max(end, q.until) : end, writer.until);
      if (until > now) return refuse('pause', until);
      if (!paced(this.pace, by, () => new Allowance(5, 0.25)).take(now) ||
          !paced(this.pace, r.group, () => new Allowance(15, 1)).take(now)) return refuse('pace');
      this.writers.set(by, writer);
      const checked = writer.check(raw, now);
      if ('why' in checked) return refuse(checked.why, writer.until);
      text = checked.text;
      this.today().written++; this.dirty = true;
      if (peer) {
        const msg = { t: 'said', by, text, from: 'person' } as const;
        this.send(peer.client, msg); this.send(p.client, msg);
        return;
      }
    }
    const line: ChatLine = { id: newKey(12), by, name: p.me.name, at: now, text, ...(phrase ? { phrase: true } : {}) };
    const list = this.entries(room);
    list.push({ line, group: r.group });
    if (list.length > 30) {
      const gone = list.shift()!.line.id;
      for (const other of room.people.values()) {
        if (this.readers.get(other.client)?.seen.delete(gone)) this.send(other.client, { t: 'chat-remove', ids: [gone] });
      }
    }
    this.history.set(room, list);
    const msg = { t: 'said', by, text, from: 'person', line } as const;
    for (const other of room.people.values()) {
      const reader = this.readers.get(other.client);
      if (!reader || !this.visible(reader, line)) continue;
      reader.seen.add(line.id);
      if (reader.seen.size > 30) reader.seen.delete(reader.seen.values().next().value!);
      this.send(other.client, msg);
    }
  }

  report(client: string, id: unknown) {
    const r = this.readers.get(client);
    if (!r || typeof id !== 'string') return;
    const list = this.entries(r.room), i = list.findIndex(e => e.line.id === id), entry = list[i];
    const now = this.now(), reporter = r.person.me.id;
    if (!entry || !r.seen.has(id) || reporter === entry.line.by) return this.note(client, 'missing');
    const subject = entry.line.by;
    r.person.hidden.add(subject);
    this.send(client, { t: 'chat-remove', ids: list.filter(e => e.line.by === subject).map(e => e.line.id) });
    this.expire();
    const { reports } = this.review;
    const prior = reports.filter(q => q.subject === subject && q.at > now - DAY);
    if (prior.some(q => q.home === r.group && q.sample.at(-1)?.id === id)) return this.note(client, 'reported');
    if (!paced(this.pace, 'report:' + r.group, () => new Allowance(4, 1 / 100)).take(now)) return this.note(client, 'reportWait');
    const report: Report = { at: now, reporter, home: r.group, subject, group: entry.group,
      sample: list.slice(Math.max(0, i - 4), i + 1).map(e => e.line), stamp: newKey(12) };
    reports.push(report);
    if (reports.length > 100) reports.shift();
    if (prior.some(q => q.home !== r.group && q.reporter !== reporter)) {
      const flagged = [...prior, report];
      for (const q of flagged) q.flagged = true;
      this.pause(subject, flagged, now + DAY);
      const ids = new Set(flagged.map(q => q.sample.at(-1)!.id));
      this.remove(l => ids.has(l.id));
    }
    this.save();
    this.note(client, 'reported');
  }
  private pause(id: string, reports: Report[], until: number, hide = false) {
    const old = this.review.pauses.find(q => q.id === id);
    const groups = new Set([...(old?.groups ?? []), ...reports.map(q => q.group)]);
    this.review.pauses = this.review.pauses.filter(q => q.id !== id);
    this.review.pauses.push({ id, groups: [...groups], until: Math.max(until, old?.until ?? 0), hide: hide || old?.hide });
  }
  hidden(id: string) { return this.review.pauses.some(q => q.id === id && q.hide && q.until > this.now()); }
  desk() {
    this.expire();
    const { written, refused } = this.today(), cards = new Map<string, ChatCard>();
    for (const q of this.review.reports) if (q.flagged) {
      const card = cards.get(q.subject) ?? { id: q.subject, stamp: q.stamp, samples: [] };
      card.stamp = q.stamp;
      if (!card.samples.some(s => s.at(-1)?.id === q.sample.at(-1)?.id)) card.samples.push(q.sample);
      cards.set(q.subject, card);
    }
    return { written, refused, cards: [...cards.values()] };
  }
  decide(stamp: string, action: 'allow' | 'week' | 'hide') {
    const card = this.desk().cards.find(c => c.stamp === stamp);
    if (!card) return null;
    const id = card.id, reports = this.review.reports.filter(q => q.subject === id);
    this.review.reports = this.review.reports.filter(q => q.subject !== id);
    this.review.pauses = this.review.pauses.filter(q => q.id !== id);
    if (action !== 'allow') this.pause(id, reports, this.now() + (action === 'week' ? 7 : 1) * DAY, action === 'hide');
    else this.writers.delete(id);
    this.save();
    return id;
  }
  private remove(matches: (l: ChatLine) => boolean) {
    for (const [room, list] of this.history) {
      const ids = list.filter(e => matches(e.line)).map(e => e.line.id);
      if (!ids.length) continue;
      this.history.set(room, list.filter(e => !matches(e.line)));
      for (const p of room.people.values()) {
        const seen = this.readers.get(p.client)?.seen;
        const delivered = ids.filter(id => seen?.delete(id));
        if (delivered.length) this.send(p.client, { t: 'chat-remove', ids: delivered });
      }
    }
  }
  forget(id: string) {
    this.writers.delete(id); this.pace.delete(id);
    this.remove(l => l.by === id);
    this.review.reports = this.review.reports.filter(q => q.subject !== id && q.reporter !== id);
    for (const q of this.review.reports) q.sample = q.sample.filter(l => l.by !== id);
    for (const q of this.review.pauses) if (q.id === id) q.id = '';
    this.save();
  }
  private save() { this.store.privateSet?.(ROW, JSON.stringify(this.review)); }
  private expire() {
    const now = this.now(), { reports, pauses } = this.review;
    if (this.reviewExpiry() > now) return;
    this.review = { reports: reports.filter(q => q.at > now - 14 * DAY), pauses: pauses.filter(q => q.until > now) };
    this.save();
  }
  nextAlarm() {
    return Math.min(this.reviewExpiry(), ...[...this.history.values()].map(list => (list[0]?.line.at ?? Infinity) + 20 * MINUTE));
  }
  private reviewExpiry() {
    return Math.min((this.review.reports[0]?.at ?? Infinity) + 14 * DAY, ...this.review.pauses.map(q => q.until));
  }
  tick(force = false) {
    const now = this.now();
    if (!force && now < this.next) return;
    this.next = now + 1000;
    this.expire();
    this.remove(l => l.at <= now - 20 * MINUTE);
    for (const [id, w] of this.writers) if (w.last <= now - 10 * MINUTE) this.writers.delete(id);
    if (this.dirty) { this.store.privateSet?.(COUNT, JSON.stringify(this.counts)); this.dirty = false; }
  }
}
