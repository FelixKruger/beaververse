import { Sailing } from '../src/game/sailing.ts';
import type { Game } from '../src/game/game.ts';
import type { ToRoom } from '../shared/protocol.ts';
﻿import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { loadSave } from '../src/game/save.ts';

test('a real save written by the previous save module migrates without losing its island or preferences', () => {
  const text = readFileSync(new URL('./fixtures/old-browser-save.json', import.meta.url), 'utf8'), old = JSON.parse(text);
  const wasMedia = globalThis.matchMedia, wasStorage = globalThis.localStorage;
  Object.assign(globalThis, { matchMedia: () => ({ matches: false }), localStorage: { getItem: () => text } });
  try {
    const save = loadSave();
    assert.equal(save.islands.length, 1);
    assert.deepEqual(save.islands[0]!.isle, old.isle);
    assert.equal(save.islands[0]!.isle.door, 'link');
    assert.deepEqual(save.done, old.done);
    assert.deepEqual(save.settings, old.settings);
    assert.equal(save.rode, true);
  } finally { Object.assign(globalThis, { matchMedia: wasMedia, localStorage: wasStorage }); }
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
