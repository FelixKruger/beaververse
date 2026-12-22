import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import type { ToRoom } from '../shared/protocol.ts';
import type { Game } from '../src/game/game.ts';
import { Sailing } from '../src/game/sailing.ts';
import { loadSave } from '../src/game/save.ts';

/** A page at an address, with whatever this browser has kept. */
function at<T>(href: string, kept: Record<string, string>, run: () => T): T {
  const names = ['matchMedia', 'localStorage', 'location', 'document'] as const, was = names.map((n) => Object.getOwnPropertyDescriptor(globalThis, n));
  const now = { matchMedia: () => ({ matches: false }), localStorage: { getItem: (k: string) => kept[k] ?? null }, location: new URL(href), document: { querySelector: () => null } };
  for (const n of names) Object.defineProperty(globalThis, n, { value: now[n], configurable: true, writable: true });
  try { return run(); } finally { names.forEach((n, i) => { if (was[i]) Object.defineProperty(globalThis, n, was[i]!); else Reflect.deleteProperty(globalThis, n); }); }
}

test('a real save written by the previous save module migrates without losing its island or preferences', () => {
  const text = readFileSync(new URL('./fixtures/old-browser-save.json', import.meta.url), 'utf8'), old = JSON.parse(text);
  const save = at('http://localhost:4173/', { 'beaver.save': text }, loadSave);
  assert.equal(save.islands.length, 1);
  assert.deepEqual(save.islands[0]!.isle, old.isle);
  assert.equal(save.islands[0]!.isle.door, 'link');
  assert.deepEqual(save.done, old.done);
  assert.deepEqual(save.settings, old.settings);
  assert.equal(save.rode, true);
});

test('a link to somebody else’s town starts a new beaver there, and never hands over yours', () => {
  const text = JSON.stringify({ key: 'mine-mine-mine-mine-mi', name: 'Mine' }), kept = { 'beaver.save': text, 'beaver.save:https://home.example': text };
  assert.equal(at('https://home.example/', kept, loadSave).key, 'mine-mine-mine-mine-mi');
  for (const href of ['https://home.example/?server=https://trap.example', 'https://home.example/?server=http://home.example', 'https://home.example/?server=https://home.example.trap.example']) {
    const save = at(href, kept, loadSave);
    assert.equal(save.key, null, href);
    assert.equal(save.name, null, href);
  }
});

test('an incoming list does not erase unsynced work, and reconnect keeps the server and browser versions', () => {
  const old = JSON.parse(readFileSync(new URL('./fixtures/old-browser-save.json', import.meta.url), 'utf8'));
  const local = { id: 'iabcdefghjk', isle: old.isle, at: 1 };
  const save = { ...old, islands: [local], pendingIslands: [local], removed: null }, sent: ToRoom[] = [];
  const game = { save, keep() {}, refresh() {}, link: { send: (m: ToRoom) => sent.push(m) }, ui: { line() {} } } as unknown as Game;
  const sailing: Sailing = Object.assign(Object.create(Sailing.prototype), { game, selected: local.id, where: null });
  sailing.sync([], null);
  assert.equal(save.islands[0]!.isle.name, 'Old Harbour');
  const server = { ...local, at: 2, isle: { ...old.isle, name: 'New Harbour' } };
  sailing.sync([server], null, true);
  assert.ok(save.islands.some((i: typeof local) => i.isle.name === 'New Harbour'));
  assert.ok(save.islands.some((i: typeof local) => i.isle.name === 'Old Harbour'));
  assert.ok(sent.some((m) => m.t === 'isle-act' && m.action === 'new' && m.isle?.name === 'Old Harbour'));
});
