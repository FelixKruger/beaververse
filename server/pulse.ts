import {
  PULSE_MINUTE, RECENT_DAYS, RECENT_LIMIT, minuteBand, quietDay, quietPulse, readPulse, square, utcDay,
} from '../shared/pulse.ts';
import type { PulseTotals, RecentVisit, Step } from '../shared/pulse.ts';
import { Allowance } from '../shared/room.ts';
import type { Store } from '../shared/room.ts';

export const PULSE_ROW = 'pulse:v1';
const INACTIVE = 90_000, MAX_LIVE = 12000, MAX_DAY_BATCHES = 240_000;
interface Visit {
  day: number; born: number; line: string; last: number; steps: Set<Step>; words: Set<string>;
  together: boolean; end: boolean; recent?: RecentVisit;
}
interface Place { room: string; at: [number, number, number] | null }

export class Pulse {
  readonly totals: PulseTotals;
  private readonly visits = new Map<string, Visit>();
  private readonly lines = new Map<string, string>();
  private readonly crowds = new Map<string, Set<Visit>>();
  private readonly groups = new Map<string, Allowance>();
  private readonly candidates = new Map<string, Set<string>>();
  private readonly dirtyDays = new Set<number>();
  private readonly months: Set<string>;
  private dirty = false;
  private wrote = -Infinity;
  private nextSweep = -Infinity;
  private budgetDay: number;
  private batches: number;
  private readonly store: Store;
  private readonly now: () => number;

  constructor(store: Store, now = Date.now) {
    this.store = store; this.now = now;
    const raw = store.privateGet?.(PULSE_ROW);
    const saved = raw ? JSON.parse(raw) as { recent: RecentVisit[]; words: PulseTotals['words']; months: string[]; day: number; batches: number; wrote: number } : null;
    this.totals = quietPulse();
    this.months = new Set(saved?.months ?? []);
    if (saved) { this.totals.recent = saved.recent; this.totals.words = saved.words; }
    for (const month of this.months) Object.assign(this.totals.days, JSON.parse(store.privateGet?.(`pulse:month:${month}`) ?? '{}'));
    this.wrote = saved?.wrote ?? -Infinity;
    this.budgetDay = utcDay(now());
    this.batches = saved?.day === this.budgetDay ? saved.batches : 0;
    this.sweep(now());
  }

  hear(line: string, group: string, raw: unknown, place: Place): void {
    const m = readPulse(raw);
    if (!m) return;
    const now = this.now(), today = utcDay(now);
    if (today !== this.budgetDay) { this.budgetDay = today; this.batches = 0; this.candidates.clear(); }
    if (this.batches >= MAX_DAY_BATCHES) return;
    let allowance = this.groups.get(group);
    if (!allowance) {
      if (this.groups.size >= MAX_LIVE) this.groups.delete(this.groups.keys().next().value!);
      this.groups.set(group, allowance = new Allowance(80, 2));
    }
    if (!allowance.take(now)) return;
    const previous = this.lines.get(line);
    if (previous && previous !== m.visit) return;
    let visit = this.visits.get(m.visit);
    if (visit?.end || (visit && visit.line !== line && this.lines.has(visit.line))) return;
    if (!visit) {
      if (this.visits.size >= MAX_LIVE) return;
      const born = now - m.age * 1000, day = utcDay(born), daily = this.totals.days[day] ??= quietDay();
      if (m.start) { daily.visits++; daily.phones += +m.phone; daily.returning += +m.returning; }
      visit = { day, born, line, last: now, steps: new Set(m.start ? [] : ['came']), words: new Set(), together: false, end: false };
      if (m.start) {
        visit.recent = { day, steps: [] };
        if (this.totals.recent.length === RECENT_LIMIT) this.totals.recent.shift();
        this.totals.recent.push(visit.recent);
        this.dirty = true;
      }
      this.visits.set(m.visit, visit);
    }
    this.lines.set(line, m.visit);
    visit.line = line; visit.last = now;
    this.batches++; this.dirty = true;
    this.dirtyDays.add(visit.day);
    const daily = this.totals.days[visit.day]!;
    for (const [step, seconds] of m.steps) {
      if (step === 'left' || visit.steps.has(step)) continue;
      this.step(visit, step, seconds);
    }
    const cell = place.at ? square(place.at[0], place.at[2]) : null;
    if (cell) {
      if (m.end) daily.left[cell] = (daily.left[cell] ?? 0) + 1;
      else if (!m.hidden) daily.stood[cell] = (daily.stood[cell] ?? 0) + 1;
    }
    for (const word of m.words) {
      if (visit.words.has(word)) continue;
      visit.words.add(word);
      if (Object.hasOwn(this.totals.words, word)) { this.totals.words[word]!++; continue; }
      const votes = this.candidates.get(word) ?? new Set<string>();
      votes.add(m.visit);
      if (votes.size === 3) { this.totals.words[word] = 3; this.candidates.delete(word); }
      else this.candidates.set(word, votes);
    }
    this.out(visit);
    if (m.end) {
      visit.end = true; daily.minutes[minuteBand(m.age)]++; this.step(visit, 'left', m.age);
    } else if (!m.hidden) {
      let crowd = this.crowds.get(place.room);
      if (!crowd) this.crowds.set(place.room, crowd = new Set());
      if (crowd.size === 1) this.together(crowd.values().next().value!);
      if (crowd.size) this.together(visit);
      crowd.add(visit);
      const on = this.totals.days[today] ??= quietDay();
      on.peak = Math.max(on.peak, crowd.size);
      this.dirtyDays.add(today);
    }
  }

