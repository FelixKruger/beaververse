// Disposable loopback-only fixture. A controllable clock and stand-in brain are never production routes.
import { createServer } from 'node:http';
import { resolve, join } from 'node:path';
import { WebSocketServer } from 'ws';
import { liveTown } from '../server/live.ts';
import { sqliteStore } from '../server/store.ts';
import { fileServer } from '../server/files.ts';

let clock = Date.now();
const store = sqliteStore(join(process.env.DATA_DIR!, 'town.db'));
const live = liveTown(store, { now: () => clock, talk: { provider: 'openai', daily: 100, transport: { async run(r) { const c=JSON.parse(r.messages[1]!.content); return JSON.stringify({fact:c.facts[0].id,voice:'puzzled',action:c.actions.at(-1)}); } } } });
const files=fileServer(resolve('dist'));
const http=createServer((req,res)=>{
  const path=new URL(req.url!,'http://fixture').pathname;
  if(path==='/fixture/advance'&&req.method==='POST') { for(let i=0;i<100;i++){clock+=100;live.tick();}res.end('ten seconds');return; }
  if(path==='/fixture/off'&&req.method==='POST'){live.talk.off();res.end('off');return;}
  if(path==='/fixture/state'){res.setHeader('Content-Type','application/json');res.end(JSON.stringify([...live.rooms.values()].map(r=>({room:r.id,folk:r.folk.sim.views(),game:r.folk.sim.game,time:r.folk.sim.time,logs:r.folk.sim.movedLogs}))));return;}
  if(path==='/health'){res.end('{}');return;}
  void files(req,res,path);
});
const sockets=new WebSocketServer({noServer:true});
http.on('upgrade',(req,socket,head)=>sockets.handleUpgrade(req,socket,head,ws=>{const line=live.connect({...ws,get readyState(){return ws.readyState;},get bufferedAmount(){return ws.bufferedAmount;},send:text=>ws.send(text),terminate:()=>ws.terminate(),close:(c,w)=>ws.close(c,w)},'local',`http://${req.headers.host}`);ws.on('message',data=>{const text=String(data);live.hear(line,JSON.parse(text),text.length);});ws.on('close',()=>live.disconnect(line));}));
const timer=setInterval(()=>{clock+=100;live.tick();},100);
http.listen(Number(process.env.PORT),'127.0.0.1',()=>console.log('Nearly is open at http://127.0.0.1:'+(http.address() as import('node:net').AddressInfo).port));
process.on('SIGTERM',()=>{clearInterval(timer);live.close();store.close();http.close();});
