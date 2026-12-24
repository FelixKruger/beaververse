// The quests in world/quests, as plain data. A new file there is all it takes to add one.
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
export function questFiles(folder = resolve(import.meta.dirname, '../world/quests')): unknown[] {
  return existsSync(folder) ? readdirSync(folder).filter((f) => f.endsWith('.json')).sort().map((f) => JSON.parse(readFileSync(join(folder, f), 'utf8')) as unknown) : [];
}
