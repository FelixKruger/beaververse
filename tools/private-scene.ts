// Disposable, muted browser proof. No agent account, configuration or existing profile is used.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import type { Page } from 'playwright-core';
import { sdkProbe } from './mcp-sdk.ts';
import { publicMetadataProbe } from './authorization-attacks.ts';
import { readVaultZip } from '../shared/vault.ts';
import { readFileSync, mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
export async function privateScene(a: Page, base: string, scene: string, snap: (page: Page, name: string) => Promise<void>): Promise<{access:string;refresh:string;client:string}|undefined> {
  if(scene==='notebook'){
    await a.evaluate('beaver.save.done.push("looks");beaver.slipIn();beaver.open("notebook")');
    await a.getByText('New note',{exact:true}).click();
    await a.getByLabel('Note title',{exact:true}).fill('Pond');await a.getByLabel('Your words',{exact:true}).fill('# By the water\nA place for **quiet** ideas.\n[[Plans]]');await a.getByText('Keep note',{exact:true}).click();
    await a.getByText('Edit',{exact:true}).waitFor();await snap(a,'notebook-read');
    await a.getByText('Plans',{exact:true}).click();await a.getByLabel('Your words',{exact:true}).fill('Try a small creek wheel.\n[[Pond]]');await a.getByText('Keep note',{exact:true}).click();await snap(a,'notebook-links');
    await a.waitForFunction(()=>!JSON.parse(localStorage.getItem(Object.keys(localStorage).find(k=>k.startsWith('beaver.save:'+location.origin+':notes'))!)!).pending.length);
    const download=a.waitForEvent('download');await a.getByText('Download my notebook',{exact:true}).click();const zip=await download,files=readVaultZip(readFileSync((await zip.path())!));assert.ok(files.some(f=>f.name==='Pond.md'&&f.text.includes('[[Plans]]')));
    const folder=mkdtempSync(join(tmpdir(),'nearly-vault-'));try{for(const f of files)writeFileSync(join(folder,f.name),f.text);await a.locator('input[type=file]').setInputFiles(folder);await a.waitForFunction(()=>!JSON.parse(localStorage.getItem(Object.keys(localStorage).find(k=>k.startsWith('beaver.save:'+location.origin+':notes'))!)!).pending.length);}finally{rmSync(folder,{recursive:true,force:true});}
    await a.getByText('Edit',{exact:true}).click();await a.getByLabel('Your words',{exact:true}).fill('Words from the first tab.\n[[Pond]]');
    const second=await a.context().newPage();try{await second.goto(base);await second.waitForFunction('window.beaver?.town.built',undefined,{timeout:60000});await second.evaluate('beaver.save.done.push("looks");beaver.slipIn();beaver.open("notebook")');await second.getByText('Plans',{exact:true}).click();await second.getByText('Edit',{exact:true}).click();await second.getByLabel('Your words',{exact:true}).fill('Words from the second tab.\n[[Pond]]');await second.getByText('Keep note',{exact:true}).click();await second.waitForFunction(()=>!JSON.parse(localStorage.getItem(Object.keys(localStorage).find(k=>k.startsWith('beaver.save:'+location.origin+':notes'))!)!).pending.length);await a.getByText('Keep note',{exact:true}).click();await a.waitForFunction(()=>{const b=JSON.parse(localStorage.getItem(Object.keys(localStorage).find(k=>k.startsWith('beaver.save:'+location.origin+':notes'))!)!);return !b.pending.length&&b.book.notes.some((n:any)=>n.text.includes('first tab'))&&b.book.notes.some((n:any)=>n.text.includes('second tab'));});}finally{await second.close();}
    // Offline editing and a different tab's unseen edit both survive a later join.
    await a.context().setOffline(true);await a.getByText('Edit',{exact:true}).click();await a.getByLabel('Your words',{exact:true}).fill('Try a small creek wheel.\n[[Pond]]\nKeep a seat for a friend.');await a.getByText('Keep note',{exact:true}).click();
    await a.getByText('Undo last change',{exact:true}).click();await a.getByText('Edit',{exact:true}).click();await a.getByLabel('Your words',{exact:true}).fill('Try a small creek wheel.\n[[Pond]]\nKeep a seat for a friend.');await a.getByText('Keep note',{exact:true}).click();
    await snap(a,'notebook-offline');await a.context().setOffline(false);
    await a.waitForFunction(()=>!JSON.parse(localStorage.getItem(Object.keys(localStorage).find(k=>k.startsWith('beaver.save:'+location.origin+':notes'))!)!).pending.length,{},{timeout:15000});
    await a.getByText('Forget me in this town',{exact:true}).click();await snap(a,'forget-choice');return;
  }
  await a.evaluate('beaver.open("agent")');await snap(a,'connect-choice');
  const verifier='q'.repeat(64),challenge=createHash('sha256').update(verifier).digest('base64url');
  const client=await fetch(base+'/oauth/register',{method:'POST',body:JSON.stringify({client_name:'Moth fixture',redirect_uris:['http://127.0.0.1/callback'],token_endpoint_auth_method:'none'})}).then(r=>r.json()) as any;
  const q=new URLSearchParams({client_id:client.client_id,redirect_uri:'http://127.0.0.1:9855/callback',response_type:'code',code_challenge:challenge,code_challenge_method:'S256',resource:base+'/mcp',state:'browser-fixture'});
  const page=await a.context().newPage();const errors:string[]=[];page.on('pageerror',e=>errors.push(e.message));
  try{
    await page.route('http://127.0.0.1:9855/callback**',r=>r.fulfill({status:200,body:'The light may return.'}));await page.goto(base+'/oauth/authorize?'+q);await page.getByText('Let it in',{exact:true}).waitFor();await page.waitForFunction(()=>!(document.getElementById('yes') as HTMLButtonElement).disabled);await snap(page,'oauth-approval');
    assert.equal(await page.locator('#person').textContent(),await a.evaluate('"For "+beaver.name'));
    await page.getByText('Let it in',{exact:true}).click();await page.waitForURL('http://127.0.0.1:9855/callback**');const back=new URL(page.url());assert.equal(back.searchParams.get('state'),'browser-fixture');
    const token=await fetch(base+'/oauth/token',{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded'},body:new URLSearchParams({grant_type:'authorization_code',client_id:client.client_id,code:back.searchParams.get('code')!,code_verifier:verifier,redirect_uri:q.get('redirect_uri')!,resource:base+'/mcp'})}).then(r=>r.json()) as any;assert.ok(token.access_token);
    const headers:Record<string,string>={Authorization:'Bearer '+token.access_token,'Content-Type':'application/json'};let next=0;
    const rpc=async(method:string,params:unknown={})=>{const r=await fetch(base+'/mcp',{method:'POST',headers,body:JSON.stringify({jsonrpc:'2.0',id:++next,method,params})});const session=r.headers.get('mcp-session-id');if(session)headers['Mcp-Session-Id']=session;assert.equal(r.status,200);return r.json() as any;};
    await rpc('initialize',{protocolVersion:'2026-07-28'});await rpc('tools/call',{name:'look'});await a.waitForFunction('beaver.agent.state==="here"');await a.evaluate('beaver.open("agent")');await snap(a,'remembered-agent');
    const off=await rpc('tools/call',{name:'note_search',arguments:{query:''}});assert.equal(off.result.isError,true);
    await a.evaluate('beaver.open("notebook")');await a.getByLabel('Let my AI agents read and write notes',{exact:true}).check();await a.waitForFunction(()=>JSON.parse(localStorage.getItem(Object.keys(localStorage).find(k=>k.startsWith('beaver.save:'+location.origin+':notes'))!)!).book.agent);
    const written=await rpc('tools/call',{name:'note_write',arguments:{id:'agent-memory',title:'For next time',text:'We like the quiet bank.\n[[Pond]]',base:0}});assert.ok(!written.result.isError);await a.getByText('For next time',{exact:true}).click({timeout:10000});await snap(a,'agent-memory');
    await a.getByText('Undo last change',{exact:true}).click();await a.waitForFunction(()=>!JSON.parse(localStorage.getItem(Object.keys(localStorage).find(k=>k.startsWith('beaver.save:'+location.origin+':notes'))!)!).book.notes.some((n:any)=>n.id==='agent-memory'));
    assert.deepEqual(errors,[]);
    if(process.argv.includes('--sdk')){await sdkProbe(a,base);await publicMetadataProbe(base);console.log('Public Codex and ChatGPT CIMD documents accepted with their exact published redirects.');}
    return {access:token.access_token,refresh:token.refresh_token,client:client.client_id};
  }finally{await page.close();}
}
