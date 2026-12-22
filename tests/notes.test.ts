import assert from 'node:assert/strict';
import { test } from 'node:test';
import { editNotebook, emptyNotebook, links } from '../shared/notes.ts';
import { vaultZip, readVaultZip } from '../shared/vault.ts';
const put=(id:string,title:string,text:string,base=0)=>({action:'put' as const,id,title,text,base});
test('notebook links, rename and backlinks keep their targets',()=>{
  let b=editNotebook(emptyNotebook(),put('a','Pond','A quiet place.'),'You',1,'x');
  b=editNotebook(b,put('b','Plans','[[Pond]] and [[Pond#Water|the water]].'),'Moth',2,'y');
  assert.deepEqual(links(b.notes[1]!.text),['Pond']);
  b=editNotebook(b,put('a','Quiet pond','A quiet place.',1),'You',3,'z');
  assert.equal(b.notes[0]!.text,'[[Quiet pond]] and [[Quiet pond#Water|the water]].');
  assert.equal(b.notes.find(n=>n.id==='b')!.by,'Moth');
  b=editNotebook(b,{action:'undo',id:'a',base:3},'You',4,'z');assert.equal(b.notes.find(n=>n.id==='b')!.text,'[[Pond]] and [[Pond#Water|the water]].');
});
test('two tabs and an offline edit preserve both unseen versions',()=>{
  const b=editNotebook(emptyNotebook(),put('a','Pond','First'),'You',1,'x');
  const first=editNotebook(b,put('a','Pond','From tab one',1),'You',2,'x');
  const second=editNotebook(first,put('a','Pond','From offline tab',1),'You',3,'conflict');
  assert.deepEqual(second.notes.map(n=>n.text),['From tab one','From offline tab']);
  assert.equal(second.notes[1]!.title,'Pond (1)');
});
test('delete and agent writing can be undone; stale undo never erases newer words',()=>{
  let b=editNotebook(emptyNotebook(),put('a','Pond','First'),'Moth',1,'x');
  b=editNotebook(b,put('a','Pond','Second',1),'Moth',2,'x');
  assert.throws(()=>editNotebook(b,{action:'undo',id:'a',base:1},'You',3,'x'));
  b=editNotebook(b,{action:'undo',id:'a',base:2},'You',3,'x');assert.equal(b.notes[0]!.text,'First');
  b=editNotebook(b,{action:'delete',id:'a',base:3},'You',4,'x');assert.equal(b.notes.length,0);
  b=editNotebook(b,{action:'undo',id:'a',base:0},'You',5,'x');assert.equal(b.notes[0]!.text,'First');
});
test('note limits count UTF-8 bytes, note length, history and total notes',()=>{
  assert.throws(()=>editNotebook(emptyNotebook(),put('a','Pond','x'.repeat(8001)),'You',1,'x'));
  let b=emptyNotebook();for(let i=0;i<300;i++)b=editNotebook(b,put('n'+i,'Note '+i,''),'You',i,'x');
  assert.throws(()=>editNotebook(b,put('extra','Too many',''),'You',301,'x'));
  b=emptyNotebook();for(let i=0;i<40;i++)b=editNotebook(b,put('n'+i,'Note '+i,'🌲'.repeat(1000)),'You',i,'x');
  assert.throws(()=>{for(let i=40;i<100;i++)b=editNotebook(b,put('n'+i,'Note '+i,'🌲'.repeat(1000)),'You',i,'x');});
});
test('vault ZIP round trips unicode and links as plain Markdown',()=>{
  const files=[{name:'Pond.md',text:'# Pond\n[[Plans]]\n🌲'},{name:'Plans.md',text:'**Try tomorrow.**'}];
  assert.deepEqual(readVaultZip(vaultZip(files)),files);
  assert.deepEqual(readVaultZip(vaultZip([])),[]);
});
test('vault refuses traversal, device names, damaged CRC and compressed entries',()=>{
  for(const name of ['../lost.md','a/b.md','a\\b.md','NUL.md','CON.md','c:bad.md','.hidden.md'])assert.throws(()=>vaultZip([{name,text:'x'}]));
  const zip=vaultZip([{name:'Pond.md',text:'x'}]);zip[37]^=1;assert.throws(()=>readVaultZip(zip));
  const compressed=vaultZip([{name:'Pond.md',text:'x'}]);compressed[8]=8;assert.throws(()=>readVaultZip(compressed));
});
