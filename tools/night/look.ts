// Takes the pictures the reviewer sees: one thing, standing in its real spot, at dusk and at night, on a desktop and on a phone.
//   node tools/night/look.ts world/things/my-thing.json [--spot meadow] [--out artifacts/look/my-thing]
import { execFile } from 'node:child_process';
import { existsSync, readFileSync, rmSync } from 'node:fs';
import { basename, join, relative, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { SPOTS } from '../../shared/plan.ts';
import type { Spot } from '../../shared/plan.ts';
import { readThing } from '../../shared/thing.ts';
import type { Thing } from '../../shared/thing.ts';
import { spotCalled } from './gates.ts';
import { root, sha } from './record.ts';
import type { Picture } from './record.ts';

export interface Seen { pictures: Picture[]; /** The town, or the plain stand-in when the town does not build today. */ set: 'town' | 'stand-in' }

const SIZES = [['desktop', '1120x640', []], ['phone', '390x844', ['--touch', '--q', 'low']]] as const;
const HOURS = [['dusk', '0.5'], ['night', '0.72']] as const;

function shoot(page: string, thing: Thing, spot: Spot, out: string, size: string, more: readonly string[]): Promise<string> {
  // Base64 so that no shell or command line ever has to make sense of a name.
  const packed = Buffer.from(JSON.stringify(thing)).toString('base64');
  const args = ['tools/shot.ts', page, '--out', out, '--size', size, '--views', 'here', '--hours', HOURS.map((h) => h[1]).join(','), '--wait', '1400', '--query', `spot=${spot.id}`, '--eval', `window.stand("${packed}")`, ...more];
  return new Promise((ok, no) => {
    execFile(process.execPath, args, { cwd: root, timeout: 180_000, windowsHide: true, maxBuffer: 8e6 }, (e, stdout, stderr) => (e ? no(new Error((`${stdout}\n${stderr}`.match(/\[(?:page)?error\].*|Error:.*|ERROR.*/)?.[0] ?? e.message).slice(0, 300))) : ok(stdout)));
  });
}

export async function look(thing: Thing, spot: Spot, out: string): Promise<Seen> {
  rmSync(out, { recursive: true, force: true });
  const from = relative(root, out).replaceAll('\\', '/');
  const go = async (page: string) => {
    for (const [name, size, more] of SIZES) await shoot(page, thing, spot, `${from}/${name}`, size, more);
    return SIZES.flatMap(([name]) => HOURS.map(([hour, h]) => ({ view: `${name}, ${hour}`, file: join(out, name, `here-${h}.png`) })));
  };
  let set: Seen['set'] = 'town', files: { view: string; file: string }[];
  try { files = await go('bench/night'); } catch { set = 'stand-in'; files = await go('bench/night-plain'); }
  return { set, pictures: files.map((p) => { if (!existsSync(p.file)) throw new Error(`The ${p.view} picture is missing.`); return { ...p, sha256: sha(readFileSync(p.file)) }; }) };
}

if (process.argv[1] && resolve(process.argv[1]) === resolve(import.meta.filename)) {
  const { values, positionals } = parseArgs({ allowPositionals: true, options: { spot: { type: 'string' }, out: { type: 'string' } } });
  const file = positionals[0];
  if (!file || !existsSync(file)) { console.error('Which thing? For example: node tools/night/look.ts world/things/spoon-wheel.json'); process.exit(1); }
  const raw = JSON.parse(readFileSync(file, 'utf8')) as { spot?: string }, read = readThing(raw), spot = spotCalled(values.spot ?? raw.spot ?? 'meadow');
  if (!read.ok) { console.error(read.why); process.exit(1); }
  if (!spot) { console.error(`There is no spot called "${values.spot ?? raw.spot}". Spots: ${SPOTS.map((s) => s.id).join(', ')}.`); process.exit(1); }
  const seen = await look(read.thing, spot, values.out ? resolve(root, values.out) : join(root, 'artifacts/look', basename(file, '.json')));
  console.log(seen.set === 'town' ? `"${read.thing.name}" at ${spot.id}, in town:` : `"${read.thing.name}" at ${spot.id}. The town itself does not build right now, so this is a plain stand-in of the same place:`);
  for (const p of seen.pictures) console.log(`  ${p.view}: ${p.file}`);
}
