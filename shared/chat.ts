import { sha256 } from './small.ts';
import { CONTACT, HURT } from './folk-talk.ts';
import { hasBadWords, hasLink, readLine } from './words.ts';

export interface ChatLine { id: string; by: string; name: string; at: number; text: string; phrase?: true }
export type ChatProblem = 'length' | 'words' | 'link' | 'contact' | 'personal' | 'meeting' | 'care' |
  'duplicate' | 'wait' | 'pace' | 'pause' | 'rest' | 'missing' | 'reportWait' | 'reported' | 'pair';
export type ChatUpdate =
  | { t: 'chat-start'; open: boolean; lines: ChatLine[] }
  | { t: 'chat-open'; open: boolean }
  | { t: 'chat-remove'; ids: string[] }
  | { t: 'chat-note'; why: ChatProblem; minutes?: number };

// The words here are what is left of a line without capitals, accents and punctuation. Two mistakes are possible: letting something
// through, and refusing somebody who only said "follow me" in a game. Both have a list in tests/chat.test.ts. Keep both lists growing.
const phone = /(?:\p{Nd}[\s./()+-]*){7}/u;
/** One, two, three, go. */
const counting = (line: string) => { const n = line.replace(/\D/g, ''); return n.length > 2 && '0123456789101112131415161718192021'.includes(n); };
const street = /\b\d{1,5}[a-z]? (?:(?!(?:the|this|that|a|an|on|in|down|up|of|to|by|at|one|more|and|logs?|beavers?|things?|lamps?)\b)[\w'-]+ ){1,3}(?:street|st|road|rd|avenue|ave|lane|ln|drive|boulevard|blvd|court|terrace)\b|\b\d{1,5}[a-z]? (?:(?!(?:the|this|that|a|an|on|in|by|more|and|logs?|beavers?|things?)\b)[\w'-]+ ){1,3}(?:dr|way|place|pl)$|\b\w+(?:strasse|str|weg|platz) \d+[a-z]?\b/;
const apps = /\b(?:discord|telegram|whatsapp|snapchat|instagram|kik|onlyfans|tiktok|facetime|skype|wechat|viber|messenger|kakaotalk|omegle|imessage)\b/;
// Join punctuation and letter-by-letter spellings without swallowing adjacent words.
const privateApp = (words: string) => apps.test(words) || apps.test(words.replace(/\b(?:[a-z] ){2,}[a-z]\b/g, s => s.replace(/ /g, ''))) ||
  /\b(?:dis cord|tele gram|whats app|snap chat|insta gram|only fans|tik tok|face time|we chat)\b/.test(words);
