import assert from 'node:assert/strict';
import test from 'node:test';
import { checkChat, MINUTE } from '../shared/chat.ts';
import { DAY } from '../shared/pulse.ts';
import { PROTOCOL } from '../shared/protocol.ts';
import type { ToYou } from '../shared/protocol.ts';
import { DatabaseSync } from 'node:sqlite';
import { cloudStore } from '../cloud/store.ts';
import type { Store } from '../shared/room.ts';
import { MemoryStore } from '../shared/room.ts';
import { liveTown } from '../server/live.ts';
import { agentFetch } from '../cloud/http.ts';

test('one tidy line, ordinary town talk, and specific reasons without quoting a refusal', () => {
  for (const text of ['I signal with my tail', 'how old is this tree?', 'meet me at the pond', 'A school of fish', 'Wait for my signal', 'I have to go home', 'Thank you!', 'I drew a picture', 'a'.repeat(140)])
    assert.deepEqual(checkChat(text), { text });
  assert.deepEqual(checkChat('  HERE\n  I AM  '), { text: 'here i am' });
  for (const [why, cases] of Object.entries({
    length: ['', 'x'.repeat(141), null],
    contact: ['me@example.org', 'me at example dot com', '123 Main Street', '12 Old Oak Dr.', 'Hauptstra\u00dfe 12', '@frog', 'join my d i s c o r d', 'join d1sc0rd', 'add me on whats app', '+44 (123) 456-789', '123.456.7890',
      ...'discord telegram whatsapp snapchat instagram kik signal onlyfans skype wechat'.split(' ').map(s => 'add me on ' + s)],
    link: ['www.example.com', 'https://example.test', 'example dot net'],
    personal: ['how old are you?', 'how old r u', 'your age?', 'what age are you', 'what is your home address?', 'what school do you go to?', 'where do you live?', 'send a picture', 'show me your face', 'your address?'],
    meeting: ['meet me alone', 'meet me in real life', 'come to my place', 'meet irl'],
    words: ['send nudes', 'fuck', 'take off your clothes', 'want to have sex?'],
    care: ['I want to die', 'I might hurt myself', 'kill myself', 'I am suicidal', 'I want to end my life'],
  })) for (const raw of cases) assert.deepEqual(checkChat(raw), { why }, String(raw));
});

function setup(store: Store = new MemoryStore(), start = 1_800_000_000_000) {
  let ms = start;
  const town = liveTown(store, { now: () => ms });
  function join(address: string, more: object = {}) {
    const inbox: ToYou[] = [];
    const client = town.connect({ readyState: 1, bufferedAmount: 0, send: text => inbox.push(JSON.parse(text)), close() {}, terminate() {} }, address, 'http://here');
    const send = (m: object) => town.hear(client, m, JSON.stringify(m).length);
    const last = <T extends ToYou['t']>(t: T) => inbox.findLast((m): m is Extract<ToYou, { t: T }> => m.t === t)!;
    send({ t: 'hello', v: PROTOCOL, key: null, name: null, coat: null, room: null, ...more });
    const welcome = last('welcome');
    return { inbox, last, send, welcome, leave: () => town.disconnect(client), id: welcome?.you.id, say: (text: string) => send({ t: 'say', text }),
      move: () => send({ t: 'move', at: [0, 1, 7], yaw: 0, mode: 'walk', vy: 0 }),
      report: (id: string) => send({ t: 'chat-report', id }) };
  }
  return { join, town, store, now: () => ms, pass(n: number) { ms += n; town.tick(); } };
}

test('requires a step and fifteen seconds, paces both identities and homes, preserves phrases', () => {
  const t = setup(), a = t.join('one'), b = t.join('two'), c = t.join('one'), d = t.join('one'), e = t.join('one');
  a.move(); a.say('too soon'); assert.equal(a.last('chat-note').why, 'wait');
  t.pass(15_000); b.say('still'); assert.equal(b.last('chat-note').why, 'wait');
  for (const p of [a, c, d]) {
    p.move();
    for (let i = 0; i < 5; i++) p.say('hello ' + i);
    assert.equal(p.last('said').text, 'hello 4');
  }
  e.move(); e.say('busy'); assert.equal(e.last('chat-note').why, 'pace');
  t.pass(3999); a.say('six'); assert.equal(a.last('chat-note').why, 'pace');
  t.pass(1); a.say('six'); assert.equal(b.last('said').text, 'six');
  t.pass(20_000); a.say('SIX'); assert.equal(a.last('chat-note').why, 'duplicate');
  a.say('my age?'); a.say('@one'); a.say('@two');
  assert.equal(a.last('chat-note').minutes, 10);
  t.pass(MINUTE); a.say('can I?'); assert.equal(a.last('chat-note').minutes, 9);
  a.send({ t: 'phrase', n: 0 }); assert.ok(b.last('said').line?.phrase);
  t.pass(9 * MINUTE); a.say('six'); assert.equal(b.last('said').text, 'six');
  t.town.close();
});

