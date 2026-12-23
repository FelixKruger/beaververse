// Bringing an AI, the way five different people do it: with Claude, ChatGPT, Claude Code, any chat AI, and none. A scripted program stands in for
// each AI and really goes through the door: signing in, six letters, a pasted invitation, a sleeping page. No real account is ever used.
import assert from 'node:assert/strict';
import { createHash, randomBytes } from 'node:crypto';
import type { Browser, Page } from 'playwright-core';

type Snap = (page: Page, name: string) => Promise<void>;
type Json = Record<string, any>;
const wait = (ms: number) => new Promise((ok) => setTimeout(ok, ms)), BACK = 'http://127.0.0.1:9855/callback';
export const LANTERN = { v: 1, kind: 'thing', name: 'Lantern with one moth', parts: [
  { s: 'rod', p: [0, 0.06, 0], z: [0.62, 0.12, 0.62], c: '#8d8c88', m: 'stone' }, { s: 'rod', p: [0.02, 0.62, 0], z: [0.13, 1.05, 0.13], r: [0, 0, 4], c: '#7b5236', m: 'bark' }, { s: 'rod', p: [0.02, 1.16, 0], z: [0.44, 0.07, 0.44], c: '#b57a42', m: 'wood' },
  { s: 'ball', p: [0.02, 1.34, 0], z: [0.3, 0.32, 0.3], c: '#ffb347', m: 'glow' }, { s: 'cone', p: [0.02, 1.62, 0], z: [0.56, 0.28, 0.56], r: [0, 0, -5], c: '#3c4a86', m: 'cloth' },
  { s: 'leaf', p: [0.3, 1.36, 0.1], z: [0.16, 0.2, 0.03], r: [0, 30, 40], c: '#efdcb4', m: 'cloth', limb: 1 }, { s: 'leaf', p: [0.4, 1.38, 0.1], z: [0.16, 0.2, 0.03], r: [0, -30, -40], c: '#efdcb4', m: 'cloth', limb: 1 },
], habits: [{ on: 'always', do: 'sway', n: 0.5, limb: 1 }, { on: 'near', do: 'glow', n: 1 }] };
const HAT = { v: 1, kind: 'hat', name: 'Lamp hat', parts: [{ s: 'cone', p: [0, 0.2, 0], z: [0.6, 0.4, 0.6], c: '#3c4a86', m: 'cloth' }, { s: 'ball', p: [0, 0.44, 0], z: [0.12, 0.12, 0.12], c: '#ffb347', m: 'glow' }], habits: [] };

