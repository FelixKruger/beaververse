import assert from 'node:assert/strict';
import { test } from 'node:test';
import { plainIsle } from '../shared/isle.ts';
import { makeShape } from '../shared/isle-land.ts';
import { IsleGround, isleUniforms } from '../src/isle/ground.ts';
import { BufferAttribute, BufferGeometry, Group, Mesh } from 'three';
import { EarthField } from '../shared/earth.ts';
import { rooted } from '../src/isle/roots.ts';
import type { Props } from '../src/isle/props.ts';

test('sculpting floating land preserves its underside instead of collapsing it into the top', () => {
  const isle = plainIsle(41); isle.land.shape = 'cloud';
  const ground = new IsleGround(makeShape(isle), isleUniforms(), null), p = ground.mesh.geometry.getAttribute('position');
  const before = Float32Array.from({ length: p.count }, (_, i) => p.getY(i));
  ground.sculpt(() => 0.3);
  for (let i = 0; i < p.count; i++) assert.ok(Math.abs(p.getY(i) - before[i]! - 0.3) < 0.0001);
  ground.dispose();
});
test('rooted scenery reaches the same seats live and after reloading shaped land', () => {
  const e = new EarthField(plainIsle(41)), cell = e.cell(-8, -5), [x, z] = e.point(cell);
  const props = () => { const group = new Group(), geometry = new BufferGeometry(); geometry.setAttribute('position', new BufferAttribute(new Float32Array([x, 3, z, x + 0.1, 3, z, x, 3, z + 0.1]), 3)); const m = new Mesh(geometry); m.name = 'stones and timber'; group.add(m); return { group, solids: [{ x, z, y0: 1, y1: 3, r: 0.5 }], lamps: [{ x, y: 4, z, radius: 3, color: [1, 1, 1], phase: 0 }] } as Props; };
  const live = props(), move = rooted(live, e); e.apply({ cells: [[cell, -100]] }); move();
  const reloaded = props(); rooted(reloaded, e)();
  const positions = (p: Props) => (p.group.children[0] as Mesh).geometry.getAttribute('position').array;
  assert.deepEqual(positions(live), positions(reloaded)); assert.deepEqual(live.solids, reloaded.solids); assert.deepEqual(live.lamps, reloaded.lamps);
});
test('finishing a landscape transition retains its sculpted height', () => {
  const isle = plainIsle(41), old = new IsleGround(makeShape(isle), isleUniforms(), null); isle.land.height = 9;
  const ground = new IsleGround(makeShape(isle), isleUniforms(), old.field), p = ground.mesh.geometry.getAttribute('position');
  ground.sculpt(() => 0.4); const target = Float32Array.from({ length: p.count }, (_, i) => p.getY(i));
  ground.morph(0.5); ground.morph(1);
  for (let i = 0; i < p.count; i++) assert.ok(Math.abs(p.getY(i) - target[i]!) < 0.0001);
  old.dispose(); ground.dispose();
});
