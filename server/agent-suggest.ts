// Suggesting, and asking beforehand whether a suggestion would do. Both go through judge(), so a "fine" from the check is a promise the offer keeps.
import { DO, fields, refuse, whole } from './agent-kit.ts';
import type { Fields } from './agent-kit.ts';
import type { AgentTool, Visit } from './agent-tools.ts';
import { MENDED } from '../src/ui/agent-words.ts';
import { gate, spotCalled } from '../shared/gates.ts';
import { ISLE_BYTES, tooBusy } from '../shared/isle.ts';
import type { Isle, Placed } from '../shared/isle.ts';
import { RINGS, WOODS, readLog } from '../shared/log.ts';
import { mend } from '../shared/mend.ts';
import { SPOTS } from '../shared/plan.ts';
import { SLOTS } from '../shared/pond.ts';
import type { Offer, ToRoom } from '../shared/protocol.ts';
import { PLONK, newId, ownIsles, tooBig } from '../shared/room.ts';
import type { Ledger, Piece } from '../shared/room.ts';
import { SUGGESTS, layOver } from '../shared/suggest.ts';
import { readThing } from '../shared/thing.ts';
import type { Thing } from '../shared/thing.ts';
import { readLine } from '../shared/words.ts';

export type Fate = 'waiting' | 'accepted' | 'declined' | 'refused' | 'replaced' | 'made room';
export interface Offered { offer: Offer; at: number; state: Fate; why?: string; from?: string; wish?: string; /** What it became, once kept. */ piece?: string }
interface Judged { offer: Omit<Offer, 'id' | 'why'>; from?: string; wish?: string; /** Why the town would look at it before everybody sees it. */ doubts: string[] }

export const LOG_HELP = `A log is {"v": 1, "cut": [${RINGS} numbers, 20 thin to 100 whole], "wood": 0 to ${WOODS.length - 1}}. Thin the middle and it sings lower, thin near the ends and it sings higher.`;

/** What somebody means to suggest, read and held against every rule. Refuses with a reason, or says what it would be. */
function judge(v: Visit, body: Fields): Judged {
  const room = v.room(), { what } = body, { owner } = v;
  if (what === 'log') {
    const slot = whole(body.slot, 0, SLOTS - 1) ?? refuse(400, `"slot" is a gap in the ring, 0 to ${SLOTS - 1}.`), log = readLog(body.log) ?? refuse(400, LOG_HELP), no = room.logRule(owner, slot);
    if (no) refuse(409, no);
    return { offer: { what, slot, log }, doubts: [] };
  }
  if (what === 'thing' || what === 'hat') {
    const read = readThing(body.thing);
    if (!read.ok) return refuse(400, read.why);
    if (read.thing.kind !== what) refuse(400, `Its "kind" should be "${what}" too.`);
    const spot = what === 'hat' ? PLONK : SPOTS.find((s) => s.id === body.spot)?.id ?? refuse(400, `"spot" is one of: ${SPOTS.map((s) => s.id).join(', ')}.`);
    const big = tooBig(read.thing, spot), standing = room.standing(spot, owner);
    if (big) refuse(400, big);
    if (what === 'thing' && standing && body.from !== standing.id) refuse(409, `Something stands there: "${standing.id}". Look at it with ${DO.read}, and give "from": "${standing.id}" if you mean to carry on with it. Or choose an empty spot.`);
    if (body.wish !== undefined && !v.agents.holdsWish(owner, String(body.wish))) refuse(409, 'Take that wish first, so nobody else is building it too.');
    // Friends see each other's things at once. In the open town plain code looks first, and whatever it stumbles over waits for a person.
    const doubts = room.friends ? [] : gate(read.thing, spotCalled(spot), []).why;
    return { offer: { what, thing: read.thing, ...(what === 'thing' ? { spot } : {}) }, ...(standing ? { from: standing.id } : {}), ...(body.wish !== undefined ? { wish: String(body.wish) } : {}), doubts };
  }
  if (what === 'isle') return { offer: islandIdea(v, body), doubts: [] };
  return refuse(400, '"what" is "log", "thing", "hat" or "isle".');
}

