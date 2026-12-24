import { createHash, timingSafeEqual } from 'node:crypto';
import { Allowance, newKey, offLake, onLake, pieceById, RULES } from '../shared/room.ts';
import type { Store } from '../shared/room.ts';
import { effect, quietDay, utcDay } from '../shared/pulse.ts';
import type { Step } from '../shared/pulse.ts';
import { PAWS_TO_BUILD, REASONS } from '../shared/ruling.ts';
import { openWish } from '../shared/town-decisions.ts';
import { brought, makersOf, wanted } from '../shared/together.ts';
import type { DeskCard, DeskDecision, DeskState } from '../shared/desk.ts';
import { hasBadWords, hasLink, readLine } from '../shared/words.ts';
import type { liveTown } from './live.ts';
import { isNightPiece } from './architect.ts';
import { builtFor, nightStanding, nightWaiting, placeAtNight } from './night-desk.ts';

const COOKIE = '__Host-nearly-desk', SESSION_ROW = 'desk:sessions', MAX_AGE = 30 * 86400;
const hash = (s: string) => createHash('sha256').update(s).digest();
const reply = (body: unknown, status = 200, headers?: HeadersInit) => new Response(JSON.stringify(body), {
  status, headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...headers },
});
const refused = () => reply({ why: 'Owner only.' }, 401);
const onlyOrigin = (r: Request) => r.headers.get('Origin') === new URL(r.url).origin;
export const deskPath = (path: string): boolean => path.startsWith('/desk/api/') || path === '/owner';

/** The input is read once, with a total size and time bound. */
async function body(r: Request, limit = 4096): Promise<Record<string, unknown> | null> {
  const reader = r.body?.getReader();
  if (!reader) return null;
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const timeout = new Promise<never>((_, reject) => { timer = setTimeout(() => reject(new Error('Body timeout')), 7000); });
    const decoder = new TextDecoder('utf-8', { fatal: true });
    let bytes = 0, text = '';
    while (true) {
      const part = await Promise.race([reader.read(), timeout]);
      if (part.done) break;
      if ((bytes += part.value.byteLength) > limit) return null;
      text += decoder.decode(part.value, { stream: true });
    }
    const value: unknown = JSON.parse(text + decoder.decode());
    return value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : null;
  } catch { return null; }
  finally { clearTimeout(timer); void reader.cancel().catch(() => {}); }
}