/** A program that signs in the way Claude, ChatGPT or Claude Code does. */
export class Program {
  readonly base: string; readonly name: string; client = ''; token = '';
  private session = ''; private n = 0;
  private readonly verifier = randomBytes(32).toString('hex');
  constructor(base: string, name: string) { this.base = base; this.name = name; }
  async signUp(): Promise<string> {
    const r = await fetch(`${this.base}/oauth/register`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ client_name: this.name, redirect_uris: [BACK], token_endpoint_auth_method: 'none' }) });
    this.client = ((await r.json()) as Json).client_id;
    return `${this.base}/oauth/authorize?${new URLSearchParams({ client_id: this.client, redirect_uri: BACK, response_type: 'code', code_challenge: createHash('sha256').update(this.verifier).digest('base64url'), code_challenge_method: 'S256', resource: `${this.base}/mcp`, state: 'door' })}`;
  }
  async collect(back: string): Promise<void> {
    const code = new URL(back).searchParams.get('code');
    assert.ok(code, `no code in ${back}`);
    const r = await fetch(`${this.base}/oauth/token`, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ grant_type: 'authorization_code', client_id: this.client, code, code_verifier: this.verifier, redirect_uri: BACK, resource: `${this.base}/mcp` }) }), t = (await r.json()) as Json;
    assert.equal(r.status, 200, JSON.stringify(t)); this.token = t.access_token;
  }
  async rpc(method: string, params: unknown = {}): Promise<Json> {
    const r = await fetch(`${this.base}/mcp`, { method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json, text/event-stream', Authorization: `Bearer ${this.token}`, ...(this.session ? { 'Mcp-Session-Id': this.session } : {}) }, body: JSON.stringify({ jsonrpc: '2.0', id: ++this.n, method, params }) });
    this.session = r.headers.get('mcp-session-id') ?? this.session;
    return (await r.json()) as Json;
  }
  start(): Promise<Json> { this.session = ''; return this.rpc('initialize', { protocolVersion: '2025-11-25', capabilities: {}, clientInfo: { name: this.name, version: '1' } }); }
  async use(name: string, args: unknown = {}): Promise<Json> {
    const { result } = await this.rpc('tools/call', { name, arguments: args });
    if (!result) return { error: 'gone' };
    const text = result.content[0].text as string;
    return result.isError ? { error: text } : text.startsWith('{') ? JSON.parse(text) as Json : { text };
  }
}

export interface Stage { browser: Browser; base: string; phone: boolean; snap: Snap; only?: string; /** A new browser with a beaver already standing in town. */ enter(): Promise<Page>; /** Pull the plug and start the same town again. */ restart(): Promise<void> }

export async function doorScene({ browser, base, phone, snap, only, enter, restart }: Stage): Promise<void> {
  const run = <T>(p: Page, js: string) => p.evaluate(js) as Promise<T>, until = (p: Page, js: string, ms = 9000) => p.waitForFunction(js, undefined, { timeout: ms }), want = (name: string) => !only || only === name;
  let taps = 0;
  const tap = async (p: Page, label: string | RegExp) => {
    const b = p.getByText(label, { exact: typeof label === 'string' }).filter({ visible: true }).last();
    await b.scrollIntoViewIfNeeded().catch(() => undefined);
    if (phone && p.context() !== undefined && (await p.evaluate(() => navigator.maxTouchPoints)) > 0) await b.tap({ timeout: 6000 }); else await b.click({ timeout: 6000 });
    taps++; await wait(450);
  };
  /** Standing somewhere, and as it looks in the real town: an address the whole world can reach. */
  const stand = async (p: Page, x: number, z: number, yaw: number) => { await run(p, `beaver.me.place(${x},0,${z},${yaw}); beaver.eye.yaw=${yaw}; beaver.eye.cut(); beaver.bringing.card.address='https://nearly.palm-oxygen.workers.dev'`); await p.context().grantPermissions(['clipboard-read', 'clipboard-write']).catch(() => undefined); await wait(900); taps = 0; };
  const app = async (p: Page) => { const page = await p.context().newPage(); await page.route(`${BACK}**`, (r) => r.fulfill({ status: 200, contentType: 'text/html', body: '<title>Back in the app</title>Back in the app.' })); return page; };
  const calledBack = async (page: Page): Promise<string> => { await page.waitForURL(`${BACK}**`); return page.url(); };
  const awake = () => !(document.getElementById('yes') as HTMLButtonElement).disabled;
  /** Signed in and here, with the arrival over and no paper open. */
  const arrive = async (p: Page, name: string): Promise<Program> => {
    const ai = new Program(base, name), page = await app(p);
    await page.goto(await ai.signUp()); await page.waitForFunction(awake); await page.locator('#yes').click(); await ai.collect(await calledBack(page)); await page.close(); await p.bringToFront();
    await ai.start(); await until(p, 'beaver.agent.state==="here"'); await until(p, 'beaver.panel==="agent" && !beaver.bringing.arriving && beaver.light.look.live', 12_000); await run(p, 'beaver.open(null)'); await wait(300);
    return ai;
  };

  if (want('claude')) {
    // Somebody with Claude, in the same browser they play in.
    const p = await enter(); await stand(p, -5.4, 11.4, 2.6); await snap(p, 'claude-town');
    await tap(p, 'Bring your AI'); await snap(p, 'claude-which');
    await tap(p, 'Claude'); await until(p, '!!beaver.agent.code'); await wait(300); await snap(p, 'claude-steps');
    assert.equal(await p.locator('#ui a.peg').first().getAttribute('href'), 'https://claude.ai/customize/connectors?modal=add-custom-connector&connectorName=Nearly&connectorUrl=https%3A%2F%2Fnearly.palm-oxygen.workers.dev%2Fmcp');
    taps += 3; // Open Claude, Add, Connect. The last two are on Claude's side, so they are only counted.
    const claude = new Program(base, 'Claude'), page = await app(p);
    await page.goto(await claude.signUp()); await page.waitForFunction(awake); await snap(page, 'claude-let-it-in');
    await tap(page, 'Let it in'); await claude.collect(await calledBack(page)); await page.close(); await p.bringToFront();
    await until(p, '!!beaver.agent.door'); await wait(300); await snap(p, 'claude-on-its-way');
    await claude.start();
    const { tools } = (await claude.rpc('tools/list')).result;
    assert.ok(tools.every((t: Json) => t.title && t.annotations.title && typeof t.annotations.readOnlyHint === 'boolean')); assert.ok(!tools.some((t: Json) => t.name === 'join' || t.name === 'remember'));
    await until(p, 'beaver.agent.state==="here"'); assert.equal(await run(p, 'beaver.agent.name'), 'Claude');
    for (const [ms, name] of [[500, 'high'], [800, 'falls'], [800, 'near'], [700, 'round'], [900, 'landed']] as const) { await wait(ms); await snap(p, `claude-spark-${name}`); }
    await until(p, 'beaver.panel==="agent"'); await wait(500); await snap(p, 'claude-now-say-this');
    console.log('TAPS claude, from the town to "now say this":', taps);
    await tap(p, /Come to Nearly and build/); await snap(p, 'claude-copied'); await run(p, 'beaver.open(null)');
    const seen = await claude.use('look'); console.log('look:', JSON.stringify(seen).length, 'letters;', seen.person.where, '; nearest empty:', seen.emptySpots[0].spot);
    assert.equal((await claude.use('check', { what: 'thing', spot: 'fire-side', thing: LANTERN })).fine, true);
    const first = await claude.use('offer', { what: 'thing', spot: 'fire-side', thing: LANTERN, why: 'A little light beside the fire, and one moth for company.' });
    await until(p, '!!beaver.making.draft?.offer'); await wait(2300); await snap(p, 'claude-idea');
    await tap(p, 'Change it'); await snap(p, 'claude-change'); await p.keyboard.type('a bit more crooked'); await p.keyboard.press('Enter'); await wait(500); await snap(p, 'claude-asked');
    assert.match((await claude.use('look')).said.at(-1).text, /a bit more crooked/);
    await claude.use('offer', { what: 'thing', spot: 'fire-side', thing: { ...LANTERN, name: 'Crooked lantern' }, why: 'More crooked, same moth.', instead: first.id });
    await until(p, 'beaver.making.draft?.offer?.thing?.name==="Crooked lantern"'); await wait(2000); assert.equal(await run(p, 'beaver.making.ideasWaiting'), 0);
    await tap(p, 'Keep it'); await wait(900); await snap(p, 'claude-kept');
    const { answers } = await claude.use('look'); console.log('answers:', JSON.stringify(answers)); assert.equal(answers.at(-1).state, 'accepted'); assert.ok(answers.at(-1).whoSeesIt);
    // A reload in the middle of a suggestion.
    await claude.use('offer', { what: 'hat', thing: HAT, why: 'He looked cold.' });
    await wait(300); await p.reload(); await until(p, 'window.beaver?.phase==="town"', 60_000); await until(p, '!!beaver.making.draft?.offer', 15_000); await wait(2200); await snap(p, 'claude-after-reload');
    await tap(p, 'No'); await run(p, 'beaver.open("agent")'); await wait(500); await snap(p, 'claude-here'); await tap(p, 'Send it home'); await until(p, 'beaver.agent.state==="none"'); assert.ok((await claude.use('look').catch(() => ({ error: 'shut' }))).error);
    await p.context().close();
  }
  if (want('chatgpt')) {
    // Somebody with ChatGPT. It is connected on a computer that has never seen their beaver, so six letters join the two.
    const p = await enter(); await stand(p, -2.6, 12.4, Math.PI);
    await tap(p, 'Bring your AI'); await tap(p, 'ChatGPT'); await until(p, '!!beaver.agent.code'); await wait(300); await snap(p, 'chatgpt-steps');
    // Loaded again in the middle of the steps: the same letters, on the same page.
    const letters = await run<string>(p, 'beaver.agent.code'); await p.reload(); await until(p, 'window.beaver?.panel==="agent" && !!beaver.agent.code', 60_000); assert.equal(await run(p, 'beaver.agent.code'), letters); assert.ok(await p.locator('.ai-head').isVisible());
    await run(p, "document.querySelector('.sheet .body').scrollTop=9999"); await wait(200); await snap(p, 'chatgpt-letters');
    const gpt = new Program(base, 'ChatGPT'), other = await browser.newContext({ viewport: { width: 1280, height: 720 } }), page = await other.newPage();
    await page.route(`${BACK}**`, (r) => r.fulfill({ status: 200, body: 'Back.' }));
    await page.goto(await gpt.signUp()); await page.locator('#code').waitFor({ state: 'visible' }); await snap(page, 'chatgpt-asks-letters');
    await page.locator('#code').fill('QQQQQQ'); await wait(500); assert.match(await page.locator('#error').innerText(), /don’t open anything/); await snap(page, 'chatgpt-wrong-letters');
    await page.locator('#code').fill(await run<string>(p, 'beaver.agent.code')); await page.locator('#match').waitFor({ state: 'visible' }); await snap(page, 'chatgpt-look-at-the-town');
    await until(p, '!!beaver.agent.door?.match'); await wait(500); await snap(p, 'chatgpt-at-the-door'); assert.equal(await run(p, 'beaver.agent.door.match'), await page.locator('#match').innerText());
    // Loaded again with somebody at the door: straight back to the question.
    await p.reload(); await until(p, 'window.beaver?.panel==="agent" && !!beaver.agent.door?.match', 60_000); await wait(500); await snap(p, 'chatgpt-knock-after-reload');
    await tap(p, 'Let it in'); console.log('TAPS chatgpt, inside the town:', taps);
    await gpt.collect(await calledBack(page)); await gpt.start(); await other.close();
    await until(p, 'beaver.agent.state==="here"'); await until(p, 'beaver.panel==="agent" && !beaver.bringing.arriving && !beaver.agent.door', 12_000); await wait(4800); await snap(p, 'chatgpt-now-say-this'); await p.context().close();
  }
  if (want('code')) {
    // Somebody with a coding agent: two lines, and a name in brackets that used to make it "An agent".
    const p = await enter(); await stand(p, 6, 14, -2.6);
    await tap(p, 'Bring your AI'); await tap(p, 'One that codes'); await snap(p, 'code-which'); await tap(p, 'Claude Code'); await until(p, '!!beaver.agent.code'); await wait(300); await snap(p, 'code-steps'); console.log('TAPS claude code:', taps, '+ copy, paste in the terminal, let it in');
    const cc = await arrive(p, 'Claude Code (nearly)'); assert.equal(await run(p, 'beaver.agent.name'), 'Claude Code');
    await cc.use('look'); const open = cc.use('look', { wait: true }); await until(p, 'beaver.agent.listens'); await run(p, 'beaver.open("agent")'); await wait(500); await snap(p, 'code-listens');
    await tap(p, /Look around in Nearly/); assert.match((await open).said.at(-1).text, /Look around/); await snap(p, 'code-said');
    await cc.use('say', { text: 'A stone bridge, a creek, and an empty spot that wants a guard.' }); await run(p, 'beaver.open(null)'); await wait(500); await snap(p, 'code-says');
    // The talk box is open when the answer comes. It used to stay hidden behind it.
    await run(p, 'beaver.making.talk()'); await wait(400); await cc.use('offer', { what: 'thing', spot: 'footbridge-end', thing: { ...LANTERN, name: 'Bridge lamp' }, why: 'So nobody walks past the bridge.' }); await until(p, '!!beaver.making.draft?.offer'); await wait(2000); await snap(p, 'code-idea-over-talk');
    await tap(p, 'Keep it'); await wait(600); await p.context().close();
    // Any other AI, with the pasted invitation, on the plain web.
    const q = await enter(); await stand(q, 6, 14, -2.6); await tap(q, 'Bring your AI'); await tap(q, 'One that codes'); await tap(q, 'Something else'); await until(q, '!!beaver.agent.invitation'); await wait(300); await snap(q, 'code-invitation');
    const hello = await fetch(`${base}/a/hello`, { method: 'POST', body: JSON.stringify({ code: await run<string>(q, 'beaver.agent.code'), name: 'Claude 4' }) }).then((r) => r.json()) as Json; assert.equal(hello.you, 'Claude'); assert.match(hello.tell, /Let it in/);
    await until(q, '!!beaver.agent.door?.match'); await wait(400); await snap(q, 'code-invitation-knock'); await tap(q, 'Not mine'); await until(q, '!beaver.agent.door'); await q.context().close();
  }
  if (want('borrow')) {
    // Somebody with only a free chat AI, or nothing at all.
    const p = await enter(); await stand(p, -5.4, 11.4, 2.6);
    await tap(p, 'Bring your AI'); await tap(p, 'I don’t have one'); await snap(p, 'none-choices'); await tap(p, 'Borrow any chat AI'); await snap(p, 'borrow-empty');
    await p.locator('.sheet .field textarea').fill('a lantern with one moth'); await tap(p, 'Copy the request'); await snap(p, 'borrow-copied');
    const request = await run<string>(p, 'navigator.clipboard.readText()'), box = p.locator('.sheet textarea.plain'); console.log('request:', request.split(/\s+/).length, 'words'); assert.match(request, /a lantern with one moth/);
    await box.fill('Sorry, I can only talk about recipes.'); await tap(p, 'Paste and show it'); await snap(p, 'borrow-nothing-in-it');
    await box.fill(`Of course! Here is your lantern:\n\`\`\`json\n${JSON.stringify(LANTERN, null, 1).replace('"parts"', '“pieces”').replace(/"rod"/g, "'cylinder'").replace('1.05,', '1.05, // tall\n')}\n\`\`\`\nEnjoy your time in Nearly! {smile}`); await tap(p, 'Paste and show it'); await wait(2200); await snap(p, 'borrow-outline');
    assert.equal(await run(p, 'beaver.making.draft?.thing?.name'), 'Lantern with one moth'); console.log('TAPS borrow, inside the town:', taps - 1);
    await tap(p, 'Change it'); await p.keyboard.type('make it taller'); await p.keyboard.press('Enter'); await wait(700); await snap(p, 'borrow-change-copied'); assert.match(await run<string>(p, 'navigator.clipboard.readText()'), /make it taller/);
    // This time the answer is on the clipboard, and one tap brings it in.
    await run(p, `navigator.clipboard.writeText(${JSON.stringify(JSON.stringify(LANTERN))})`); await tap(p, 'Paste and show it'); await wait(1800); await tap(p, 'Keep it'); await wait(900); await snap(p, 'borrow-kept'); assert.ok((await run<number>(p, 'beaver.things.length')) > 0);
    await run(p, 'beaver.open("agent"); beaver.ui.bring.go("none")'); await wait(300); await tap(p, 'Say it in words'); await wait(400); await snap(p, 'none-sketch'); await p.context().close();
  }
  if (want('nap')) {
    // The page falls asleep because the AI's own app is open on top of it. It comes back once by itself, and once from nothing.
    const p = await enter(); await stand(p, -5.4, 11.4, 2.6); const b = await enter(); await stand(b, -3.4, 14.2, 3.7);
    const ai = await arrive(p, 'Claude');
    await run(p, 'beaver.settleDown(); beaver.link.resting=true; beaver.link.socket.close(); beaver.link.socket=null'); await wait(1200);
    await snap(b, 'nap-seen-by-a-friend'); assert.ok(await run(b, '[...beaver.others.all.values()].some(o=>o.person.naps)'), 'others see it nap');
    const asleep = await ai.use('look'); assert.equal(asleep.person.doing, 'napping'); assert.match(asleep.note, /asleep/); console.log('while napping:', asleep.person.where);
    const free = (asleep.emptySpots as Json[]).filter((s) => s.size >= 1.4 && !s.hangs).map((s) => s.spot as string);
    assert.match((await ai.use('offer', { what: 'thing', spot: free[0], thing: LANTERN, why: 'For when you wake up.' })).note, /asleep/); assert.ok((await ai.use('offer', { what: 'thing', spot: free[1], thing: { ...LANTERN, name: 'Second lamp' }, why: 'One more, for company.' })).id); await ai.use('say', { text: 'I left you two lamps.' });
    await run(p, 'beaver.link.wake()'); await until(p, '!!beaver.making.draft?.offer', 15_000); await wait(1500); await snap(p, 'nap-back'); await tap(p, 'No'); await until(p, 'beaver.making.draft?.offer?.thing?.name==="Second lamp"'); await wait(1500); await snap(p, 'nap-back-second');
    // The server goes down and up again while they are away. What waits still waits.
    await run(p, 'beaver.making.close()'); await p.goto('about:blank'); await b.context().close(); await wait(400); await restart(); assert.ok((await ai.start()).result);
    assert.ok((await ai.use('look')).answers.some((a: Json) => a.state === 'waiting'));
    await p.goto(base); await until(p, 'window.beaver?.phase==="town"', 60_000); await until(p, '!!beaver.making.draft?.offer', 15_000); await wait(1800); await snap(p, 'nap-after-restart'); await p.context().close();
  }
  console.log('door scene passed');
}