function islandIdea(v: Visit, body: Fields): Omit<Offer, 'id' | 'why'> {
  const stand = v.stand(), own = ownIsles(v.ledger.world, v.owner), here = own.find((i) => i.id === stand.place), asked = typeof body.island === 'string' ? own.find((i) => i.id === body.island) : undefined;
  if (body.island !== undefined && !asked) return refuse(404, `That is not one of your person’s islands. ${DO.read} with what "mine" lists them.`);
  const island = asked ?? here ?? (own.length === 1 ? own[0] : undefined);
  if (!island) return refuse(409, own.length ? `Your person has ${own.length} islands. Say which with "island". ${DO.read} with what "mine" lists them.` : 'Your person has no island yet. They can start one at the dock, or in Pockets under My islands.');
  const part = { ...fields(body.isle) }, keys = SUGGESTS.filter((k) => part[k] !== undefined);
  if (!keys.length) return refuse(400, `"isle" holds only the parts to change: ${SUGGESTS.join(', ')}. The door is your person’s, and so is the digging.`);
  if (part.things !== undefined) {
    if (!Array.isArray(part.things)) return refuse(400, '"things" is a list of {"thing": {...}, "at": [x, y, z], "yaw": 0, "size": 1}.');
    const yaw = here === island ? stand.yaw : 0, from = here === island ? stand.at : [0, 0, 0];
    part.things = part.things.map((raw, i) => {
      const q = fields(raw), bare = q.parts !== undefined && q.thing === undefined, old = island.isle.things.find((t) => t.id === q.id), read = readThing(bare ? raw : q.thing ?? old?.thing);
      if (!read.ok) return refuse(400, `Thing ${i + 1}: ${read.why}`);
      // Without a place it goes where its person is looking, side by side.
      const step = 2.5 + i * 1.6, at = Array.isArray(q.at) ? q.at : old?.at ?? [from[0]! + Math.sin(yaw) * step, from[1]!, from[2]! + Math.cos(yaw) * step];
      return { ...(old ?? { yaw: yaw + Math.PI, size: 1 }), ...(bare ? {} : q), id: old?.id ?? newId('a'), thing: read.thing, at };
    });
  }
  const next = layOver(island.isle, part), sent = (part.things ?? []) as Placed[];
  if (!next || sent.some((t) => !next.things.some((q) => q.id === t.id))) return refuse(409, tooBusy([...island.isle.things, ...sent]) ?? 'That does not fit on the island. It may hold 200 things. Suggest fewer.');
  const crowd = tooBusy(next.things);
  if (crowd) refuse(409, crowd);
  if (JSON.stringify(next).length > ISLE_BYTES) refuse(409, 'The island has grown too heavy to keep. Suggest something smaller.');
  const kept = new Set(island.isle.keep.map((k) => JSON.stringify(k)));
  // Only what is new travels, so whatever its person does in the meantime is not undone by a yes.
  const isle = Object.fromEntries(keys.map((k) => [k, k === 'things' ? next.things.filter((t) => sent.some((q) => q.id === t.id)) : k === 'keep' ? next.keep.filter((q) => !kept.has(JSON.stringify(q))) : next[k]])) as Partial<Isle>;
  return { what: 'isle', island: island.id, isle };
}

/** What the person would have sent if they had made it themselves, so every rule of the town still applies. Null when it is there already. */
export function asTheirs({ offer, from }: Offered, person: string, ledger: Ledger): ToRoom | null {
  if (offer.what === 'log') return { t: 'log', slot: offer.slot!, log: offer.log! };
  if (offer.what === 'hat') return { t: 'plonk-hat', thing: offer.thing! };
  if (offer.what === 'thing') return { t: 'thing', spot: offer.spot!, thing: offer.thing!, ...(from ? { from } : {}) };
  const mine = ownIsles(ledger.world, person).find((i) => i.id === offer.island), next = mine && layOver(mine.isle, offer.isle);
  // The page that showed it may have kept it a moment ago. Then there is nothing left to do.
  if (mine && next && JSON.stringify(next) === JSON.stringify(mine.isle)) return null;
  return { t: 'isle-save', id: mine?.id ?? 'gone', isle: next ?? mine?.isle ?? ({} as Isle) };
}

/** The truth about something its person kept: who can see it now. It may still be waiting for a look long after the yes. */
export function whoSees(ledger: Ledger, piece: Piece): string {
  const w = ledger.world, verdict = w.verdicts[piece.id];
  if (verdict === 'undone') return 'nobody: your person took it back';
  if (verdict === 'hidden') return 'nobody: it was taken down';
  if (piece.room) return 'your person and the friends in their room';
  return piece.state === 'shown' ? 'everybody in town' : 'only your person for now. It is being held for a look before others see it';
}

const measures = (thing: Thing, spot: string | undefined) => { const m = gate(thing, spotCalled(spot), []).measures; return m && { pieces: m.pieces, metresWide: Math.max(m.wide, m.deep), metresTall: m.tall }; };

