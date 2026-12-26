// Keep the raw samples: wall-clock pauses and garbage collection are part of a real JavaScript measurement.
import { mkdirSync, writeFileSync } from 'node:fs';
import { FolkSim } from '../shared/folk.ts';

const warm=new FolkSim();for(let i=0;i<400;i++)warm.step([{id:'fixture',at:[-2.6,0,12.4],mode:'stand'}],[],true);
const runs=[];
for(let run=0;run<5;run++){
  const s=new FolkSim(71),samples:number[]=[];
  for(let i=0;i<1800;i++){const start=performance.now();s.step([{id:'fixture',at:[-2.6,0,12.4],mode:'stand'}],[],true);samples.push(performance.now()-start);}
  const sorted=samples.slice().sort((a,b)=>a-b);runs.push({run,mean:samples.reduce((a,b)=>a+b,0)/samples.length,p99:sorted[1782],max:sorted.at(-1),bytes:JSON.stringify(s.views()).length,logs:s.movedLogs,lamps:s.lamps.size,samples});
}
mkdirSync('artifacts/folk',{recursive:true});writeFileSync('artifacts/folk/steps.json',JSON.stringify(runs,null,2));console.log(JSON.stringify(runs.map(({samples,...r})=>r)));