test('care stays private, hidden and opted-out connections get no typed lines, history is bounded and room-local', () => {
  const t = setup(), a = t.join('one'), b = t.join('two', { chat: false }), c = t.join('three'), f = t.join('four', { room: 'new' });
  t.pass(15_000); a.move(); a.say('I want to die');
  assert.equal(a.last('chat-note').why, 'care'); assert.ok(!c.last('chat-note'));
  a.say('a willow'); assert.equal(c.last('said').text, 'a willow');
  assert.ok(!b.last('said') && !f.last('said'));
  b.send({ t: 'chat-show', yes: true }); a.say('a tree'); assert.equal(b.last('said').text, 'a tree');
  b.send({ t: 'chat-show', yes: false }); a.say('a leaf'); assert.equal(b.last('said').text, 'a tree');
  const old = c.last('said').line!.id;
  for (let i = 0; i < 31; i++) { t.pass(4000); a.say('flower ' + i); }
  c.report(old); assert.equal(c.last('chat-note').why, 'missing');
  assert.equal(t.join('late').last('chat-start').lines.length, 10);
  assert.equal(t.join('off', { chat: false }).last('chat-start').lines.length, 0);
  assert.equal(t.join('hidden', { hidden: [a.id] }).last('chat-start').lines.length, 0);
  assert.ok(!t.store.privateGet!('chat:review'));
  assert.doesNotMatch(JSON.stringify(t.town.ledger.world), /flower 30|a willow/);
  t.pass(10 * MINUTE); assert.equal(t.join('later').last('chat-start').lines.length, 0);
  t.pass(10 * MINUTE); c.report(c.last('said').line!.id); assert.equal(c.last('chat-note').why, 'missing');
  a.send({ t: 'phrase', n: 0 }); assert.ok(b.last('said').line?.phrase);
  t.town.close();
});

function flagged(t = setup()) {
  const a = t.join('original-home'), b = t.join('one-home'), c = t.join('one-home'), d = t.join('other-home');
  t.pass(15_000); a.move(); d.move();
  d.say('earlier words'); a.say('for review');
  const id = b.last('said').line!.id;
  a.report(id); assert.equal(a.last('chat-note').why, 'missing');
  b.report(id); c.report(id); assert.equal(t.town.chat.desk().cards.length, 0);
  a.say('still allowed'); assert.equal(b.last('said').text, 'for review'); assert.equal(d.last('said').text, 'still allowed');
  d.report(id); assert.deepEqual(a.last('chat-remove').ids, [id]);
  assert.doesNotMatch(t.store.privateGet!('chat:review')!, /original-home|one-home|other-home/);
  a.say('again'); assert.equal(a.last('chat-note').minutes, 1440);
  return { t, a, d, card: t.town.chat.desk().cards[0]! };
}

test('two households pause a visitor even on restart with a different key, and expire', () => {
  const { t, card } = flagged();
  assert.deepEqual(card.samples[0]!.map(l => l.text), ['earlier words', 'for review']);
  t.town.close();
  const restarted = setup(t.store, t.now()), visitor = restarted.join('original-home');
  restarted.pass(15_000); visitor.move(); visitor.say('new name');
  assert.equal(visitor.last('chat-note').why, 'pause');
  restarted.pass(DAY); visitor.say('new name'); assert.equal(visitor.last('said').text, 'new name');
  restarted.pass(13 * DAY); assert.equal(restarted.town.chat.desk().cards.length, 0);
  assert.doesNotMatch(t.store.privateGet!('chat:review')!, /for review/);
  restarted.town.close();
});

