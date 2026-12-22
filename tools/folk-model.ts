// Ten actual exchanges with an already installed local model. No downloads and no player data.
import { mkdirSync, writeFileSync } from 'node:fs';
import { MemoryStore } from '../shared/room.ts';
import { talkContext } from '../shared/folk-talk.ts';
import { modelFor, promptFor, TalkService } from '../server/talk.ts';

const installed=await fetch('http://127.0.0.1:11434/api/tags').then(r=>r.json());
const name=installed.models.map((m:{name:string})=>m.name).find((n:string)=>n==='huihui_ai/qwen2.5-abliterate:7b-instruct-q4_K_M');
if(!name)throw new Error('The chosen small installed model is unavailable. Nothing was downloaded.');
const model=modelFor({provider:'openai',url:'http://127.0.0.1:11434/v1',model:name})!;
// Loading weights is a separate local benchmark, never the player's wait.
await model.run(promptFor(talkContext('pond',9,null,null)),AbortSignal.timeout(60000));
let clock=1800000000000,raw='';const service=new TalkService(new MemoryStore(),{provider:'openai',daily:100,timeoutMs:5000,transport:{async run(r,s){raw=await model.run(r,s);return raw;}}},()=>clock);
const exchanges=[];
for(const question of ['How does the pond work?','How many logs so far?','What does a chewed log do?','Who made this?','Where is the fire?','Lead me to the fire','Give me a dare','Who is Bramble?','Are these visitors?','What is beyond the sky?']){
  const c=talkContext(question,9,{name:'A crooked stool',maker:'the town'},null),start=performance.now();raw='';const answer=await service.answer('synthetic-visit',c);exchanges.push({question,raw,answer,ms:performance.now()-start});clock+=9000;
}
mkdirSync('artifacts/folk',{recursive:true});writeFileSync('artifacts/folk/local-model.json',JSON.stringify({model:name,exchanges},null,2));console.log(JSON.stringify({model:name,exchanges}));
