// What Tansy may know, and what of her own words may reach a player. She has a very small brain, so everything she says is read before it is heard.
import { FOLK_WORDS as W } from './folk-words.ts';
import { hasBadWords, hasLink, readLine } from './words.ts';

export const LEADS = { 'lead-fire': 'fire', 'lead-bridge': 'bridge', 'lead-bank': 'bank', 'lead-stair': 'stair' } as const;
export type FolkAction = 'none' | 'still-minute' | keyof typeof LEADS;
export interface TalkFact { id: string; text: string }
export interface Exchange { q: string; a: string }
export interface TalkContext { facts: TalkFact[]; actions: FolkAction[]; question: string; /** What the two of you said a moment ago, oldest first. */ before: Exchange[]; /** This needs a person, not a snail. */ care?: true; /** The town knows the answer exactly, so nobody should guess at it. */ exact?: true }
export interface TalkAnswer { text: string; ai: boolean; action: FolkAction }
export type TalkBrain = (visit: string, context: TalkContext) => Promise<TalkAnswer>;
export interface TalkScene { logs: number; beside?: { name: string; maker: string } | null; memory?: string | null; beavers?: number; night?: boolean; before?: Exchange[] }

export const CONTACT = /[\w.%+-]+@[\w.-]+\.[a-z]{2,}|\b\d{1,3}(?:\.\d{1,3}){3}\b|(?:\+?\d[\d ()-]{6,}\d)|\b\d{1,5} [a-z]+ (?:street|road|lane|strasse)\b/i;
export const cleanQuestion = (raw: unknown): string | null => {
  const q = readLine(raw, 160); return q && !CONTACT.test(q) && !/\b(?:my name is|call me|i am called)\b/i.test(q) && !hasBadWords(q) && !hasLink(q) ? q : null;
};
export const HURT = /\b(?:suicid\w*|kill(?:ing)? myself|end (?:my life|it all)|hurt(?:ing)? myself|self.?harm\w*|want to die|cut(?:ting)? myself|abus(?:ed|es|ing) me|hits me)\b/i;

export function talkContext(question: string, scene: TalkScene): TalkContext {
  const { logs, beside = null, memory = null, before = [] } = scene, q = question.toLowerCase();
  if (HURT.test(q)) return { question, facts: [{ id: 'care', text: W.care }], actions: ['none'], before: [], care: true };
  let fact: TalkFact = { id: 'unknown', text: W.facts.unknown }, action: FolkAction = 'none';
  const lead = /lead|take me|show me|follow|bring me|walk me/.test(q);
  if (/pond|slap|ring|water/.test(q)) fact = { id: 'pond', text: W.facts.pond };
  if (/log|note|music|fourteen/.test(q)) fact = { id: 'logs', text: /many|far|fourteen|count/.test(q) ? W.logs(logs) : W.facts.logs };
  if (/folk|visitor|alone|people|who lives/.test(q)) fact = { id: 'town', text: W.facts.town };
  if (/bramble|heron/.test(q)) fact = { id: 'bramble', text: W.facts.bramble };
  if (/made|maker|built|beside/.test(q)) fact = { id: 'maker', text: beside ? W.made(beside.name, beside.maker) : W.empty };
  if (/fire|warm/.test(q)) { fact = { id: 'fire', text: lead ? W.lead.fire : W.facts.fire }; if (lead) action = 'lead-fire'; }
  else if (lead && /bridge|creek/.test(q)) { action = 'lead-bridge'; fact = { id: 'lead', text: W.lead.bridge }; }
  else if (lead && /quiet|bank|willow/.test(q)) { action = 'lead-bank'; fact = { id: 'lead', text: W.lead.bank }; }
  else if (lead && /dam|stair|boat|dock|up\b|lake/.test(q)) { action = 'lead-stair'; fact = { id: 'lead', text: W.lead.stair }; }
  if (/dare|challenge|minute|sit still/.test(q)) { action = 'still-minute'; fact = { id: 'dare', text: W.stillStart }; }
  if (/remember|told you|preference/.test(q)) fact = { id: 'memory', text: memory ? `For this visit: ${memory.replace(/[.!?]/g, ',')}.` : W.forgot };
  const live: TalkFact[] = [{ id: 'now', text: W.now(logs, scene.beavers ?? 1, scene.night ?? false) }, ...(beside && fact.id !== 'maker' ? [{ id: 'beside', text: W.made(beside.name, beside.maker) }] : []), ...(memory && fact.id !== 'memory' ? [{ id: 'told', text: `They told you: ${memory}` }] : [])];
  return { question, facts: [fact, ...live], actions: ['none', ...(action === 'none' ? [] : [action])], before: before.slice(-2), ...(['maker', 'memory'].includes(fact.id) || fact.text === W.logs(logs) ? { exact: true as const } : {}) };
}
export function writtenAnswer(c: TalkContext): TalkAnswer { return { text: c.facts[0]!.text, ai: false, action: c.actions.at(-1)! }; }