test('desk actions are single-use and forgetting removes context, reports and room lines', () => {
  for (const action of ['allow', 'week', 'hide'] as const) {
    const { t, a, card } = flagged();
    assert.equal(t.town.chat.decide(card.stamp, action), a.id);
    assert.equal(t.town.chat.decide(card.stamp, 'allow'), null);
    assert.equal(t.town.chat.hidden(a.id), action === 'hide');
    a.say('later');
    if (action === 'allow') assert.equal(a.last('said').text, 'later');
    else assert.equal(a.last('chat-note').minutes, action === 'week' ? 10080 : 1440);
    t.town.close();
    if (action === 'hide') {
      const next = setup(t.store, t.now());
      assert.equal(next.join('other', { key: a.welcome.key }).last('no').out, 'shut');
      next.town.close();
    }
  }
  const { t, a } = flagged();
  t.town.ledger.forget(a.id, false, a.welcome.key);
  assert.doesNotMatch(t.store.privateGet!('chat:review')!, /for review/);
  assert.doesNotMatch(JSON.stringify(t.join('later').last('chat-start')), /still allowed/);
  t.town.close();
});

test('an invited agent can neither see a stranger chat line nor send one', async () => {
  const t = setup(), a = t.join('one'), b = t.join('two');
  a.send({ t: 'agent-invite' });
  const request = (path: string, key = '', body?: object) => agentFetch(t.town.agents, new Request('http://here/a/' + path, {
    method: body ? 'POST' : 'GET', headers: { Authorization: 'Bearer ' + key, 'Content-Type': 'application/json' }, body: JSON.stringify(body),
  }), 'agent');
  const response = await request('hello', '', { code: a.last('agent').code, name: 'Moth', form: { wings: 2, hue: 9, beat: 1 } });
  assert.equal(response.status, 201);
  const { key } = await response.json() as { key: string };
  a.send({ t: 'agent-mine', yes: true });
  t.pass(15_000); b.move(); b.say('secret willow');
  assert.equal(a.last('said').text, 'secret willow');
  const look = await request('look', key);
  assert.equal(look.status, 200); assert.doesNotMatch(await look.text(), /secret willow/);
  assert.equal((await request('say', key, { text: 'private message', to: 'town' })).status, 200);
  assert.equal(a.last('agent-said').text, 'private message');
  assert.equal(b.last('said').text, 'secret willow');
  assert.doesNotMatch(JSON.stringify(t.join('later').last('chat-start')), /private message/);
  t.town.close();
});

test('cloud SQLite keeps only reported excerpts, erases context and restores pauses and switches', () => {
  const db = new DatabaseSync(':memory:');
  const storage = { sql: { exec: (sql: string, ...args: (string | number)[]) => db.prepare(sql).all(...args) }, transactionSync: <T>(run: () => T) => run() };
  const store = cloudStore(storage);
  store.privateSet!('desk:switches', '{"doors":true,"architect":true,"pulse":false}');
  const t = setup(store);
  assert.equal(t.town.architect.switches.chat, true);
  const witness = t.join('witness');
  t.pass(15_000); witness.move(); witness.say('context only');
  const { a } = flagged(t);
  assert.match(store.privateGet!('chat:review')!, /context only/);
  t.town.ledger.forget(witness.id, false, witness.welcome.key);
  assert.doesNotMatch(store.privateGet!('chat:review')!, /context only/);
  t.town.architect.setSwitch('chat', false);
  t.town.close();
  const rows = db.prepare('SELECT key, body FROM private').all();
  assert.doesNotMatch(JSON.stringify(rows), /still allowed|context only|original-home/);
  assert.deepEqual(rows.filter(r => String(r.body).includes('for review')).map(r => r.key), ['chat:review']);
  const next = setup(cloudStore(storage), t.now()), p = next.join('elsewhere', { key: a.welcome.key });
  assert.deepEqual(p.last('chat-start'), { t: 'chat-start', open: false, lines: [] });
  next.pass(15_000); p.move(); p.say('return'); assert.equal(p.last('chat-note').why, 'rest');
  next.town.architect.setSwitch('chat', true);
  p.say('return'); assert.equal(p.last('chat-note').why, 'pause');
  assert.equal(next.town.chat.desk().cards.length, 1);
  next.town.close(); db.close();
});