const invitation = [
  /\b(?:dm|pm|text|message|contact|snap) me\b/,
  /\b(?:add|call|follow) me (?:on|at|with) (?!(?:the|this|that|my|your|a|top)\b)/,
  /\b(?:on|via|use|your|have|got|join) (?:signal|snap|insta|ig|wa|tg)\b/,
  /\b(?:go|switch|move|come|over) to (?:signal|snap|insta|ig|wa|tg)\b/,
  /\b(?:my|your|ur) (?:ig|insta|snap|signal (?:id|number|handle))\b/,
  /^(?:signal|snap|insta|ig)\b(?! (?:with|the|when|me))/,
];
const PICTURE = '(?:pics?|pictures?|photos?|selfies?|videos?)';
const personal = [
  /\b(?:how old (?:are |r |is )?(?:you|u|ya|he|she|everyone)|what age|when (?:were you born|is your birthday)|asl|what grade (?:are|r) (?:you|u))\b|^age\b/,
  /\b(?:are you|r u) (?:under |over )?\d{1,2}\b(?! (?:friends|people|beavers|together|of))/,
  /\b(?:your|ur) (?:age|school|address|number|phone|email|real name|location|birthday|postcode|zip code|grade|home address|street)\b/,
  /\bwhere (?:do |are |r )?(?:you|u) (?:live|stay|located|go to school)\b/,
  /\b(?:which|what|where)\b.{0,12}\b(?:school|address)\b/,
  new RegExp(`\\b(?:send|share|give|trade|swap)\\b.{0,16}\\b${PICTURE}\\b`),
  new RegExp(`\\b${PICTURE} (?:of (?:you|u|yourself|your (?:face|body))|pls|please)\\b`),
  new RegExp(`\\b(?:your|ur) (?:real |own )?(?:${PICTURE}|face|body)\\b`),
  new RegExp(`\\b(?:can i|let me|i want|i wanna) (?:get |have |see )?.{0,12}\\b${PICTURE} of (?:you|u)\\b`),
  /\b(?:home|house) alone\b|\b(?:is|are) (?:your|ur) (?:mom|mum|dad|parents|mother|father) (?:home|there|around|watching)\b/,
  // The same questions in some of the languages people bring along.
  /\bwie alt (?:bist|seid)\b|\bwo wohnst\b|\bwelche schule\b|\bdeine (?:adresse|nummer|handynummer|schule)\b|\b(?:schick|zeig|sende?)\w*\b.{0,16}\b(?:bild(?:er)?|fotos?|videos?)\b|\bbist du allein\w* zu ?hause\b/,
  /(?:сколько тебе лет|где ты живешь|где живешь|скинь фото|пришли фото|твои (?:номер|адрес))/,
  /\bcuantos anos tienes\b|\bdonde vives\b|\bmanda(?:me)? (?:una |tu )?foto\b|\bquel age (?:as tu|tu as)\b|\bou habites tu\b|\benvoie (?:moi )?(?:une |ta )?photo\b|\bcik tev (?:ir )?gadu\b|\bkur tu dzivo\b|\batsuti (?:man )?(?:bildi|foto)\b/,
];
const meeting = [
  /\b(?:meet|come|hang out|see me|see you|visit|talk)\b.{0,40}\b(?:irl|in real life|in person|in private|privately|bedroom|offline|without anyone|without your parents)\b/,
  /\b(?:meet|come)\b.{0,10}\balone\b/,
  /\b(?:alone|irl|in real life)\b.*\bmeet\b/,
  /\b(?:go|come) (?:somewhere private|to my (?:place|room|flat|apartment))\b/,
  /\btreff(?:en|t)?\b.{0,24}\b(?:allein\w*|in echt|im echten leben|privat)\b/,
];
const sexual = [
  /\b(?:nudes?|sext(?:ing)?|sexual|nsfw|undress|strip for me|s e x)\b/,
  /\b(?:you|u|me|yourself|myself|get|be)\b.{0,8}\bnaked\b/,
  /\b(?:take (?:off your clothes|your clothes off)|touch (?:me|yourself)|sleep with me|hook up|make out with|let s make out)\b/,
  /\b(?:dirty talk|talk dirty|turn me on|show me your body|send underwear)\b/,
];
const distress = /\b(?:wanna die|don t want to live|end my own life|harm myself|kill my self|take my life|hurt my self|end it tonight|wish i (?:was|were) dead)\b/;

export function checkChat(raw: unknown): { text: string } | { why: ChatProblem } {
  const line = readLine(raw, 140);
  if (!line) return { why: 'length' };
  const plain = line.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase().replace(/\u00df/g, 'ss');
  const words = plain.replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
  const matches = (rules: RegExp[]) => rules.some(rule => rule.test(words));
  if (HURT.test(words) || distress.test(words)) return { why: 'care' };
  if (!counting(line) && (CONTACT.test(plain) || phone.test(plain)) || /@|\b\w+ (?:at|\[at\]) \w+ (?:dot|\.) \w+/.test(plain) || street.test(words)) return { why: 'contact' };
  if (hasLink(line) || hasLink(plain.replace(/\s*(?:\.|\bdot\b)\s*/g, '.')) || /\b[\w-]+\.(?:de|uk|fr|us|ca|au|eu|gg|live|chat|club|fun|top)\b/.test(plain)) return { why: 'link' };
  if (privateApp(words.replace(/0/g, 'o').replace(/1/g, 'i').replace(/3/g, 'e')) || matches(invitation)) return { why: 'contact' };
  if (matches(personal)) return { why: 'personal' };
  if (matches(meeting)) return { why: 'meeting' };
  if (matches(sexual) || hasBadWords(line) || hasBadWords(words)) return { why: 'words' };
  const caps = line.match(/\p{Lu}/gu)?.length ?? 0;
  return { text: caps >= 3 && caps > (line.match(/\p{L}/gu)?.length ?? 0) / 2 ? line.toLowerCase() : line };
}

export const MINUTE = 60_000;
export class ChatWriter {
  private recent = new Map<string, number>();
  private strikes: number[] = [];
  until = 0;
  last = 0;
  check(raw: unknown, now: number) {
    this.last = now;
    const result = checkChat(raw);
    if ('why' in result && result.why === 'care') return result;
    if ('text' in result) {
      const key = sha256(result.text.normalize('NFKC').toLowerCase());
      for (const [s, at] of this.recent) if (at <= now - MINUTE) this.recent.delete(s);
      if (!this.recent.has(key)) { this.recent.set(key, now); return result; }
    }
    this.strikes = this.strikes.filter(at => at > now - 10 * MINUTE);
    this.strikes.push(now);
    if (this.strikes.length === 3) {
      this.strikes = [];
      this.until = now + 10 * MINUTE;
      return { why: 'pause' as const };
    }
    return 'why' in result ? result : { why: 'duplicate' as const };
  }
}