  private together(visit: Visit): void {
    if (visit.together) return;
    visit.together = true;
    this.totals.days[visit.day]!.together++;
    this.dirtyDays.add(visit.day);
  }
  private step(visit: Visit, step: Step, seconds: number): void {
    visit.steps.add(step);
    const counts = this.totals.days[visit.day]!.steps;
    counts[step] = (counts[step] ?? 0) + 1;
    visit.recent?.steps.push([step, seconds]);
  }
  invited(line: string): void {
    const id = this.lines.get(line), visit = id ? this.visits.get(id) : undefined;
    if (!visit || visit.end || visit.steps.has('invited-friend')) return;
    this.step(visit, 'invited-friend', Math.min(86400, Math.floor((this.now() - visit.born) / 1000)));
    this.dirtyDays.add(visit.day); this.dirty = true;
  }
  private out(visit: Visit): void {
    for (const [room, crowd] of this.crowds) if (crowd.delete(visit) && !crowd.size) this.crowds.delete(room);
  }
  depart(line: string): void {
    const id = this.lines.get(line);
    if (id) { const visit = this.visits.get(id); if (visit) this.out(visit); this.lines.delete(line); }
  }
  pause(): void {
    this.crowds.clear(); this.groups.clear(); this.visits.clear(); this.lines.clear(); this.candidates.clear();
  }
  private sweep(now: number): void {
    for (const [id, visit] of this.visits) {
      if (now - visit.last <= INACTIVE) continue;
      this.out(visit);
      if (this.lines.get(visit.line) === id) this.lines.delete(visit.line);
      this.visits.delete(id);
    }
    const first = utcDay(now) - RECENT_DAYS + 1;
    const recent = this.totals.recent.filter(v => v.day >= first);
    if (recent.length !== this.totals.recent.length) { this.totals.recent = recent; this.dirty = true; }
  }
  tick(force = false): void {
    const now = this.now();
    if (force || now >= this.nextSweep) { this.sweep(now); this.nextSweep = now + PULSE_MINUTE; }
    if (!this.dirty || (!force && now - this.wrote < PULSE_MINUTE)) return;
    const monthOf = (day: number) => new Date(day * 86_400_000).toISOString().slice(0, 7);
    const updated = [...new Set([...this.dirtyDays].map(monthOf))];
    const rows: [string, string][] = updated.map(month => {
      this.months.add(month);
      return [`pulse:month:${month}`, JSON.stringify(Object.fromEntries(Object.entries(this.totals.days).filter(([day]) => monthOf(Number(day)) === month)))];
    });
    rows.push([PULSE_ROW, JSON.stringify({ recent: this.totals.recent, words: this.totals.words, months: [...this.months], day: this.budgetDay, batches: this.batches, wrote: now })]);
    if (this.store.privateBatch) this.store.privateBatch(rows);
    else for (const [key, value] of rows) this.store.privateSet?.(key, value);
    this.dirtyDays.clear();
    this.wrote = now; this.dirty = false;
  }
  /** Cloudflare can put an empty room to sleep between the write and the expiry pass. */
  nextAlarm(): number | null {
    if (this.dirty) return Math.max(this.now(), this.wrote + PULSE_MINUTE);
    const first = this.totals.recent.reduce((min, v) => Math.min(min, v.day), Infinity);
    return Number.isFinite(first) ? (first + RECENT_DAYS) * 86_400_000 : null;
  }
}
