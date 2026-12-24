// Draws the nine hats once, so that nobody has to fetch a thousand words to put one on.  node tools/bake-hats.ts
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { sketch } from '../shared/sketch.ts';
import { HATS } from '../shared/hats.ts';

const lines = HATS.map((h) => `  ${h.id}: ${JSON.stringify(sketch(h.words, { kind: 'hat', size: 0.55, seed: 11 })!.thing)},`);
writeFileSync(join(import.meta.dirname, '../shared/hat-shapes.ts'), `// Made by tools/bake-hats.ts from the words in hats.ts. Change the words there, not the numbers here.
import type { Thing } from './thing.ts';

export const HAT_SHAPES: Record<string, Thing> = {
${lines.join('\n')}
};
`);
