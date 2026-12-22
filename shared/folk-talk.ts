// Facts are selected before inference. A model may pick a fact and a written tone, never supply publishable prose.
import { FOLK_WORDS as W } from './folk-words.ts';
import { hasBadWords, hasLink, readLine } from './words.ts';

export type FolkAction = 'none' | 'lead-fire' | 'still-minute';
export interface TalkFact { id: string; text: string }
export interface TalkContext { facts: TalkFact[]; actions: FolkAction[]; question: string }
export interface TalkAnswer { text: string; ai: boolean; action: FolkAction }
export type TalkBrain = (visit: string, context: TalkContext) => Promise<TalkAnswer>;
export const cleanQuestion = (raw: unknown): string | null => {
  const q = readLine(raw, 160); return q && !/[\w.%+-]+@[\w.-]+\.[a-z]{2,}|\b\d{1,3}(?:\.\d{1,3}){3}\b|\b(?:my name is|call me|i am called)\b|(?:\+?\d[\d ()-]{6,}\d)|\b\d{1,5} [a-z]+ (?:street|road|lane|strasse)\b/i.test(q) && !hasBadWords(q) && !hasLink(q) ? q : null;
};
export function talkContext(question: string, logs: number, beside: { name: string; maker: string } | null, memory: string | null): TalkContext {
  const q = question.toLowerCase();
  let fact: TalkFact = { id: 'unknown', text: W.facts.unknown };
  let action: FolkAction = 'none';
  if (/pond|slap|ring|water/.test(q)) fact = { id: 'pond', text: W.facts.pond };
  if (/log|note|music|fourteen/.test(q)) fact = { id: 'logs', text: /many|far|fourteen|count/.test(q) ? W.logs(logs) : W.facts.logs };
  if (/folk|visitor|alone|people|who lives/.test(q)) fact = { id: 'town', text: W.facts.town };
  if (/bramble|heron/.test(q)) fact = { id: 'bramble', text: W.facts.bramble };
  if (/made|maker|built|beside/.test(q)) fact = { id: 'maker', text: beside ? W.made(beside.name, beside.maker) : W.empty };
  if (/fire/.test(q)) { fact = { id: 'fire', text: W.facts.fire }; if (/lead|take|show|follow/.test(q)) { action = 'lead-fire'; fact.text = W.lead; } }
  if (/dare|challenge|minute|sit still/.test(q)) { action = 'still-minute'; fact = { id: 'dare', text: W.stillStart }; }
  if (/remember|told you|preference/.test(q)) fact = { id: 'memory', text: memory ? `For this visit: ${memory.replace(/[.!?]/g,',')}.` : W.forgot };
  return { question, facts: [fact], actions: ['none', ...(action === 'none' ? [] : [action])] };
}
export function writtenAnswer(c: TalkContext): TalkAnswer { return { text: c.facts[0]!.text, ai: false, action: c.actions.at(-1)! }; }
export function guardedAnswer(raw: unknown, c: TalkContext): TalkAnswer | null {
  if (typeof raw !== 'string' || raw.length > 500) return null;
  let out: Record<string, unknown>;
  try { out = JSON.parse(raw); } catch { return null; }
  if (!out || typeof out !== 'object' || Array.isArray(out) || Object.keys(out).sort().join(',') !== 'action,fact,voice') return null;
  const fact = c.facts.find(f => f.id === out.fact), voice = typeof out.voice === 'string' && Object.hasOwn(W.voices, out.voice) ? W.voices[out.voice as keyof typeof W.voices] : null;
  if (!fact || voice === null || !c.actions.includes(out.action as FolkAction)) return null;
  // A fact may already have two sentences. The tone must fit inside that limit.
  const text = voice ? `${fact.text.replace(/\. ([A-Z])/g,(_all,letter:string)=>'; '+(letter==='I'?'I':letter.toLowerCase()))} ${voice}` : fact.text;
  if (text.length > 260 || hasBadWords(text) || hasLink(text)) return null;
  return { text, ai: true, action: out.action as FolkAction };
}
