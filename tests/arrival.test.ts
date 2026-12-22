import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Arrival } from '../src/game/arrival.ts';
test('progress never goes backwards and completes only on finish',()=>{
 const a=new Arrival();assert.equal(a.advance(0.3),0.3);assert.equal(a.advance(0.1),0.3);assert.equal(a.ready,false);a.finish();assert.equal(a.progress,1);assert.equal(a.ready,true);
});
test('an early ride or quiet press waits and the latest request wins',()=>{
 const a=new Arrival();a.request('ride');assert.equal(a.ready,false);a.request('quiet');a.finish();assert.equal(a.requested,'quiet');assert.equal(a.ready,true);
});