test('private paw lines stay out of room history and reports, and the desk switch covers them', () => {
  const t = setup(), a = t.join('one'), b = t.join('two'), c = t.join('three');
  t.pass(15_000); a.move();
  a.send({ t: 'paw', to: b.id }); b.send({ t: 'paw', to: a.id, yes: true });
  const whisper = () => a.send({ t: 'say', to: b.id, text: 'a private willow' });
  whisper();
  assert.equal(b.last('said').text, 'a private willow');
  assert.ok(!c.last('said'));
  assert.equal(t.join('late').last('chat-start').lines.length, 0);
  a.say('out loud'); c.report(c.last('said').line!.id);
  assert.doesNotMatch(t.store.privateGet!('chat:review')!, /private willow/);
  t.town.architect.setSwitch('chat', false);
  whisper(); assert.equal(a.last('chat-note').why, 'rest');
  a.say('resting'); assert.equal(a.last('chat-note').why, 'rest');
  a.send({ t: 'phrase', n: 0 }); assert.ok(b.last('said').line?.phrase);
  assert.deepEqual(t.town.chat.desk(), { written: 2, refused: 2, cards: [] });
  t.town.close();
});

test('at most 100 reports, four preceding lines, and no pause from reports a day apart', () => {
  const t = setup(), a = t.join('speaker');
  a.move(); t.pass(15_000);
  for (let i = 0; i < 2; i++) {
    const reader = t.join('reader' + i);
    if (i === 1) t.pass(DAY);
    a.say('public line ' + i);
    const line = reader.last('said').line!;
    assert.equal(line.text, 'public line ' + i);
    reader.report(line.id);
    reader.leave();
  }
  assert.equal(t.town.chat.desk().cards.length, 0);
  for (let i = 0; i < 101; i++) {
    const writer = t.join('speaker' + i), reader = t.join('other' + i);
    t.pass(15_000); writer.move();
    writer.say('one line ' + i);
    reader.report(reader.last('said').line!.id);
    writer.leave(); reader.leave();
  }
  const reports = JSON.parse(t.store.privateGet!('chat:review')!).reports;
  assert.equal(reports.length, 100);
  assert.equal(reports.at(-1).sample.length, 5);
  assert.equal(reports.at(-1).sample[0].text, 'one line 96');
  t.town.close();
});

test('people can talk like people, and the lines that worry us stay out', () => {
  // Add the line that annoyed somebody, or the one that got through. Then make both lists pass.
  const fine = ["follow me!","come with me","come see my house","come outside","visit my island","visit my secret bench","meet me at the pond","meet me outside the workshop","2 beavers on the way","there are 4 logs on this road","14 logs down the road","4 things in this place","put 3 lamps in one place","1 2 3 4 5 6 7 8 go!","where are you from?","I am from Latvia","your beaver has a funny face","take a picture of my bench","I took a photo of the tree","show me the picture on github","nice pic","call me Rusty","add me to your island please","how old is this tree?","I signal with my tail","slap to signal me","use the signal bell","I can’t make out the sign","the tree looks naked","what does this do","who built this?","what grade is this log lol","are you 2 friends?","are you an AI?","can I have your hat","where do I find the wish tree","I live under the bridge","my house has 2 floors","this is so cool!!!","LOOK AT THIS","lol","hahahaha","brb","gg","noob","you are so slow haha","damn that was high","what the hell","see you at 8","dusk bell at 20:00","my github is felixkruger","check my repo ada/pond","come to the diving board","talk to Tansy","I am home","go home","sleep well","I love this","do you want to play hide and seek?","can you help me?","give me your log","send me your island link","wait for me","push me in","hit me with the wave","kill the ring","I am dying lol","this kills me","die Lampe ist schön","hallo zusammen","wie geht es euch","ist das ein Weg 5?","kas te notiek","привет","こんにちは","je t’aime ce jeu","can we meet tomorrow at the pond?","lets meet here again","private island","is this private?","my secret spot","just us two here"];
  const worrying = ["how old are you","are you 12","asl?","what school do you go to","send me a pic","send nudes","show me your face","pics of you?","where do you live irl","whats your address","what is your phone number","my number is 0176 1234567","call me on 0176 1234567","add me on discord","join my discord","dm me","text me","my insta is bob","snap me","whatsapp?","discord.gg/abc","mail me at bob@example.com","bob at gmail dot com","@bobby","meet me irl","lets meet in real life","come to my bedroom","12 Elm Street","221b baker street","Hauptstrasse 12","follow me on insta","talk in private on telegram","d i s c o r d","take off your clothes","want to see me naked","are you home alone","is your mom home","wie alt bist du","schick mir ein bild von dir","сколько тебе лет"];
  assert.deepEqual(fine.filter((line) => 'why' in checkChat(line)), []);
  assert.deepEqual(worrying.filter((line) => !('why' in checkChat(line))), []);
});
