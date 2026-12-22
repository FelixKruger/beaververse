import test from 'node:test';
import assert from 'node:assert/strict';
import { Taste } from '../src/play/taste.ts';
import { arrive, blank, carveGift, forget, land, motives, notice, reason, unwrap } from '../src/play/gift-recipes.ts';
import { gate } from '../tools/night/gates.ts';

const hour = 3600000, now = new Date(2026,5,9,10).getTime();
const visit = (age = 5*hour) => {
  const m = blank('local');
  m.left = now-age;
  notice(m.visit,'sit','');
  notice(m.visit,'slap','');
  return m;
};
const returnTo = (m: ReturnType<typeof blank>, at = now) => arrive(m,at,'#305679',37,()=>true);

test('five hours away, once per local day, no first visit or clock reversal',()=>{
  for(const age of [-hour,0,5*hour-1,now]) {
    const m = visit(age); returnTo(m);
    assert.equal(m.parcel,undefined);
  }
  const m = visit(); returnTo(m);
  assert.ok(unwrap(m,now));
  assert.equal(unwrap(m,now),undefined);
  m.visit = visit().visit;
  returnTo(m,now+6*hour);
  assert.equal(m.parcel,undefined);
  m.visit = visit().visit;
  returnTo(m,now+24*hour);
  assert.ok(unwrap(m,now+24*hour));
  assert.equal(m.opened,2);
});

test('silence, a single action, a bystander bell or a rejected leaning gives nothing',()=>{
  const m = blank('local');
  m.left = now-6*hour;
  returnTo(m);
  assert.equal(m.parcel,undefined);
  for(let i=0;i<5;i++) notice(m.visit,'slap','');
  notice(m.visit,'bell','');
  returnTo(m,now+24*hour);
  assert.equal(m.parcel,undefined);
  m.visit=visit().visit;
  arrive(m,now+48*hour,'#456789',1,id=>id!=='water');
  assert.equal(m.parcel,undefined);
});

test('each tag states the observed action and count and every recipe passes the town gate',()=>{
  const said: Record<keyof typeof motives,string> = {
    willow:'visited the willow', sit:'sat down', 'ring-log':'rang the same log', slap:'slapped your tail',
    rally:'sent the ring back', swim:'ended up in the water', chew:'stopped to chew', how:'asked how things work',
    'look-close':'leaned in to look', compose:'wrote ideas down', dock:'went to look at the boats',
    'leave-town':'went past the edge of town', nook:'went behind the waterfall', steward:'asked Bramble things',
  };
  const names = new Set<string>();
  for(const key of Object.keys(said) as (keyof typeof motives)[]) {
    const m = visit();
    m.visit=blank('').visit;
    let clock=0;
    const taste = new Taste(undefined,()=>clock);
    taste.noticed=(d,id)=>notice(m.visit,d,id);
    const what=key==='ring-log' ? 'ring-log:oak:57' : key;
    for(let i=0;i<3;i++) { taste.saw(what); clock+=30000; }
    taste.saw(key==='sit'?'how':'sit');
    returnTo(m);
    const c = unwrap(m,now)!;
    assert.equal(reason(c),'Because you '+said[key]+' three times.');
    names.add(carveGift(c).name);
    for(const last of ['town','island','carry'] as const) {
      const t = carveGift({...c,last,stitches:6});
      assert.deepEqual(gate(t,null,[]).why,[],t.name);
      assert.ok(t.habits.some(h=>h.on==='touch'));
    }
  }
  assert.equal(names.size,14);
});

test('the same slot can hold a different log, and the chosen pitch survives a reload',()=>{
  const m=blank('local'); m.left=now-6*hour;
  let clock=0;
  const taste = new Taste(undefined,()=>clock);
  taste.noticed=(d,id)=>notice(m.visit,d,id);
  for(const id of ['a:50','b:69','b:69','a:50','b:69','b:69']) {
    taste.saw('ring-log:'+id); taste.saw('ring-log:'+id);
    clock+=310;
  }
  taste.saw('chew');
  returnTo(m);
  const cut=unwrap(JSON.parse(JSON.stringify(m)),now)!;
  assert.equal(reason(cut),'Because you rang the same log four times.');
  assert.equal(carveGift(cut).habits[0]!.n,69);
  assert.notDeepEqual(carveGift(cut),carveGift({...cut,other:'swim'}));
});

test('only the seventh opening is the egg. Old shores wait, a new one keeps a single resident',()=>{
  const m=visit();
  land(m,'old');
  for(let day=0;day<8;day++) {
    const at=now+day*24*hour;
    m.visit=visit().visit; returnTo(m,at);
    const cut=unwrap(m,at)!;
    assert.equal(cut.egg,day===6);
    assert.deepEqual(gate(carveGift(cut),null,[]).why,[]);
  }
  assert.equal(land(m,'old'),false);
  assert.equal(land(m,'new'),true);
  assert.equal(land(m,'newer'),false);
  assert.equal(m.nest?.where,'new');
  assert.deepEqual(gate(carveGift(m.nest!.cut,true),null,[]).why,[]);
  assert.equal(m.pocket.length,7);
});

test('stopping abandons the pending visit, clearing forgets the pocket, day and shores',()=>{
  const m=visit();
  land(m,'shore');
  returnTo(m);
  unwrap(m,now);
  m.visit=visit().visit;
  returnTo(m,now+24*hour);
  assert.ok(m.parcel);
  const stopped=forget(m,false);
  const t=new Taste();
  t.noticed=(key,id)=>notice(stopped.visit,key,id);
  t.stop();
  t.saw('sit'); t.saw('chew');
  assert.deepEqual(stopped.visit,blank('').visit);
  assert.equal(stopped.parcel,undefined);
  assert.equal(stopped.pocket.length,1);
  assert.deepEqual(forget(stopped,true),blank('local'));
  returnTo(m,now+24*hour+1);
  assert.equal(m.parcel,undefined);
});
