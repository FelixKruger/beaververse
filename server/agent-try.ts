// Plays slaps on the real ring, or an imagined one, without anybody hearing it.
import { AGENT, fields, near, noteName, refuse, whole, within } from './agent-kit.ts';
import type { Fields } from './agent-kit.ts';
import { LOG_HELP } from './agent-suggest.ts';
import { readLog } from '../shared/log.ts';
import type { LogShape } from '../shared/log.ts';
import { CROSS, POND, PondSim, SLOTS, inPond, other, rippleBeat, slotBeat } from '../shared/pond.ts';
import type { Stump, Wave } from '../shared/pond.ts';
import type { Room } from '../shared/room.ts';

export function dryRun(room: Room, owner: string, body: Fields): unknown {
  const logs = new Map<number, LogShape>(), slotOf = (v: unknown) => whole(v, 0, SLOTS - 1) ?? refuse(400, `"slot" is 0 to ${SLOTS - 1}.`), logOf = (v: unknown) => readLog(v) ?? refuse(400, LOG_HELP);
  let mayPlace: string | true | undefined;
  if (body.layout !== undefined) {
    if (!Array.isArray(body.layout) || body.layout.length > SLOTS) refuse(400, `"layout" is up to ${SLOTS} of {"slot", "log"}.`);
    for (const q of (body.layout as unknown[]).map(fields)) logs.set(slotOf(q.slot), logOf(q.log));
  } else {
    for (const l of room.ledger.world.rim) logs.set(l.slot, l.log);
    if (body.slot !== undefined || body.log !== undefined) { const slot = slotOf(body.slot); mayPlace = room.logRule(owner, slot) ?? true; logs.set(slot, logOf(body.log)); }
  }
  const raw = body.slaps === undefined ? [{ stump: 'A', beat: 0 }] : Array.isArray(body.slaps) && body.slaps.length && body.slaps.length <= AGENT.beats ? body.slaps : refuse(400, `"slaps" is 1 to ${AGENT.beats} of {"stump": "A" or "B", "beat": 0 to ${AGENT.ahead}} or {"x", "z", "beat"}.`);
  const slaps = raw.map(fields).map((q, i) => {
    const beat = within(q.beat, 0, AGENT.ahead), hold = q.hold === undefined ? 0.9 : within(q.hold, 0, 10), x = within(q.x, -POND.b, POND.b), z = within(q.z, -POND.a, POND.a), stump = q.stump === 'A' || q.stump === 'B' ? (q.stump as Stump) : null;
    if (beat === null || hold === null || (!stump && (x === null || z === null || !inPond(x, z)))) return refuse(400, `Slap ${i + 1} should be {"stump": "A" or "B", "beat": 0 to ${AGENT.ahead}}, or {"x", "z", "beat"} somewhere in the water.`);
    return { beat, hold, stump, x: x ?? 0, z: z ?? 0 };
  }).sort((a, b) => a.beat - b.beat);

  const sim = new PondSim(), notes = new Map<number, { slot: number; note: string }[]>(), arrivals: unknown[] = [];
  sim.logs = logs.size;
  const ring = (beat: number, slot: number) => { const log = logs.get(slot), at = near(beat, 100); if (log) notes.set(at, [...(notes.get(at) ?? []), { slot, note: noteName(log) }]); };
  const sound = (w: Wave) => { for (const slot of logs.keys()) ring(w.at + slotBeat(slot, w.from), slot); };
  const end = slaps.at(-1)!.beat + CROSS * 6;
  for (let t = slaps[0]!.beat, next = 0; t <= end; t += 0.25) {
    for (; next < slaps.length && slaps[next]!.beat <= t; next++) {
      const s = slaps[next]!;
      if (s.stump) { const wave = sim.slap({ by: 'dry', stump: s.stump, beat: s.beat, hold: s.hold, off: 0 }); if (wave) sound(wave); }
      else { const r = sim.splash('dry', s.x, s.z, s.beat, 1); for (const slot of logs.keys()) { const after = rippleBeat(r, slot); if (after !== null) ring(r.at + after, slot); } }
    }
    for (const a of sim.step(t)) { arrivals.push({ beat: a.wave.at + CROSS, stump: other(a.wave.from), result: a.result, metresUp: near(a.height), strength: near(a.wave.q, 100) }); if (a.next) sound(a.next); }
  }
  return { ...(mayPlace === undefined ? {} : { yourPersonMayPlaceIt: mayPlace }), logs: logs.size, sounds: [...notes].sort((a, b) => a[0] - b[0]).map(([beat, together]) => ({ beat, together })), arrivals, note: 'Nobody heard this. Beats count from 0.' };
}
