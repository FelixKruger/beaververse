// An island can live in any public GitHub repository as one file. This finds it, reads it, and says plainly what went wrong.
import { DOORS, FALLS, ISLE_BYTES, LANDS, readIsle, TREES, WAYS } from '../../shared/isle.ts';
import type { Isle } from '../../shared/isle.ts';
import { DOES, HEARS, LIMITS, SHAPES, STUFF } from '../../shared/thing.ts';

export const FILE = 'beaververse.json';
const RAW = 'raw.githubusercontent.com';
const WAIT_MS = 9000;

export interface Address { owner: string; name: string; ref: string; path: string }
type Found = { ok: true; isle: Isle; from: string } | { ok: false; why: string };

const OWNER = /^[a-z\d](?:[a-z\d-]{0,38})$/i, NAME = /^[\w.-]{1,100}$/, REF = /^[\w./-]{1,200}$/;
const safe = (path: string) => path.split('/').every((p) => p && p !== '.' && p !== '..');

/** Understands owner/name, owner/name@branch, a github.com link, or a raw link to a .json file. */
export function parseRepo(text: string): Address | null {
  const t = text.trim().replace(/^<|>$/g, '');
  let owner: string | undefined, name: string | undefined, ref = 'HEAD', path = FILE;
  if (/^(https?:\/\/)?(www\.)?(github\.com|raw\.githubusercontent\.com)\//i.test(t)) {
    let url: URL;
    try { url = new URL(/^https?:/i.test(t) ? t : `https://${t}`); } catch { return null; }
    let parts: string[];
    try { parts = url.pathname.split('/').filter(Boolean).map(decodeURIComponent); } catch { return null; }
    [owner, name] = parts;
    const raw = url.hostname.toLowerCase() === RAW;
    let rest = raw ? parts.slice(2) : ['blob', 'tree', 'raw'].includes(parts[2] ?? '') ? parts.slice(3) : [];
    if (rest[0] === 'refs' && rest[1] === 'heads') rest = rest.slice(2);
    if (rest.length) {
      const file = rest[rest.length - 1]!.toLowerCase().endsWith('.json');
      // A folder link still means the file at the root. Only a link to a .json file names another one.
      ref = file ? rest[0]! : rest.join('/');
      if (file) path = rest.slice(1).join('/');
    }
    if (raw && !path) return null;
  } else {
    const m = /^([^/\s@]+)\/([^/\s@]+?)(?:@(\S+))?$/.exec(t);
    if (!m) return null;
    owner = m[1]; name = m[2]; ref = m[3] ?? ref;
  }
  name = name?.replace(/\.git$/i, '');
  if (!owner || !name || !OWNER.test(owner) || !NAME.test(name) || name === '.' || name === '..' || !REF.test(ref) || !safe(ref) || !path || !safe(path)) return null;
  return { owner, name, ref, path };
}

export const rawUrl = (a: Address): string => `https://${RAW}/${[a.owner, a.name, ...a.ref.split('/'), ...a.path.split('/')].map(encodeURIComponent).join('/')}`;
/** Short form that parses back to the same place. */
export const nameOf = (a: Address): string => (a.path === FILE ? `${a.owner}/${a.name}${a.ref === 'HEAD' ? '' : `@${a.ref}`}` : rawUrl(a));

/** Text to island, with a reason a person can act on. */
export function openIsle(text: string): { ok: true; isle: Isle } | { ok: false; why: string } {
  if (new TextEncoder().encode(text).length > ISLE_BYTES) return { ok: false, why: `That file is over ${ISLE_BYTES / 1000} KB, which is more than one island may weigh.` };
  let raw: unknown;
  try { raw = JSON.parse(text.replace(/^\uFEFF/, '')); } catch (e) {
    const at = /line (\d+)/.exec(e instanceof Error ? e.message : '');
    return { ok: false, why: `The file is there, but it is not tidy JSON${at ? ` (look near line ${at[1]})` : ''}. A missing comma, usually.` };
  }
  const isle = readIsle(raw);
  if (!isle) return { ok: false, why: raw && typeof raw === 'object' && 'v' in raw ? 'That island was made for a version of the town I do not know.' : 'The file is there, but it is not an island. It needs "v": 1.' };
  return { ok: true, isle };
}

async function readUpTo(r: Response, most: number): Promise<string | null> {
  if (Number(r.headers.get('content-length') ?? 0) > most) { await r.body?.cancel(); return null; }
  if (!r.body) return r.text();
  const reader = r.body.getReader(), bits: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.length;
    if (size > most) { await reader.cancel(); return null; }
    bits.push(value);
  }
  const all = new Uint8Array(size);
  let o = 0;
  for (const b of bits) { all.set(b, o); o += b.length; }
  return new TextDecoder().decode(all);
}

