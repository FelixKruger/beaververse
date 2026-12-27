import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { questFiles } from '../server/quest-files.ts';
const file = new URL('../world/town.json',import.meta.url);
writeFileSync(new URL('./seed.json',import.meta.url),existsSync(file) ? readFileSync(file) : '{}\n');
writeFileSync(new URL('./charter.json', import.meta.url), JSON.stringify(readFileSync(new URL('../world/charter.md', import.meta.url), 'utf8')));
writeFileSync(new URL('./quests.json', import.meta.url), JSON.stringify(questFiles()));
