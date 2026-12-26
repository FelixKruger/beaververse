// What this browser remembers for you. Clearing it, or a private window, simply starts you fresh.
import type { OwnIsle, RemovedIsle, Coat } from '../../shared/protocol.ts';
import type { Isle } from '../../shared/isle.ts';
import type { Settings } from '../ui/contract.ts';
import { currentTown, elsewhere, saveKey, usualTown } from '../net/town.ts';
import { tier } from '../engine/quality.ts';

export interface Save { morning?: import('../play/gift-recipes.ts').Morning; key: string | null; name: string | null; coat: Coat; visits: number; rode: boolean; done: string[]; taste: string | null; settings: Settings; isle: Isle | null; islands: OwnIsle[]; pendingIslands: OwnIsle[]; removed: RemovedIsle | null; /** Whose islands these are. */ isleOwner?: string; /** Other beavers this browser has been. */ others?: { key: string; name: string }[]; /** Just moved in from a private link: the town knows how they look, this browser does not. */ borrowed?: true; last: number }

const SCARVES = ['#3c4a86', '#c4473a', '#d08a2e', '#4d7f57', '#8a4f7d', '#2f7f8c'];
const fresh = (): Save => ({
  key: null, name: null, coat: { fur: 0, scarf: SCARVES[Math.floor(Math.random() * SCARVES.length)]!, hat: null }, visits: 0, rode: false, done: [], taste: null,
  settings: { sound: true, quietPond: false, steady: matchMedia('(prefers-reduced-motion: reduce)').matches, tapToHold: false, quality: tier, bigText: false }, isle: null, islands: [], pendingIslands: [], removed: null, last: 0,
});

export function migrateSave(raw: Partial<Save>, base: Save): Save {
  return { ...base, ...raw, islands: raw.islands ?? (raw.isle ? [{ id: 'legacy', isle: raw.isle, at: 0 }] : raw.pendingIslands?.slice() ?? []), settings: { ...base.settings, ...raw.settings }, coat: { ...base.coat, ...raw.coat } };
}

export function loadSave(): Save {
  const base = fresh();
  try {
    // An older save belonged to the town this page came from, and only that town may have it.
    const raw = JSON.parse((localStorage.getItem(saveKey()) ?? (currentTown() === location.origin ? localStorage.getItem('beaver.save') : null)) ?? 'null') as Partial<Save> | null;
    if (raw) return migrateSave(raw, base);
  } catch { /* unreadable or blocked: start fresh */ }
  return base;
}
/** What a town may leave in this browser when a link led here: enough for somebody's own small town, not enough to fill the shelf. */
const GUEST_LETTERS = 200_000;
/** The part that makes you the same beaver next time. The town itself has the rest. */
const bones = (save: Save): Partial<Save> => ({ key: save.key && save.key.length <= 100 ? save.key : null, name: save.name?.slice(0, 40) ?? null, coat: save.coat, settings: save.settings, visits: save.visits, rode: save.rode, last: save.last });

/** False when this browser would not keep it, even after the towns you only looked in on have made room. */
export function keepSave(save: Save): boolean {
  let text = JSON.stringify(save);
  if (elsewhere() && text.length > GUEST_LETTERS) {
    // The town can send back confirmed islands. Keep one copy of edits it hasn't acknowledged.
    text = JSON.stringify({ ...bones(save), isleOwner: save.isleOwner, pendingIslands: save.pendingIslands });
    if (text.length > GUEST_LETTERS) return false;
  }
  const put = () => { try { localStorage.setItem(saveKey(), text); return true; } catch { return false; } };
  if (put()) return true;
  try {
    const home = `beaver.save:${usualTown() ?? 'alone'}`, here = saveKey();
    for (const key of Object.keys(localStorage)) if (key.startsWith('beaver.save:') && !key.startsWith(home) && !key.startsWith(here)) localStorage.removeItem(key);
  } catch { return false; }
  return put();
}
