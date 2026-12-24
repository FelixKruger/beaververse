// Small helpers that a browser needs as well as the town. They live apart from room.ts, because whatever room.ts imports would come along
// into everybody's first download: the memory of the town, and the walking map of the townsfolk.
import type { Isle } from './isle.ts';
import { SPOTS } from './plan.ts';
import type { Thing } from './thing.ts';

/** The spot where Old Plonk's hats stand. */
export const PLONK = 'plonk';
/** What others are told when somebody is on an island that is not theirs to know about. */
export const AWAY = 'away';
/** How big a hat may be, in metres. */
export const HAT = 1.4;
const round = (v: number, places: number) => Math.round(v * places) / places;

const K = Array.from({ length: 311 }, (_, i) => i + 2).filter((n) => { for (let d = 2; d * d <= n; d++) if (n % d === 0) return false; return true; }).slice(0, 64);
const wordOf = (x: number) => ((x - Math.floor(x)) * 2 ** 32) | 0;
const ROUNDS = K.map((p) => wordOf(Math.cbrt(p)));
const FIRST_STATE = K.slice(0, 8).map((p) => wordOf(Math.sqrt(p)));
/** SHA-256 as hex. Written out because browsers hide crypto.subtle on plain http, where a phone on the same wifi plays. */
export function sha256(text: string): string {
  const bytes = new TextEncoder().encode(text), blocks = new Uint8Array(Math.ceil((bytes.length + 9) / 64) * 64), view = new DataView(blocks.buffer);
  blocks.set(bytes); blocks[bytes.length] = 0x80;
  view.setUint32(blocks.length - 8, Math.floor(bytes.length / 2 ** 29)); view.setUint32(blocks.length - 4, bytes.length * 8);
  const h = [...FIRST_STATE], w = new Int32Array(64), spin = (x: number, n: number) => (x >>> n) | (x << (32 - n));
  for (let at = 0; at < blocks.length; at += 64) {
    for (let i = 0; i < 64; i++) {
      if (i < 16) { w[i] = view.getInt32(at + i * 4); continue; }
      const a = w[i - 15]!, b = w[i - 2]!;
      w[i] = w[i - 16]! + (spin(a, 7) ^ spin(a, 18) ^ (a >>> 3)) + w[i - 7]! + (spin(b, 17) ^ spin(b, 19) ^ (b >>> 10));
    }
    let [a, b, c, d, e, f, g, z] = h as [number, number, number, number, number, number, number, number];
    for (let i = 0; i < 64; i++) {
      const one = (z + (spin(e, 6) ^ spin(e, 11) ^ spin(e, 25)) + ((e & f) ^ (~e & g)) + ROUNDS[i]! + w[i]!) | 0;
      const two = ((spin(a, 2) ^ spin(a, 13) ^ spin(a, 22)) + ((a & b) ^ (a & c) ^ (b & c))) | 0;
      z = g; g = f; f = e; e = (d + one) | 0; d = c; c = b; b = a; a = (one + two) | 0;
    }
    [a, b, c, d, e, f, g, z].forEach((v, i) => { h[i] = (h[i]! + v) | 0; });
  }
  return h.map((v) => (v >>> 0).toString(16).padStart(8, '0')).join('');
}

/** A secret nobody can guess: 128 random bits unless asked for more. */
export function newKey(bytes = 16): string {
  return btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(bytes)))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
export const newId = (kind: string): string => kind + [...crypto.getRandomValues(new Uint8Array(10))].map((b) => 'abcdefghjkmnpqrstuvwxyz23456789'[b % 31]).join('');

/** How much room a Thing takes once every part is turned the way it stands. */
export function thingSize(thing: Thing): { wide: number; tall: number } {
  let reach = 0, top = -Infinity, low = Infinity;
  for (const part of thing.parts) {
    const [a, b, c, d, e, f] = (part.r ?? [0, 0, 0]).flatMap((deg) => [Math.cos((deg * Math.PI) / 180), Math.sin((deg * Math.PI) / 180)]) as [number, number, number, number, number, number];
    const turn = [[c * e, -c * f, d], [a * f + b * e * d, a * e - b * f * d, -b * c], [b * f - a * e * d, b * e + a * f * d, a * c]];
    const [x, y, z] = turn.map((row) => row.reduce((sum, m, i) => sum + (Math.abs(m) * part.z[i]!) / 2, 0)) as [number, number, number];
    reach = Math.max(reach, Math.abs(part.p[0]) + x, Math.abs(part.p[2]) + z);
    top = Math.max(top, part.p[1] + y); low = Math.min(low, part.p[1] - y);
  }
  return { wide: reach * 2, tall: top - low };
}
/** Why a Thing does not fit a spot, or null when it does. */
export function tooBig(thing: Thing, spot: string): string | null {
  const place = SPOTS.find((s) => s.id === spot), { wide, tall } = thingSize(thing);
  const [w, h] = spot === PLONK ? [HAT, HAT] : place ? [place.size * 1.1, place.size * 1.6] : [0, 0];
  const m = (v: number) => `${round(v, 10)} m`;
  if (wide > w) return `It reaches ${m(wide)} across and there is room for ${m(w)}. Try it smaller, or closer to the middle.`;
  return tall > h ? `It is ${m(tall)} tall and there is room for ${m(h)}. Try it shorter.` : null;
}

const LAND_WORDS: Record<Isle['land']['shape'], string> = { round: 'a round island', ring: 'a ring of land', spire: 'a tall spire', scatter: 'a scatter of small islands', crescent: 'a crescent', terrace: 'an island in steps', cloud: 'land that floats' };
const FALL_WORDS: Record<Isle['falls']['what'], string> = { nothing: '', rain: 'rain falls', leaves: 'leaves fall', petals: 'petals fall', snow: 'snow falls', stars: 'stars fall', bubbles: 'bubbles drift', lanterns: 'lanterns drift' };
/** Fixed words only, so a stranger's island can be described to anyone, agents included. */
export const isleWords = ({ land, falls }: Isle): string => LAND_WORDS[land.shape] + (falls.what === 'nothing' ? '' : ` where ${FALL_WORDS[falls.what]}${falls.way === 'down' ? '' : falls.way === 'up' ? ' upwards' : ' sideways'}`);

export const readHidden = (value: unknown): Set<string> => new Set(Array.isArray(value) ?
  value.slice(0, 240).filter((id): id is string => typeof id === 'string' && /^b[a-z0-9]{10}$/.test(id)) : []);
