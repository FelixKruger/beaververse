// A whole request for any chat AI, to be copied and pasted: what to make, for which place, in which format. It needs no connection and no account of ours.
// The answer comes back by hand, and mend.ts reads it.
import { SCALE } from './log.ts';
import { DOES, HEARS, SHAPES, STUFF } from './thing.ts';
import type { Thing } from './thing.ts';
import { readLine } from './words.ts';

export interface Bench { kind: 'thing' | 'hat'; /** The spot in town, or null for a hat or an island. */ spot: string | null; /** Metres. */ size: number; hangs?: boolean; /** What the spot asks for, in the town's own words. */ asks?: string }

const EXAMPLE = '{"v":1,"kind":"thing","name":"Stool with one opinion","parts":[{"s":"rod","p":[0,0.62,0],"z":[0.74,0.16,0.74],"c":"#b57a42","m":"wood"},{"s":"rod","p":[0.2,0.28,0.1],"z":[0.12,0.56,0.12],"r":[0,0,8],"c":"#7b5236","m":"bark"},{"s":"rod","p":[-0.2,0.28,0.1],"z":[0.12,0.56,0.12],"r":[0,0,-8],"c":"#7b5236","m":"bark"},{"s":"rod","p":[0,0.28,-0.2],"z":[0.12,0.56,0.12],"r":[8,0,0],"c":"#7b5236","m":"bark"}],"habits":[{"on":"touch","do":"hop","n":0.4}]}';

export function recipe(words: string, bench: Bench): string {
  const wish = readLine(words, 200) ?? bench.asks ?? 'something small and a little odd', wide = Math.round(bench.size * 10) / 10, tall = Math.round(bench.size * 15) / 10, hat = bench.kind === 'hat';
  return `Please make one small 3D thing for Nearly, a warm, slightly crooked wooden town of beavers. Answer with the JSON only, in one code block.

What I want: ${wish}
Where it goes: ${hat ? 'on the head of a wooden beaver. It is a hat, at most 0.8 m wide and high, and its lowest piece sits at y = 0.' : `it stands in a space ${wide} m wide and up to ${tall} m high. ${bench.hangs ? 'It hangs: the highest piece touches y = 0 and everything else is below.' : 'The ground is y = 0 and the lowest pieces touch it.'}`} A beaver is 1.15 m tall.

The format, as an example:
${EXAMPLE}

- "kind" is "${bench.kind}". "name" has at most 32 letters.
- parts: 8 to 24 pieces. "s" is the shape: ${SHAPES.join(', ')}. "p" is its centre [x, y, z] in metres, y is up and the front faces +z. "z" is its full size [width, height, depth]. "r" is a turn in degrees, if it needs one. "c" is a colour like #b57a42. "m" is what it is made of: ${STUFF.join(', ')}.
- A rod is as long as its odd side out: [0.1, 0.6, 0.1] stands up, [1, 1, 0.1] is a wheel facing you. A ring's hole faces along its thinnest side. A cone has its tip up, a cup opens upwards.
- Every piece touches another one. Only small glowing pieces may float.
- habits, 0 to 4: "on" is ${HEARS.join(', ')}. "do" is ${DOES.join(', ')}. For note, "n" is one of ${SCALE.join(', ')}. For the rest it is 0 to 1.
- Make it look built by somebody: a few materials, one warm light at most, nothing perfectly straight, and one odd part they were proud of.
- Plain numbers only, no comments and no sums.`;
}

/** The same chat, one more time: what it made and what should be different. */
export const recipeAgain = (thing: Thing, words: string): string => `Please change the thing you made for Nearly: ${readLine(words, 200) ?? 'make it a little better'}.

Keep the same format and answer with the whole JSON only, in one code block. This is how it is now:
${JSON.stringify(thing)}`;
/** When something in it will not do. */
export const recipeFix = (why: readonly string[]): string => `Thank you. The town says:
${why.map((w) => `- ${w}`).join('\n')}

Please put that right and answer with the whole JSON only, in one code block.`;
