import { existsSync, readFileSync, writeFileSync } from 'node:fs';
const file = new URL('../world/town.json',import.meta.url);
writeFileSync(new URL('./seed.json',import.meta.url),existsSync(file) ? readFileSync(file) : '{}\n');