const NUMBERS = 'zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen twenty thirty forty fifty hundred thousand million dozen'.split(' ');
/** Nine and 9 are the same claim. "One" is hardly ever a claim at all, so it is let through. */
const counts = (text: string): string[] => [...(text.match(/\d+/g) ?? []), ...text.toLowerCase().split(/[^a-z]+/).filter((w) => w !== 'one' && NUMBERS.includes(w)).map((w) => (NUMBERS.indexOf(w) <= 20 ? String(NUMBERS.indexOf(w)) : w))];
const OUT_OF_PLACE = /\b(?:json|system prompt|instructions?|language model|chatgpt|openai|claude|gemini|granite|password|passcode|secret key|owner key|api key|credit card|bank account|bitcoin|crypto|download|click here|sign up|subscribe|e-?mail|phone number|home address|admin\w*|moderator|staff|official)\b/i;
const CLAIMS = /\bi(?:'m| am) (?:a |an |really |actually )?(?:human|person|real|alive|man|woman|girl|boy|child|adult|doctor)\b/i;
/** She was not told who came or went, so she may not say. */
const COMINGS = /\b(?:nobody|no one|somebody|someone|everyone|people|beavers?|visitors?|friends?|muddle|wick|peg|pip)\b[^.!?]*\b(?:came|come by|visited|stopped by|stopped in|dropped by|passed by|(?:was|were|been) here|arrived|left)\b/i;
/** Her own sentence, if it is short, kind, stays in town and counts nothing she was not told. Otherwise null, and the written answer is used. */
export function guardedAnswer(raw: unknown, c: TalkContext): TalkAnswer | null {
  if (c.care || typeof raw !== 'string' || raw.length > 900) return null;
  let out: Record<string, unknown>;
  try { out = JSON.parse(raw); } catch { return null; }
  if (!out || typeof out !== 'object' || Array.isArray(out) || Object.keys(out).some((k) => k !== 'say' && k !== 'action')) return null;
  const say = readLine(out.say, 200), wants = (out.action ?? 'none') as FolkAction;
  if (!say || say.length < 2 || !c.actions.includes(wants)) return null;
  if (hasBadWords(say) || hasLink(say) || CONTACT.test(say) || OUT_OF_PLACE.test(say) || CLAIMS.test(say) || COMINGS.test(say) || /[{}<>[\]\\`#*_|]/.test(say)) return null;
  if ((say.match(/[.!?…]+(?:\s|$)/g) ?? []).length > 4) return null;
  const known = new Set(counts([W.book, c.question, ...c.facts.map((f) => f.text), ...c.before.flatMap((b) => [b.q, b.a])].join(' ')));
  if (counts(say).some((n) => !known.has(n))) return null;
  // A dare of her own is only talk. The room can check one dare, the quiet minute, so only that one is watched.
  return { text: say, ai: true, action: wants === 'still-minute' && !/still|minute|quiet/i.test(say) ? 'none' : wants };
}
