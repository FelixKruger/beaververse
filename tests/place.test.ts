import assert from 'node:assert/strict';
import { test } from 'node:test';
import { MemoryStore, Room } from '../shared/room.ts';
import { plainIsle } from '../shared/isle.ts';
import { PROTOCOL } from '../shared/protocol.ts';
import type { ToYou } from '../shared/protocol.ts';

function meet(friends: boolean) {
  const heard: Record<string, ToYou[]> = { a: [], b: [], c: [] };
  const room = new Room({ id: 'x', friends, store: new MemoryStore(), now: () => 1_000_000, send: (to, m) => heard[to]!.push(m) });
  const come = (c: string) => room.join(c, { t: 'hello', v: PROTOCOL, key: null, name: null, coat: { fur: 0, scarf: '#3c4a86', hat: null }, room: null });
  come('a'); come('b');
  const places = (c: string) => heard[c]!.filter((m) => m.t === 'place') as Extract<ToYou, { t: 'place' }>[];
  return { room, come, places };
}

test('a friend is sent the island you sailed to, and so is one who arrives later', () => {
  const { room, come, places } = meet(true), isle = { ...plainIsle(7), name: 'Up', door: 'link' as const };
  assert.equal(room.handle('a', { t: 'place', where: 'own:abc', isle }), null);
  assert.equal(places('b')[0]?.isle?.name, 'Up');
  assert.equal(places('a').length, 0, 'you do not need telling');
  come('c');
  assert.equal(places('c')[0]?.isle?.name, 'Up');
  room.handle('a', { t: 'place', where: null });
  assert.equal(places('b')[1]?.where, null);
});

test('strangers learn that you left, but are never sent an island you wrote', () => {
  const { room, places } = meet(false);
  room.handle('a', { t: 'place', where: 'own:abc', isle: plainIsle(7) });
  assert.equal(places('b')[0]?.where, 'away', 'not even which one');
  assert.equal(places('b')[0]?.isle, undefined);
});

test('nonsense places are refused', () => {
  const { room } = meet(true);
  for (const where of ['', '<b>', 'a b', 7, {}, 'x'.repeat(400)]) assert.notEqual(room.handle('a', { t: 'place', where }), null, String(where));
});
