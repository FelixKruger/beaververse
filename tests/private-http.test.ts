import assert from 'node:assert/strict';
import { test } from 'node:test';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { once } from 'node:events';
import { WebSocket } from 'ws';
import { open } from '../server/main.ts';
import { PROTOCOL } from '../shared/protocol.ts';
import { authorizationAttacks } from '../tools/authorization-attacks.ts';
import { plainIsle } from '../shared/isle.ts';
test('Node HTTP: named authorization attacks fail and a remembered invitation survives restart',async()=>{
  const dataDir=mkdtempSync(join(tmpdir(),'nearly-private-http-'));let town=await open({port:0,host:'127.0.0.1',dataDir,publicOrigin:null,seed:'none'});let ws:WebSocket|undefined;
  try{
    const messages:any[]=[];ws=new WebSocket(town.url.replace('http','ws')+'/live');ws.on('message',d=>messages.push(JSON.parse(String(d))));await once(ws,'open');
    const hear=async(t:string)=>{for(let i=0;i<400;i++){const at=messages.findIndex(m=>m.t===t);if(at>=0)return messages.splice(at,1)[0];await new Promise(r=>setTimeout(r,5));}throw Error('Missing '+t);};
    const say=(m:unknown)=>ws!.send(JSON.stringify(m));say({t:'hello',v:PROTOCOL,key:null,name:null,coat:null,room:null});const w=await hear('welcome');
    const attacks=await authorizationAttacks(town.url,w.key);assert.ok(attacks.length>=12);
    // The attacks press "yes" now and then, and the town says so. What follows is about somebody else.
    messages.length=0;
    say({t:'agent-invite'});const invite=await hear('agent');const joined=await fetch(town.url+'/a/hello',{method:'POST',body:JSON.stringify({code:invite.code,name:'Moth',form:{wings:4,hue:45,beat:3}})}).then(r=>r.json()) as any;await hear('agent');say({t:'agent-mine',yes:true});await hear('agent');say({t:'agent-remember'});
    const headers={Authorization:'Bearer '+joined.key};let key='';for(let i=0;i<10;i++){const returned=await fetch(town.url+'/a/remember',{headers}).then(r=>r.json()) as any;if(returned.key){key=returned.key;break;}await new Promise(r=>setTimeout(r,20));}assert.ok(key);
    await town.close();town=await open({port:0,host:'127.0.0.1',dataDir,publicOrigin:null,seed:'none'});
    assert.equal((await fetch(town.url+'/a/look',{headers:{Authorization:'Bearer '+key}})).status,200);
    messages.length=0;ws=new WebSocket(town.url.replace('http','ws')+'/live');ws.on('message',d=>messages.push(JSON.parse(String(d))));await once(ws,'open');say({t:'hello',v:PROTOCOL,key:w.key,name:null,coat:null,room:null});await hear('welcome');
    say({t:'isle-save',isle:plainIsle(7)});const island=(await hear('isles')).own[0].id;
    await fetch(town.url+'/a/look',{headers:{Authorization:'Bearer '+key}}).then(r=>r.json());
    const began=Date.now(),waiting=fetch(town.url+'/a/look?wait=1',{headers:{Authorization:'Bearer '+key}}).then(r=>r.json()) as Promise<any>;
    await new Promise(r=>setTimeout(r,25));say({t:'place',where:island});assert.equal((await waiting).person.place,island);assert.ok(Date.now()-began<2000,'sailing wakes the remembered agent within two seconds');
    const grants=await fetch(town.url+'/me/agents',{headers:{Authorization:'Bearer '+w.key}}).then(r=>r.json()) as any[];assert.equal(grants.length,1,'an approval that was never collected leaves nothing behind');
    const mine=grants.find(g=>g.name==='Moth');await fetch(town.url+'/me/agents',{method:'POST',headers:{Origin:town.url,Authorization:'Bearer '+w.key,'Content-Type':'application/json'},body:JSON.stringify({id:mine.id})});assert.equal((await fetch(town.url+'/a/look',{headers:{Authorization:'Bearer '+key}})).status,401);
  }finally{ws?.terminate();await town.close();rmSync(dataDir,{recursive:true,force:true,maxRetries:5,retryDelay:100});}
});