const LOG = { type: 'object', description: LOG_HELP }, SPOT = { type: 'string', enum: SPOTS.map((s) => s.id), description: 'Where a thing goes. look lists the empty ones with their size in metres and what each asks for.' };
const THING = { type: 'object', description: 'A thing or a hat as data: {"v":1,"kind":"thing","name":"...","parts":[{"s":"rod","p":[0,0.25,0],"z":[0.4,0.5,0.4],"c":"#b57a42","m":"wood"}],"habits":[]}. p is the centre and z the size in metres, y is up, the ground is y 0. The guide tool has every shape, material and habit.' };
const WHAT = {
  what: { type: 'string', enum: ['thing', 'hat', 'log', 'isle'], description: 'thing: for an empty spot in town. hat: for Old Plonk, who is wooden. log: for a gap in the pond’s ring. isle: a change to your person’s own island.' },
  spot: SPOT, thing: THING, from: { type: 'string', description: 'If something already stands in that spot: its id. You then carry on with it.' },
  slot: { type: 'integer', minimum: 0, maximum: SLOTS - 1, description: 'Which gap in the ring, for a log.' }, log: LOG,
  isle: { type: 'object', description: 'Only what changes. "things" adds to what stands there and never takes anything away; use the id of a thing to change that one. Other parts: name, land, sky, air, falls, water, trees, keep.' },
  island: { type: 'string', description: 'Which of your person’s islands. Leave it out for the one they are standing on.' },
};

export const MAKING_TOOLS: readonly AgentTool[] = [
  {
    name: 'check', title: 'Check an idea first', route: 'POST /a/check', pace: [20, 1], reads: true,
    about: 'Ask whether something would be allowed, before you suggest it. Takes the same fields as offer. Changes nothing, and your person does not see it. Answers with what to fix, and with a mended version when a small fix is enough.',
    takes: { ...WHAT }, needs: ['what'],
    run(v, body) {
      const want = body.what === 'hat' || body.what === 'thing' ? { kind: body.what, spot: spotCalled(body.what === 'thing' ? String(body.spot) : null) } as const : null;
      const mended = () => { const m = want && mend(body.thing, want); return m?.ok && m.did.length && !m.why.length ? { mended: m.thing, changed: m.did.map((d) => MENDED[d]) } : {}; };
      let judged: Judged;
      try { judged = judge(v, body); } catch (error) { if (error instanceof Error && 'status' in error) return { fine: false, fix: [error.message], ...mended() }; throw error; }
      const { thing, spot } = judged.offer;
      return { fine: !judged.doubts.length, fix: judged.doubts, ...(thing ? { size: measures(thing, spot) } : {}), ...(judged.doubts.length ? { note: 'It may be suggested like this, but the town would hold it back for a look before others see it.', ...mended() } : { note: 'Nothing has been suggested yet. Use offer for that.' }) };
    },
  },
  {
    name: 'offer', title: 'Suggest something to your person', route: 'POST /a/offer', pace: [5, 0.1],
    about: 'Show your person an idea as a pale outline in the place where it would go. Nothing exists until they press Keep it. Use check first. Give "instead" to replace an earlier suggestion of yours that they have not answered yet.',
    takes: { ...WHAT, why: { type: 'string', maxLength: 160, description: 'One sentence for your person: what it is and why it belongs there.' }, wish: { type: 'string', description: 'The id of the wish this answers, if you took one.' }, instead: { type: 'string', description: 'The id of a waiting suggestion of yours that this one replaces.' } }, needs: ['what', 'why'],
    run(v, body) {
      const why = readLine(body.why, 160);
      if (!why) return refuse(400, 'Say why in up to 160 letters: {"why": "..."}. Your person sees it beside the outline.');
      const { offer, doubts, ...rest } = judge(v, body), offered: Offered = { offer: { id: newId('o'), why, ...offer }, at: v.now, state: 'waiting', ...rest };
      const seen = v.agents.suggest(v.g, offered, typeof body.instead === 'string' ? body.instead : null);
      return {
        id: offered.offer.id, state: 'waiting', note: `${seen ? 'Your person sees an outline.' : 'Your person’s page is asleep. The outline waits for them and is shown when they come back.'} They decide. ${DO.wait} tells you their answer.`,
        ...(doubts.length ? { ifTheyKeepIt: 'Only they will see it at first. The town holds it for a look, because:', because: doubts } : {}),
      };
    },
  },
];
