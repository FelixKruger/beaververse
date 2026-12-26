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
const INNOCENT = /snigger|scunthorpe|therapist|trappist|\b(?:blue|great|coal|willow|marsh) tits?\b|\bgarden hoes?\b|\bhoe and (?:a )?rake\b/g;
const PRETENDS = /\b(admin|administrator|moderator|mod|steward|staff|official|system|owner|founder|support|nearly|beaververse|old plonk|plonk|river)\b/;
/** Whole names, with the gaps closed up, that would pass for the town or somebody who lives in it. "Bramble Otter" is still anybody's. */
const TAKEN = new Set('admin administrator moderator steward support official beaververse nearly town thetown townhall townteam team theteam architect thearchitect keeper thekeeper nightshift thenightshift bramble tansy wick peg muddle pip piptoo'.split(' '));

const LOOKALIKES: Record<string, string> = { '0': 'o', '1': 'i', '3': 'e', '4': 'a', '5': 's', '7': 't', '8': 'b', '9': 'g', '@': 'a', $: 's', '!': 'i', '|': 'i', а: 'a', е: 'e', о: 'o', р: 'p', с: 'c', у: 'y', х: 'x', і: 'i', ѕ: 's', к: 'k', т: 't', н: 'h', м: 'm', в: 'b', п: 'n', г: 'r', ԁ: 'd', һ: 'h', ј: 'j', ѵ: 'v', ԝ: 'w', ӏ: 'l', α: 'a', ε: 'e', ο: 'o', ι: 'i', κ: 'k', ν: 'v', τ: 't', υ: 'u', η: 'n', ρ: 'p', χ: 'x', σ: 'o', ω: 'w', ı: 'i', ȷ: 'j', ɑ: 'a', ɡ: 'g', ƒ: 'f', ø: 'o', đ: 'd', ł: 'l', ħ: 'h', ŧ: 't', ʋ: 'v', ʏ: 'y', ᴀ: 'a', ʙ: 'b', ᴄ: 'c', ᴅ: 'd', ᴇ: 'e', ꜰ: 'f', ɢ: 'g', ʜ: 'h', ɪ: 'i', ᴊ: 'j', ᴋ: 'k', ʟ: 'l', ᴍ: 'm', ɴ: 'n', ᴏ: 'o', ᴘ: 'p', ʀ: 'r', ꜱ: 's', ᴛ: 't', ᴜ: 'u', ᴠ: 'v', ᴡ: 'w', ᴢ: 'z', ß: 'ss' };
const plainly = (s: string) => [...s.normalize('NFKD').toLowerCase().replace(/\p{M}/gu, '')].map((c) => LOOKALIKES[c] ?? c).join('');

/** The same word with any of its letters held down. A letter that is double in the word has to be double here too, so "as" and "Niger" are nobody's insult. */
const held = (word: string): string => word.replace(/(.)\1*/g, (run, c: string) => (run.length > 1 ? `${c}{${run.length},}` : `${c}+`));
const HELD_WHOLE = new RegExp(`^(?:${[...WHOLE].map(held).join('|')})$`), HELD_ANYWHERE = new RegExp(ANYWHERE.map(held).join('|')), HELD_SPLIT = new RegExp(`^(?:${[...WHOLE, ...ANYWHERE].map(held).join('|')})(?:s|er|ers|ed|y)?$`);

/** Little words, short names and initials that stand beside each other in ordinary talk. A pen is a pen, and Ana L. is Ana L. */
const LITTLE = new Set('ana anna shi shh l t a i an am as at be by do go he if in is it me my no of on or re so to up us we al ann put pen who rap hit cap'.split(' '));

export function hasBadWords(text: string): boolean {
  const plain = plainly(text).replace(INNOCENT, ' ').replace(/['’]s\b/g, ' ');
  const words = plain.split(/[^a-z]+/).filter(Boolean);
  // Single letters in a row are somebody spelling round the screen, and so are letters held down.
  const spelled = (plain.match(/(?:\b[a-z]\b[^a-z]*){3,}/g) ?? []).map((run) => run.replace(/[^a-z]/g, ''));
  const all = [...words, ...spelled], joined = words.join('');
  if (all.some((w) => HELD_WHOLE.test(w) || HELD_ANYWHERE.test(w)) || ANYWHERE.some((bad) => bad.length > 5 && joined.includes(bad))) return true;
  // One word cut into pieces with something in between. Only whole pieces count: "wash it" is about washing.
  return words.some((_, i) => [2, 3, 4].some((n) => { const cut = words.slice(i, i + n); return cut.length === n && cut.some((w) => w.length < 3) && !cut.every((w) => LITTLE.has(w)) && HELD_SPLIT.test(cut.join('')); }));
}

const LINK = /(?:https?:\/\/|www\.)\S+|\b[\w-]+(?:\.[\w-]+)*\.(?:com|net|org|io|dev|app|gg|xyz|ru|cn|co|me|ly|tv|info|site|online|link|shop|zip|sh)\b\S*/giu;
export const hasLink = (text: string): boolean => text.search(LINK) >= 0;
export const withoutLinks = (text: string): string => text.replace(LINK, '[link]');

/** One tidy line of typed words, or null if there is nothing in it or too much. */
export function readLine(raw: unknown, max: number): string | null {
  if (typeof raw !== 'string' || raw.length > max * 4) return null;
  // Letters nobody can see would make a name nobody can report, and a pile of marks would climb over the names around it.
  const line = raw.normalize('NFC').replace(/[\s\p{Zl}\p{Zp}]+/gu, ' ').replace(/[\p{C}\p{Default_Ignorable_Code_Point}\u2800]/gu, '').replace(/(\p{M}{3})\p{M}+/gu, '$1').replace(/ {2,}/g, ' ').trim().normalize('NFC');
  return line && [...line].length <= max ? line : null;
}

export function readName(raw: unknown): { ok: true; name: string } | { ok: false; why: string } {
  const line = readLine(raw, 200);
  if (!line || [...line].length < 2 || [...line].length > 20) return { ok: false, why: 'A name has 2 to 20 letters.' };
  if (!/^\p{L}[\p{L}\p{M}' .-]*$/u.test(line) || (line.match(/\p{L}/gu) ?? []).length < 2) return { ok: false, why: 'A name is made of letters. Spaces, hyphens and apostrophes are fine too.' };
  if (hasBadWords(line) || hasLink(line)) return { ok: false, why: 'That name will not do here. Try another one.' };
  if (PRETENDS.test(plainly(line)) || TAKEN.has(plainly(line).replace(/[^a-z]/g, ''))) return { ok: false, why: 'That name belongs to the town. Try another one.' };
  return { ok: true, name: line };
}
