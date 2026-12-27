import assert from 'node:assert/strict';
import { test } from 'node:test';
import { DataTexture, DataUtils, Vector3 } from 'three';
import { LOTS } from '../shared/far-places.ts';
import { HOME, PIECES, type Piece, type Placement } from '../shared/home.ts';
import { valleyMaps } from '../src/engine/land.ts';
import { tendGrass } from '../src/home/grounds.ts';
import { outline } from '../src/home/chalk.ts';
import { pieceShape } from '../src/home/pieces.ts';
import { roofRuns } from '../src/home/roofs.ts';
import { dryRun } from '../src/home/water.ts';
import { fullRow, packedRow } from '../tools/home-scene.ts';

test('the mill sluice feeds the spout and wheel, leaving the pond in place',()=>{
  const mill = fullRow()[8].parts;
  const dry = dryRun(mill,()=>false);
  assert.deepEqual(mill.filter(p=>dry.has(p.id)).map(p=>p.piece),['flume','spout','wheel']);
  assert.equal(dryRun(mill,()=>true).size,0);
});

test('a crosswise channel turns the corner but does not dry the next spring or the floor above',()=>{
  const parts: Placement[] = [
    {id:'a',piece:'gate',at:[0,0,0],turn:6},
    {id:'b',piece:'flume',at:[4,0,0],turn:0},
    {id:'c',piece:'wheel',at:[4,0,4],turn:0},
    {id:'d',piece:'wheel',at:[-4,0,0],turn:0},
    {id:'e',piece:'wheel',at:[4,4,4],turn:0},
  ];
  assert.deepEqual([...dryRun(parts,()=>false)],['b','c']);
});

test('the repair closes one continuous roof without swallowing a hole, a turn, or a different stain',()=>{
  const parts = fullRow()[0].parts;
  assert.equal(roofRuns(parts.filter(p=>p.id!=='roof-patch')).length,2);
  const [cap] = roofRuns(parts);
  assert.deepEqual([cap.width,cap.depth,cap.part.at],[3,3,[0,4,0]]);
  for (const change of [{turn:6},{paint:1}]) {
    assert.equal(roofRuns(parts.map(p=>p.id==='roof-patch'?{...p,...change}:p)).length,3);
  }
});

test('the full catalogue has usable surfaces, and each chalk plan is made of finite line segments',()=>{
  for (const name of Object.keys(PIECES) as Piece[]) {
    const shape = pieceShape(name,91);
    assert.ok(shape.index?.count,name);
    for (const attr of Object.values(shape.attributes)) assert.ok(attr.array.every(Number.isFinite),name);
    shape.dispose();
  }
  for (const plot of fullRow()) {
    const chalk = outline(LOTS[0],plot.parts,(_,p)=>new Vector3(...p).multiplyScalar(.5));
    const attr = chalk.attributes.position;
    assert.ok(attr.count>0 && attr.count%2===0 && attr.array.every(Number.isFinite));
    chalk.dispose();
  }
});

test('the stress scene actually fills 24 plots, the whole shelf and all 72 ornament slots',()=>{
  const row = packedRow(fullRow());
  assert.equal(row.length,24);
  const parts = row.flatMap(p=>p.parts);
  assert.equal(parts.length,24*HOME.pieces);
  assert.equal(parts.filter(p=>p.thing).length,24*HOME.ornaments);
  assert.deepEqual(new Set(parts.map(p=>p.piece)),new Set(Object.keys(PIECES)));
});

test('mowing clears all the plot floors and wears a path without changing the terrain',()=>{
  const terrain = valleyMaps.uRelief.value, paint = valleyMaps.uDye.value;
  const side=769, field=new Uint16Array(side*side*4).fill(DataUtils.toHalfFloat(1));
  const dye=new Uint8Array(field.length);
  valleyMaps.uRelief.value = new DataTexture(field,side,side);
  valleyMaps.uDye.value = new DataTexture(dye,side,side);
  try {
    tendGrass();
    for (const {x,z,yaw} of LOTS) {
      const index=(u:number,v:number)=>4*((Math.round(z+v*Math.cos(yaw)-u*Math.sin(yaw))+64)*side+384+Math.round(x+u*Math.cos(yaw)+v*Math.sin(yaw)));
      const centre=index(0,0);
      assert.equal(field[centre+3],0);
      assert.ok(field.slice(centre,centre+3).every(x=>x===DataUtils.toHalfFloat(1)));
      assert.ok(dye[index(0,14)+3]>0);
    }
    const version=valleyMaps.uRelief.value.version;
    tendGrass();
    assert.equal(valleyMaps.uRelief.value.version,version);
  } finally {
    valleyMaps.uRelief.value=terrain;
    valleyMaps.uDye.value=paint;
  }
});