export async function fetchIsle(repo: string): Promise<Found> {
  const a = parseRepo(repo);
  if (!a) return { ok: false, why: 'I need a repository, like owner/name, or a link to one on GitHub.' };
  const stop = new AbortController(), clock = setTimeout(() => stop.abort(), WAIT_MS);
  try {
    const r = await fetch(rawUrl(a), { signal: stop.signal, credentials: 'omit', referrerPolicy: 'no-referrer', cache: 'no-cache' });
    if (r.url && new URL(r.url).hostname !== RAW) return { ok: false, why: 'GitHub sent me somewhere else, so I stopped.' };
    if (r.status === 404) return { ok: false, why: a.path === FILE ? `That repository has no ${FILE} yet. If it does, check that the repository is public.` : 'There is no file at that link. If there is, check that the repository is public.' };
    if (r.status === 429 || r.status === 403) return { ok: false, why: 'GitHub is asking me to slow down. Try again in a few minutes.' };
    if (!r.ok) return { ok: false, why: `GitHub is having trouble (${r.status}). Try again in a bit.` };
    const text = await readUpTo(r, ISLE_BYTES);
    if (text === null) return { ok: false, why: `That file is over ${ISLE_BYTES / 1000} KB, which is more than one island may weigh.` };
    const got = openIsle(text);
    return got.ok ? { ...got, from: nameOf(a) } : got;
  } catch {
    return { ok: false, why: stop.signal.aborted ? 'GitHub took too long to answer. Try again in a bit.' : 'I could not reach GitHub from here.' };
  } finally { clearTimeout(clock); }
}

/** What each line of the file accepts. It travels inside the file, so an agent that opens it needs nothing else. */
export const HELP = {
  what: 'One island in the Beaververse. Change anything, commit it, sail back. Whatever is missing or unreadable is filled in or left out.',
  name: 'Up to 40 letters. Painted on the board at the jetty.',
  seed: 'Any whole number. The same number always grows the same coast.',
  land: `shape: ${LANDS.join(', ')}. size: 14 to 70 metres from the middle to the shore. height: 1 to 40. color: what grows on it.`,
  sky: 'hour: 0 late gold, 0.3 low sun, 0.5 dusk, 0.72 night, 0.92 morning. tint: #ffffff leaves the light alone. stars: 0 to 1. Above 0.7 there is a moon.',
  air: 'gravity: 0.15 to 2, and 1 is normal. wind: 0 to 2. mist: 0 to 1.',
  falls: `what: ${FALLS.join(', ')}. way: ${WAYS.join(', ')}. amount: 0 to 1.`,
  water: 'level: -3 to 12 metres. Raise it and the island drowns, trees and all. color: the shallows.',
  trees: `kind: ${TREES.join(', ')}. color: the leaves. count: 0 to 60.`,
  keep: 'Trees that stay whatever else changes, as [x, z].',
  things: `Up to 200. at: [x, y, z] in metres from the middle, x east, z south. y 0 stands on the ground or floats. A higher y hangs that far above the lake. Below 0 sinks it in. yaw: which way it faces, in radians. size: 0.3 to 4. thing.parts: up to ${LIMITS.parts}, each { s: shape, p: [x, y, z], z: [width, height, depth], r: [degrees], c: colour, m: stuff, limb: 0 to 7 }. shapes: ${SHAPES.join(', ')}. stuff: ${STUFF.join(', ')}. thing.habits: up to ${LIMITS.habits}, each { on: ${HEARS.join(' | ')}, do: ${DOES.join(' | ')}, n: a MIDI note or a strength 0 to 1, wait: beats, limb }.`,
  door: `${DOORS.join(', ')}. me: nobody else. link: whoever has the link. open: a light on the town lake.`,
};

/** The file, ready to commit. Short lists stay on one line, so a change shows up as one line in a diff. */
export function isleFile(isle: Isle): string {
  const { v, ...rest } = isle, flat = (x: unknown): boolean => x === null || typeof x !== 'object' || (JSON.stringify(x).length < 110 && Object.values(x).every((q) => q === null || typeof q !== 'object' || (Array.isArray(q) && q.every((n) => typeof n === 'number'))));
  const line = (x: unknown): string => (Array.isArray(x) ? `[${x.map(line).join(', ')}]` : x && typeof x === 'object' ? `{ ${Object.entries(x).map(([k, q]) => `${JSON.stringify(k)}: ${line(q)}`).join(', ')} }` : JSON.stringify(x));
  const write = (x: unknown, pad: string): string => {
    if (flat(x)) return line(x);
    const more = `${pad}  `;
    return Array.isArray(x) ? `[\n${x.map((q) => more + write(q, more)).join(',\n')}\n${pad}]` : `{\n${Object.entries(x as object).map(([k, q]) => `${more}${JSON.stringify(k)}: ${write(q, more)}`).join(',\n')}\n${pad}}`;
  };
  return `${write({ v, help: HELP, ...rest }, '')}\n`;
}

/** For the README beside the file. Written to be read by a person first and their agent second. */
export function isleReadme(isle: Isle, repo?: string): string {
  const where = repo && parseRepo(repo) ? nameOf(parseRepo(repo)!) : 'your-name/your-repository';
  return `# ${isle.name}

An island in the Beaververse, a small shared world run by beavers. The whole place is one file: \`${FILE}\`.

## Visit

Go up to the boats on the dam and give the name \`${where}\`. The town reads the file from this repository. Nothing in it can run, it is only a description.

## Change it

Edit \`${FILE}\`, commit, and sail back. Most of it is plain: the shape of the land, the hour, what falls from the sky and which way. The \`help\` block at the top of the file says what every line accepts.

## Let your agent change it

Point it at this repository and say what you want. For example:

> Open ${FILE} and read the help block. Make it night, let the snow fall upwards, and build a small bell by the jetty that rings when someone waves. Keep every tree listed in "keep". Do not remove things I made unless I ask.

Ask it to check three things before it commits:

1. The file is valid JSON and still has \`"v": 1\`.
2. It is under ${ISLE_BYTES / 1000} KB.
3. Every thing has at most ${LIMITS.parts} parts and ${LIMITS.habits} habits. Anything over the limit is quietly left out when the island opens.
`;
}
