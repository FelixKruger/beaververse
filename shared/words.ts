// Names, and the small screen every name goes through before a stranger can see it.

const FIRST = ['Mossy', 'Amber', 'Damp', 'Honey', 'Quiet', 'Copper', 'Willow', 'Drowsy', 'Bramble', 'Pebble', 'Rusty', 'Sunny', 'Foggy', 'Nimble', 'Clover', 'Velvet', 'Dusky', 'Plucky', 'Hazel', 'Rainy', 'Bright', 'Wobbly', 'Birch', 'Soggy', 'Golden', 'Merry', 'Thistle', 'Patient', 'Cedar', 'Bold', 'Gentle', 'Silver', 'Crooked', 'Lucky', 'Maple', 'Sleepy', 'Brave', 'Wandering', 'Juniper', 'Little', 'Humming', 'Autumn', 'Splashy', 'Tidy', 'Curious', 'Early', 'Rosy', 'Woolly'] as const;
const LAST = ['Lantern', 'Otter', 'Paddle', 'Kettle', 'Thimble', 'Puddle', 'Acorn', 'Mitten', 'Ripple', 'Button', 'Teapot', 'Splinter', 'Cricket', 'Ladle', 'Sparrow', 'Pinecone', 'Boat', 'Whistle', 'Feather', 'Barrel', 'Pocket', 'Heron', 'Mushroom', 'Bucket', 'Candle', 'Wren', 'Biscuit', 'Lily', 'Spindle', 'Badger', 'Reed', 'Trout', 'Bell', 'Basket', 'Moth', 'Pudding', 'Twig', 'Minnow', 'Stitch', 'Ferry', 'Turnip', 'Sock', 'Beetle', 'Compass', 'Spoon', 'Cloud', 'Marble', 'Newt'] as const;

const one = <T>(list: readonly T[], random: () => number): T => list[Math.min(list.length - 1, Math.floor(random() * list.length))]!;
export const friendlyName = (random: () => number = Math.random): string => `${one(FIRST, random)} ${one(LAST, random)}`;
export function isFriendlyName(name: string): boolean {
  const [a, b, more] = name.split(' ');
  return more === undefined && (FIRST as readonly string[]).includes(a!) && (LAST as readonly string[]).includes(b!);
}
/** Two words a person can compare at a glance, on their screen and in their agent's window. */
export const wordPair = (random: () => number = Math.random): string => friendlyName(random).toLowerCase();

// Turned thirteen letters round, so nobody has to read these to read this file.
const turn = (s: string) => s.replace(/[a-z]/g, (c) => String.fromCharCode(((c.charCodeAt(0) - 84) % 26) + 97)).split(' ');
/** Bad wherever they appear, even spelled with gaps. */
const ANYWHERE = turn('avttre avttn snttbg xvxr genaal ergneq shpx zbgures phag juber ovgpu fuvgurnq ohyyfuvg nffubyr nefrubyr jnaxre encvfg uvgyre urvyu wvunq cbea oybjwbo qvyqb phzfubg xvyylbhef xlfabj oylng cvqbe uherafbua sbgmr fpujhpugry chgnva fnybcr uvwbqrchgn znevpba cvmqn');
/** Bad only as a whole word: Dickens, Cockatoo and Scrapbook are welcome. */
const WHOLE = new Set(turn('fcvp puvax cnxv pbba qlxr snt ubzb fyhg gvg gvgf qvpx pbpx cevpx fuvg cvff penc phz nany nahf cravf intvan encr frk frkl xlf vfvf xxx nff nefr gjng obyybpxf chffl obbo obbof ubr chgn chgb zreqr fpurvffr qvefn cvzcvf oynq fhxn anmv anmvf crqb crqbf cnrqb'));
const INNOCENT = /snigger|scunthorpe|therapist/g;
const PRETENDS = /\b(admin|administrator|moderator|mod|steward|staff|official|system|owner|founder|beaververse|old plonk|plonk|river)\b/;

const LOOKALIKES: Record<string, string> = { '0': 'o', '1': 'i', '3': 'e', '4': 'a', '5': 's', '7': 't', '8': 'b', '9': 'g', '@': 'a', $: 's', '!': 'i', '|': 'i', а: 'a', е: 'e', о: 'o', р: 'p', с: 'c', у: 'y', х: 'x', і: 'i', ѕ: 's', к: 'k', т: 't', н: 'h', м: 'm', в: 'b', α: 'a', ε: 'e', ο: 'o', ι: 'i', κ: 'k', ν: 'v', τ: 't', υ: 'u' };
const plainly = (s: string) => [...s.normalize('NFKD').toLowerCase().replace(/\p{M}/gu, '')].map((c) => LOOKALIKES[c] ?? c).join('');

export function hasBadWords(text: string): boolean {
  const plain = plainly(text).replace(INNOCENT, ' ');
  const words = plain.split(/[^a-z]+/).filter(Boolean);
  // Single letters in a row are somebody spelling round the screen, and so are letters held down.
  const spelled = (plain.match(/(?:\b[a-z]\b[^a-z]*){3,}/g) ?? []).map((run) => run.replace(/[^a-z]/g, ''));
  const all = [...words, ...spelled].flatMap((w) => [w, w.replace(/(.)\1{2,}/g, '$1'), w.replace(/(.)\1{2,}/g, '$1$1')]);
  const joined = words.join('');
  return all.some((w) => WHOLE.has(w)) || ANYWHERE.some((bad) => all.some((w) => w.includes(bad)) || (bad.length > 5 && joined.includes(bad)));
}

const LINK = /(?:https?:\/\/|www\.)\S+|\b[\w-]+(?:\.[\w-]+)*\.(?:com|net|org|io|dev|app|gg|xyz|ru|cn|co|me|ly|tv|info|site|online|link|shop|zip|sh)\b\S*/giu;
export const hasLink = (text: string): boolean => text.search(LINK) >= 0;
export const withoutLinks = (text: string): string => text.replace(LINK, '[link]');

/** One tidy line of typed words, or null if there is nothing in it or too much. */
export function readLine(raw: unknown, max: number): string | null {
  if (typeof raw !== 'string' || raw.length > max * 4) return null;
  const line = raw.normalize('NFC').replace(/[\s\p{Zl}\p{Zp}]+/gu, ' ').replace(/\p{C}/gu, '').trim();
  return line && [...line].length <= max ? line : null;
}

export function readName(raw: unknown): { ok: true; name: string } | { ok: false; why: string } {
  const line = readLine(raw, 200);
  if (!line || [...line].length < 2 || [...line].length > 20) return { ok: false, why: 'A name has 2 to 20 letters.' };
  if (!/^\p{L}[\p{L}\p{M}' .-]*$/u.test(line) || (line.match(/\p{L}/gu) ?? []).length < 2) return { ok: false, why: 'A name is made of letters. Spaces, hyphens and apostrophes are fine too.' };
  if (hasBadWords(line) || hasLink(line)) return { ok: false, why: 'That name will not do here. Try another one.' };
  if (PRETENDS.test(plainly(line))) return { ok: false, why: 'That name belongs to the town. Try another one.' };
  return { ok: true, name: line };
}
