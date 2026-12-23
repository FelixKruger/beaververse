// The one page where a person says yes to an AI. It holds no secrets itself and runs nothing but its own few lines.
// It finds their beaver by itself in the browser they play in. Anywhere else it asks for the six letters from the town, and the town asks them there.
import { PAGE_CSS } from '../shared/page.ts';
import { PROTOCOL } from '../shared/protocol.ts';
import { PAGE as W } from '../src/ui/agent-words.ts';
const escape = (s: string) => s.replace(/[&<>"']/g,c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]!));
/** Words that go into the script. A "<" in one of them could otherwise end it. */
const js = (v: unknown) => JSON.stringify(v).replace(/</g, '\\u003c');

export function connectPage({ id, csrf, name, program, client, redirect, nonce }: { id: string; csrf: string; name: string; program: string; client: string; redirect: string; nonce: string }): string {
  const to = new URL(redirect), who = to.protocol === 'http:' ? W.here : W.there(to.host);
  return `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${W.title}</title><style nonce="${nonce}">${PAGE_CSS}
  body{display:grid;place-items:center;padding:max(1rem,env(safe-area-inset-top)) .8rem 1.2rem}main{width:min(33rem,100%);padding:1.7rem clamp(1.3rem,6vw,2.2rem) 1.5rem;display:grid;gap:1rem}
  section{display:grid;gap:1rem}.town{letter-spacing:.02em}.beaver{display:flex;align-items:center;gap:.8rem}.beaver svg{width:3.6rem;height:3.6rem;flex:none}.name{font-size:1.3rem;font-weight:600}
  .buttons{display:flex;flex-wrap:wrap;gap:.6rem}.buttons .peg:first-child{flex:1 1 11rem}#error{color:#9a2f1f;font-weight:600}#error:empty{display:none}
  .letters{display:flex;gap:.6rem}.letters input{flex:1;min-width:0;height:3.6rem;padding:0 0 0 .35em;border:0;background:#fbf1da;color:#24150e;font-weight:600;font-size:1.9rem;font-family:inherit;border-radius:0;letter-spacing:.35em;text-transform:uppercase;text-align:center;box-shadow:inset 0 0 0 2px #a98753}.letters input::placeholder{color:#c9b183}
  details{color:#5b4433;font-size:.95rem}summary{cursor:pointer;min-height:2.2rem;display:list-item;align-content:center}code{display:block;overflow-wrap:anywhere;font:13px/1.6 ui-monospace,Consolas,monospace}.foot{display:grid;gap:.15rem;border-top:2px dashed #b4935f;padding-top:.8rem}
  </style><main class="sheet"><p class="town dim">Nearly</p><h1 id="title">${escape(W.asks(name))}</h1>
  <section id="known" hidden><div class="beaver" id="face"></div><p>${W.rights}</p><p class="buttons"><button class="peg" id="yes" disabled>${W.allow}</button><button class="peg slip" id="no">${W.deny}</button></p><p class="small dim">${W.careful} ${W.after}</p></section>
  <section id="pair" hidden><h2 id="ask">${W.letters}</h2><form class="letters" id="form"><input id="code" maxlength="12" placeholder="······" aria-labelledby="ask" autocomplete="off" autocapitalize="characters" spellcheck="false" enterkeyhint="go"><button class="peg" id="ring">${W.lettersGo}</button></form><p class="small dim">${W.lettersMore}</p></section>
  <section id="look" hidden><h2>${W.look}</h2><p>${W.lookMore}</p><p class="cloth pair" id="match"></p><p class="small dim breath">${W.waiting}</p></section>
  <p id="error" role="alert"></p>
  <div class="foot" id="foot"><details><summary>${W.details}</summary><p>${escape(who)}</p>${W.program}<code>${escape(program)}<br>${escape(client)}</code>${W.returns}<code>${escape(redirect)}</code><p>${W.notebook}</p></details><button class="quiet" id="other" hidden>${W.other}</button><button class="quiet" id="new" hidden>${W.newcomer}</button><button class="peg" id="make" hidden>${W.make}</button></div></main><script nonce="${nonce}">
  const $=n=>document.getElementById(n),W=${js({ for: W.for, failed: W.failed, no: W.no, late: W.late, going: W.going, wrong: W.wrong })},ask={id:${js(id)},csrf:${js(csrf)}};
  const slot='beaver.save:'+location.origin;let save={},key='';try{save=JSON.parse(localStorage.getItem(slot)||localStorage.getItem('beaver.save')||'{}');key=save.key||'';}catch{}
  // A click meant for another window must not land on "Let it in".
  let known=false,calm=0,busy=false,over=false;const settle=()=>{$('yes').disabled=true;clearTimeout(calm);if(known&&document.visibilityState==='visible')calm=setTimeout(()=>{$('yes').disabled=!known;},700);};addEventListener('focus',settle);document.addEventListener('visibilitychange',settle);
  const only=n=>{for(const s of ['known','pair','look'])$(s).hidden=s!==n;$('other').hidden=n!=='known';$('new').hidden=n!=='pair';$('make').hidden=true;$('error').textContent='';if(n==='pair')$('code').focus();};
  const post=(path,body)=>fetch(path,{method:'POST',headers:{'Content-Type':'application/json',...(key?{Authorization:'Bearer '+key}:{})},body:JSON.stringify({...ask,...body})}).then(async r=>({ok:r.ok,status:r.status,...await r.json()}));
  const leave=(to,words)=>{over=true;only('');$('foot').hidden=true;$('title').textContent=words;setTimeout(()=>location.replace(to),500);};
  const stop=words=>{over=true;only('');$('foot').hidden=true;$('title').textContent=words;};
  function face(p){const ns='http://www.w3.org/2000/svg',svg=document.createElementNS(ns,'svg'),b=document.createElement('span');svg.setAttribute('viewBox','0 0 80 80');svg.setAttribute('aria-hidden','true');const part=(tag,a)=>{const el=document.createElementNS(ns,tag);for(const [k,v] of Object.entries(a))el.setAttribute(k,v);svg.append(el);};const fur='hsl('+((Number(p.coat.fur)+26)%360)+' 32% 38%)';part('circle',{cx:18,cy:21,r:11,fill:fur});part('circle',{cx:62,cy:21,r:11,fill:fur});part('ellipse',{cx:40,cy:42,rx:30,ry:29,fill:fur});part('ellipse',{cx:40,cy:51,rx:22,ry:17,fill:'#c59868'});part('circle',{cx:28,cy:34,r:3,fill:'#21160f'});part('circle',{cx:52,cy:34,r:3,fill:'#21160f'});part('ellipse',{cx:40,cy:47,rx:7,ry:5,fill:'#382317'});part('rect',{x:33,y:54,width:6,height:10,fill:'#f7edce'});part('rect',{x:41,y:54,width:6,height:10,fill:'#f7edce'});part('path',{d:'M16 65 Q40 78 64 65 L64 73 Q40 84 16 73 Z',fill:p.coat.scarf});b.className='name';b.id='person';b.textContent=W.for+' '+p.name;$('face').replaceChildren(svg,b);known=true;only('known');settle();}
  function make(){const ws=new WebSocket(location.origin.replace(/^http/,'ws')+'/live');ws.onopen=()=>ws.send(JSON.stringify({t:'hello',v:${PROTOCOL},key:key||null,name:null,coat:null,room:null}));ws.onmessage=e=>{const m=JSON.parse(e.data);if(m.t==='welcome'){key=m.key;save={...save,key,name:m.you.name,coat:m.you.coat};try{localStorage.setItem(slot,JSON.stringify(save));}catch{}face(m.you);ws.close();}};ws.onerror=()=>{$('error').textContent=W.failed;};}
  if(key)fetch('/me/identity',{headers:{Authorization:'Bearer '+key}}).then(async r=>{if(r.ok)face(await r.json());else only('pair');}).catch(()=>only('pair'));else only('pair');
  $('new').onclick=()=>{$('new').hidden=true;$('make').hidden=false;$('make').focus();};$('make').onclick=make;$('other').onclick=()=>only('pair');
  async function answer(yes){if(busy)return;busy=true;$('yes').disabled=true;try{const r=await post('/oauth/approve',{yes});if(!r.ok)throw Error(r.why||'');leave(r.redirect,yes?W.going:W.no);}catch(e){$('error').textContent=e.message||W.failed;busy=false;settle();}}
  $('yes').onclick=()=>answer(true);$('no').onclick=()=>answer(false);
  const letters=()=>$('code').value.toUpperCase().replace(/[^A-Z]/g,'');
  async function ring(){if(busy||letters().length!==6)return;busy=true;$('error').textContent='';try{const r=await post('/oauth/pair',{code:letters()});if(r.status===403){stop(r.why||W.late);return;}if(!r.ok){$('code').value='';throw Error(r.why||W.wrong);}$('match').textContent=r.match;only('look');wait();}catch(e){$('error').textContent=e.message||W.failed;$('code').focus();}finally{busy=false;}}
  $('form').onsubmit=e=>{e.preventDefault();ring();};$('code').oninput=()=>{if(letters().length===6)ring();};
  async function wait(){while(!over){await new Promise(ok=>setTimeout(ok,1000));let r;try{r=await post('/oauth/paired',{});}catch{continue;}if(r.waiting)continue;if(r.redirect)leave(r.redirect,r.yes?W.going:W.no);else stop(r.why||W.late);return;}}
  </script></html>`;
}