type Town = ReturnType<typeof liveTown>;
export class Desk {
  private readonly town: Town;
  private readonly store: Store;
  private readonly key: Buffer | null;
  private readonly now: () => number;
  private readonly groups = new Map<string, Allowance>();
  private readonly total = new Allowance(80, 2);
  private readonly restore?: (time: number) => Promise<Response>;
  private sessions: Record<string, number>;
  constructor(town: Town, store: Store, key?: string, now = Date.now, restore?: (time: number) => Promise<Response>) {
    this.town = town; this.store = store; this.now = now; this.restore = restore;
    this.key = key && key.length >= 24 ? hash(key) : null;
    this.sessions = JSON.parse(store.privateGet?.(SESSION_ROW) ?? '{}');
  }
  private sessionId(token: string): string { return hash(`${this.key?.toString('hex')}:${token}`).toString('hex'); }
  private matches(key: unknown): boolean { return !!this.key && typeof key === 'string' && key.length <= 1024 && timingSafeEqual(hash(key), this.key); }
  private signedIn(r: Request): boolean {
    const token = r.headers.get('Cookie')?.match(/(?:^|;\s*)__Host-nearly-desk=([A-Za-z0-9_-]{43})(?:;|$)/)?.[1];
    return !!this.key && !!token && (this.sessions[this.sessionId(token)] ?? 0) > this.now();
  }
  private saveSessions(sessions: Record<string, number>): void {
    this.store.privateSet?.(SESSION_ROW, JSON.stringify(sessions));
    this.sessions = sessions;
  }
  private async miss(address: string): Promise<Response> {
    let perGroup = this.groups.get(address);
    if (!perGroup) {
      if (this.groups.size >= 5000) this.groups.delete(this.groups.keys().next().value!);
      this.groups.set(address, perGroup = new Allowance(6, 0.15));
    }
    const now = this.now();
    // Even after repeated misses the correct key is checked and can sign in.
    if (!perGroup.take(now) || !this.total.take(now)) return reply({ why: 'Give it a moment before trying again.' }, 429, { 'Retry-After': '8' });
    await new Promise(resolve => setTimeout(resolve, 200));
    return refused();
  }
  async handle(r: Request, address: string): Promise<Response> {
    const url = new URL(r.url), path = url.pathname, key = r.headers.get('Authorization')?.match(/^Bearer (.+)$/)?.[1];
    if (!this.key) return path === '/owner' ? refused() : reply({ why: 'Set OWNER_KEY to a key of at least 24 characters on the town server.', setup: true }, 503);
    if (url.protocol !== 'https:' && !['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname)) return reply({ why: 'Use the secure town address.' }, 403);
    if (r.method !== 'GET' && (r.method !== 'POST' || !onlyOrigin(r))) return reply({ why: 'Use the town’s own page.' }, 403);
    if (path === '/desk/api/sign-in') {
      if (r.method !== 'POST') return refused();
      const input = await body(r, 2048);
      if (!this.matches(input?.key)) return this.miss(address);
      const token = newKey(32), now = this.now();
      const sessions = Object.fromEntries(Object.entries(this.sessions).filter(([, exp]) => exp > now).sort((a, b) => b[1] - a[1]).slice(0, 31));
      sessions[this.sessionId(token)] = now + MAX_AGE * 1000;
      this.saveSessions(sessions);
      return reply({ ok: true }, 200, { 'Set-Cookie': `${COOKIE}=${token}; HttpOnly; Secure; SameSite=Strict; Path=/; Max-Age=${MAX_AGE}` });
    }
    // Night clients and the existing owner command use a bearer. All human desk writes use a session.
    if (path === '/owner' || path === '/desk/api/night') {
      if (!this.matches(key)) return key ? this.miss(address) : refused();
      return path === '/owner' ? this.legacy(r) : this.night(r);
    }
    if (!this.signedIn(r)) return refused();
    if (r.method === 'GET') {
      if (path === '/desk/api/state') return reply(this.state());
      if (path === '/desk/api/history') return reply(this.history(url.searchParams.get('before')));
      return reply({ why: 'There is nothing here.' }, 404);
    }
    const input = await body(r);
    // A sign-out request can arrive while another request is still reading its body.
    if (!this.signedIn(r)) return refused();
    if (!input) return reply({ why: 'Send a small JSON note.' }, 400);
    const { architect, pulse } = this.town;
    if (path === '/desk/api/sign-out') {
      this.saveSessions({});
      return reply({ ok: true }, 200, { 'Set-Cookie': `${COOKIE}=; HttpOnly; Secure; SameSite=Strict; Path=/; Max-Age=0` });
    }
    if (path === '/desk/api/switch' && typeof input.key === 'string' && Object.hasOwn(architect.switches, input.key) && typeof input.yes === 'boolean') {
      architect.setSwitch(input.key as keyof typeof architect.switches, input.yes);
      if (input.key === 'chat') this.town.chat.changed();
      if (!architect.switches.pulse) pulse.pause();
      return reply(this.state());
    }
    if (path === '/desk/api/answer' && (input.target === 'wish' || input.target === 'piece') && typeof input.id === 'string' && typeof input.stamp === 'string' && (input.choice === 'yes' || input.choice === 'no')) {
      const decision = architect.owner(input.target, input.id, input.choice, input.stamp);
      return decision ? reply({ desk: this.state(), undo: decision.stamp }) : reply({ why: 'That card changed, or needs safer words first.' }, 409);
    }
    if (path === '/desk/api/together' && typeof input.theme === 'string') return architect.ownerTurnsTo(input.theme) ? reply(this.state()) : reply({ why: 'The town is on that one already.' }, 409);
    if (path === '/desk/api/home' && typeof input.id === 'string' && typeof input.rev === 'number' && typeof input.show === 'boolean') {
      const homes = this.town.ledger.homes;
      return homes.own(input.id)?.rev === input.rev && homes.rule(input.id, input.show, this.now()) ? reply(this.state()) : reply({ why: 'That home changed. Look again before deciding.' }, 409);
    }
    if (path === '/desk/api/isle' && typeof input.id === 'string' && typeof input.show === 'boolean') return this.isle(input.id, input.show) ? reply(this.state()) : reply({ why: 'That island is not on the lake any more.' }, 409);
    if (path === '/desk/api/chat' && typeof input.stamp === 'string' && (input.action === 'allow' || input.action === 'hide' || input.action === 'week')) {
      const id = this.town.chat.decide(input.stamp, input.action);
      if (!id) return reply({ why: 'That report has moved on.' }, 409);
      if (input.action === 'hide') this.town.hidePublic(id);
      return reply(this.state());
    }
    if (path === '/desk/api/report' && typeof input.id === 'string' && typeof input.newest === 'number' && typeof input.hide === 'boolean') {
      return this.town.reviewBeaver(input.id, input.newest, input.hide) ? reply(this.state()) : reply({ why: 'That report has moved on.' }, 409);
    }
    if ((path === '/desk/api/undo' || path === '/desk/api/take-back') && typeof input.stamp === 'string') {
      return architect.undo(input.stamp, path.endsWith('/undo')) ? reply(this.state()) : reply({ why: 'That decision has moved on.' }, 409);
    }
    return reply({ why: 'There is nothing here.' }, 404);
  }
  /** Take an island or a link off the lake, or put it back. Its maker keeps it either way. */
  private isle(id: string, show: boolean): boolean {
    const { ledger } = this.town;
    if (!onLake(ledger.world).some(i => i.id === id)) return false;
    ledger.record({ k: 'review', at: this.now(), id, ok: show });
    return true;
  }
  private state(): DeskState {
    const { architect, ledger, pulse, rooms } = this.town, w = ledger.world, now = this.now();
    const waiting: DeskCard[] = [], up = nightStanding(ledger);
    let waitingCount = 0;
    const latest = new Map(w.rulings.map(r => [`${r.target}:${r.id}`, r]));
    const maker = (by: string) => w.people[by]?.chosen ? w.people[by]!.name : 'A town builder';
    for (const p of Object.values(w.pieces).flat()) {
      if (p.room !== null || w.verdicts[p.id] === 'undone') continue;
      if (architect.isThinking(p.id)) continue;
      const last = latest.get(`piece:${p.id}`), restored = last?.choice === 'restore';
      if (last?.choice === 'ask' || (p.state === 'waiting' && (restored || !last))) {
        waitingCount++;
        if (!waiting.length) waiting.push({ id: p.id, target: 'piece', title: p.thing.name, maker: maker(p.by), because: last?.because ?? REASONS.look, stamp: last?.stamp ?? '', spot: p.spot, thing: p.thing });
      }
    }
    for (const q of w.wishes) {
      if (!q.offered || q.room !== null || q.sharing) continue;
      const last = latest.get(`wish:${q.id}`);
      waitingCount++;
      if (!waiting.length) waiting.push({ id: q.id, target: 'wish', title: q.text, maker: maker(q.by), because: last?.because ?? REASONS.sharing, stamp: last?.stamp ?? '' });
    }
    const lake = onLake(w).map(i => ({ id: i.id, name: i.name, maker: maker(i.by), hidden: offLake(w, i.id), reported: (w.reports[i.id]?.length ?? 0) >= RULES.reports, at: i.at }))
      .sort((a, b) => Number(b.reported) - Number(a.reported) || b.at - a.at).slice(0, 120).map(({ at: _, ...i }) => i);
    const making = w.together, got = brought(w);
    return {
      lake,
      homes: ledger.homes.review(now).slice(0, 60).map(({ plot, reports }) => ({ id: plot.owner, name: plot.name, rev: plot.rev, reports, floors: ledger.homes.fact(plot.owner, now)?.floors ?? [] })),
      together: making && { theme: making.theme, have: got.length, makers: makersOf(got), because: making.because, owner: making.who === 'owner', finished: w.finished.slice(-12).reverse().map(({ theme, makers, at }) => ({ theme, makers, at })), wanted: Object.fromEntries(wanted(w)) },
      here: [...rooms.values()].filter(r => !r.friends).reduce((n, r) => n + r.people.size, 0),
      day: pulse.totals.days[utcDay(now)] ?? quietDay(), switches: { ...architect.switches }, waiting, waitingCount, standing: up.length, reports: this.town.beaverReviews.waiting(), chat: this.town.chat.desk(),
      ...this.history(null),
      wishes: w.wishes.filter(q => q.state === 'waiting' && q.room === null).reverse().map(q => ({
        text: q.text, paws: q.votes?.length ?? 0, small: q.sharing === 'small', priority: q.sharing === 'small' && (q.votes?.length ?? 0) >= PAWS_TO_BUILD, ...(openWish(q) ? {} : { own: true }),
      })).sort((a, b) => b.paws - a.paws).slice(0, 100),
      words: Object.entries(pulse.totals.words).sort((a, b) => b[1] - a[1]),
    };
  }
  private history(before: string | null): { decisions: DeskDecision[]; historyBefore: string | null } {
    const { architect, ledger, pulse } = this.town, w = ledger.world, now = this.now();
    const end = before ? w.rulings.findLastIndex(r => r.stamp === before) : w.rulings.length;
    const decisions: DeskDecision[] = [];
    let i = end - 1;
    for (; i >= 0 && decisions.length < 40; i--) {
      const r = w.rulings[i]!;
      if (r.choice === 'ask') continue;
      const piece = r.target === 'piece' ? pieceById(w, r.id) : null;
      const wish = r.target === 'piece' ? null : w.wishes.find(q => q.id === r.id);
      const title = piece?.thing.name ?? wish?.text ?? '';
      if (!title) continue;
      const step: Step = r.target === 'piece' ? (r.reason === 'built' ? 'hung-wish' : 'made-thing') : 'hung-wish';
      const reversible = r.who === 'architect' && r.choice !== 'restore' && r.target !== 'priority' && architect.latest(r.target, r.id) === r && w.verdicts[r.id] !== 'undone';
      decisions.push({ ruling: r, title, reversible, step, result: effect(pulse.totals.days, r.at, step, now) });
    }
    return { decisions, historyBefore: i >= 0 ? w.rulings[i + 1]!.stamp : null };
  }
  private async night(r: Request): Promise<Response> {
    const { ledger, architect } = this.town;
    if (r.method === 'GET') return reply({ waiting: nightWaiting(ledger), standing: nightStanding(ledger).map(({ id, spot, thing }) => ({ id, spot, thing })) });
    const m = await body(r, 24_000);
    if (!m || typeof m.id !== 'string') return reply({ why: 'Send a night shift action.' }, 400);
    const at = this.now();
    if (m.action === 'place' && typeof m.spot === 'string') {
      const id = placeAtNight(ledger, m.spot, m.thing, m.id, at, true);
      return id ? reply({ id }) : reply({ why: 'The spot or wish is no longer ready, or the thing does not fit.' }, 409);
    }
    if (m.action === 'back') {
      const p = pieceById(ledger.world, m.id), ruling = architect.latest('piece', m.id);
      return reply({ took: isNightPiece(p) && !!ruling && !!architect.undo(ruling.stamp, false) });
    }
    if (m.action === 'settle' && (m.state === 'building' || m.state === 'built' || m.state === 'waiting' || m.state === 'not-this-time')) {
      const w = ledger.world.wishes.find(q => q.id === m.id && q.room === null && q.offered && q.sharing === 'small');
      const note = readLine(m.note, 220);
      if (!w || (m.state === 'built' && !builtFor(ledger, m.id))) return reply({ why: 'That wish is no longer ready.' }, 409);
      if (w.state !== m.state) ledger.record({ k: 'wish-is', at, id: m.id, state: m.state, by: 'night', ...(note && !hasBadWords(note) && !hasLink(note) ? { note } : {}) });
      return reply({ ok: true });
    }
    return reply({ why: 'That night shift action is unknown.' }, 400);
  }
  private async legacy(r: Request): Promise<Response> {
    const { ledger, architect } = this.town;
    if (r.method === 'GET') return reply([...Object.values(ledger.world.pieces).flat().filter(p => p.room === null), ...onLake(ledger.world).map(i => ({ ...i, island: true, hidden: offLake(ledger.world, i.id) }))]);
    const m = await body(r);
    if (m?.action === 'restore' && this.restore && typeof m.time === 'string') return this.restore(Date.parse(m.time));
    if (typeof m?.id !== 'string' || !['ok', 'hide', 'back'].includes(String(m.action))) return reply({ why: 'Use hide, ok or back with the id of a piece or an island.' }, 400);
    if (m.action !== 'back' && this.isle(m.id, m.action === 'ok')) return reply({ ok: true });
    const decided = m.action === 'back' ? architect.bringBack(m.id) : architect.owner('piece', m.id, m.action === 'hide' ? 'no' : 'yes');
    return decided ? reply({ ok: true }) : reply({ why: 'That piece is unavailable.' }, 409);
  }
}
