import { links } from '../../shared/notes.ts';
import { vaultZip } from '../../shared/vault.ts';
import { newId } from '../../shared/small.ts';
import { notebook, privateCall } from '../game/notebook.ts';
import { saveKey } from '../net/town.ts';
import { h } from './dom.ts';
import { NOTEBOOK as W } from './words.ts';
import { BRING } from './agent-words.ts';
const button=(text:string,run:()=>void)=>h('button',{type:'button',class:'quiet',onclick:run},text);
/** Markdown is built out of elements. Neither HTML nor external images are rendered. */
export function markdown(text:string, follow:(title:string)=>void): HTMLElement {
  const out=h('div',{class:'markdown'});
  for(const line of text.split('\n')){
    const heading=/^(#{1,3}) (.*)$/.exec(line),p=heading?h(heading[1]!.length===1?'h3':'h4',{},''):h('p',{});
    const content=heading?heading[2]!:line;
    for(const part of content.split(/(\[\[[^\]\n]+\]\]|\*\*[^*]+\*\*|`[^`]+`)/g)){
      if(part.startsWith('[[')){const target=part.slice(2,-2).split('|')[0]!.split('#')[0]!;p.append(button(part.slice(2,-2).split('|')[1]??target,()=>follow(target)));}
      else if(part.startsWith('**'))p.append(h('strong',{},part.slice(2,-2)));
      else if(part.startsWith('`'))p.append(h('code',{},part.slice(1,-1)));
      else p.append(part);
    }
    out.append(p);
  }
  return out;
}
export class NotebookUI {
  readonly el=h('div',{class:'notebook'});
  readonly notes=notebook();
  private selected:string|null=null;
  private query='';private editing=false;private dirty=false;
  constructor(){this.notes.changed=()=>{if(!this.dirty)this.render();};this.render();setInterval(()=>{if(this.el.isConnected)void this.notes.sync();},2000);}
  open():HTMLElement{void this.notes.sync();if(!this.el.isConnected)this.render();return this.el;}
  private follow(title:string):void{const n=this.notes.book.notes.find(n=>n.title.toLowerCase()===title.toLowerCase());this.selected=n?.id??newId('n');this.editing=!n;this.render(n?undefined:title);}
  private render(newTitle?:string):void{
    const book=this.notes.book,n=book.notes.find(n=>n.id===this.selected);
    const search=h('input',{type:'search','aria-label':W.search,placeholder:W.search,value:this.query,oninput:()=>{this.query=search.value;list();}});
    const rows=h('div',{class:'note-list'}),list=()=>rows.replaceChildren(...book.notes.filter(n=>(n.title+'\n'+n.text).toLowerCase().includes(this.query.toLowerCase())).sort((a,b)=>b.at-a.at).map(n=>button(n.title,()=>{this.selected=n.id;this.editing=false;this.dirty=false;this.render();})));
    list();
    const status=h('p',{class:'dim',role:'status'},this.notes.pending?W.pending:W.kept),error=h('p',{class:'why',role:'alert'});
    const act=(run:()=>Promise<void>)=>{void run().catch(()=>{error.textContent=W.failed;});};
    const allow=h('input',{type:'checkbox','aria-label':W.allow,...(book.agent?{checked:true}:{}),onchange:()=>{allow.disabled=true;void this.notes.allow(allow.checked).catch(()=>{allow.checked=book.agent;error.textContent=W.failed;}).finally(()=>{if(allow.isConnected)allow.disabled=false;});}});
    const importFiles=h('input',{type:'file',multiple:true,accept:'.md',hidden:true,onchange:()=>act(async()=>{const files=[...(importFiles.files??[])];if(files.length>300)throw Error();for(const f of files){if(f.size>32_000)throw Error();const text=await f.text(),title=f.name.replace(/\.md$/i,'');const old=this.notes.book.notes.find(n=>n.title===title);await this.notes.edit({action:'put',id:old?.id??newId('n'),title,text,base:old?.rev??0});}})});
    importFiles.setAttribute('webkitdirectory','');
    const tools=h('div',{class:'choices'},button(W.new,()=>{this.selected=newId('n');this.editing=true;this.dirty=false;this.render(W.untitled);}),button(W.export,()=>this.download()),button(W.import,()=>importFiles.click()),importFiles);
    const content=h('section',{});
    if(this.selected){
      const title=h('input',{type:'text',value:newTitle??n?.title??'',maxlength:100,'aria-label':W.name});
      const text=h('textarea',{class:'plain',rows:10,maxlength:8000,'aria-label':W.text},n?.text??'');
      title.oninput=text.oninput=()=>{this.dirty=true;};
      if(this.editing){content.append(title,text,button(W.save,()=>{const op={action:'put' as const,id:this.selected!,title:title.value,text:text.value,base:n?.rev??0};this.dirty=false;this.editing=false;act(()=>this.notes.edit(op));}),button(W.read,()=>{this.editing=false;this.dirty=false;this.render();}));}
      else if(n){content.append(h('h3',{},n.title),h('small',{},W.by(n.by)),markdown(n.text,t=>this.follow(t)),h('div',{class:'choices'},button(W.edit,()=>{this.editing=true;this.render();}),button(W.remove,()=>act(async()=>{await this.notes.edit({action:'delete',id:n.id,base:n.rev});this.selected=null;this.render();}))));}
      const undo=book.undo.findLast(u=>u.id===this.selected);if(undo)content.append(button(W.undo,()=>act(()=>this.notes.edit({action:'undo',id:this.selected!,base:n?.rev??0}))));
      if(n){content.append(h('h4',{},W.links));for(const back of book.notes.filter(q=>links(q.text).some(t=>t.toLowerCase()===n.title.toLowerCase())))content.append(button(back.title,()=>this.follow(back.title)));}
    }else { content.append(h('p',{},book.notes.length?W.pick:W.empty));const undo=book.undo.at(-1);if(undo)content.append(button(W.undo,()=>act(()=>this.notes.edit({action:'undo',id:undo.id,base:book.notes.find(n=>n.id===undo.id)?.rev??0})))); }
    this.el.replaceChildren(h('p',{class:'lead'},W.more),tools,search,rows,status,content,error,h('label',{},allow,' ',W.allow),h('p',{class:'dim'},W.permission),button(W.forget,()=>this.forget()));
  }
  private download():void{const files=this.notes.book.notes.map(n=>({name:n.title+'.md',text:n.text}));const zip=vaultZip(files),a=h('a',{download:'Nearly-notebook.zip',href:URL.createObjectURL(new Blob([zip as BlobPart],{type:'application/zip'}))});a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000);}
  private forget():void{
    const take=h('input',{type:'checkbox'}),why=h('p',{role:'alert'});
    const archive=button(W.archive,()=>{void privateCall('/me/archive').then(async r=>{if(!r.ok)throw Error();const a=h('a',{download:'Nearly-creations.json',href:URL.createObjectURL(new Blob([await r.text()],{type:'application/json'}))});a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000);}).catch(()=>{why.textContent=W.failed;});});
    this.el.replaceChildren(h('h3',{},W.forget),h('p',{},W.forgetMore),button(W.export,()=>this.download()),archive,h('label',{},take,' ',W.take),why,button(W.confirm,()=>{void privateCall('/me/forget',{confirm:'forget',take:take.checked}).then(async r=>{if(!r.ok)throw Error();window.dispatchEvent(new Event('beaver-forgotten'));notebook().wipe();const others=JSON.parse(localStorage.getItem(saveKey())??'{}').others;if(others?.length)localStorage.setItem(saveKey(),JSON.stringify({others}));else localStorage.removeItem(saveKey());localStorage.removeItem('beaver.save');this.el.replaceChildren(h('p',{},W.forgotten));}).catch(()=>{why.textContent=W.failed;});}),button(W.cancel,()=>this.render()));
  }
}
/** The AIs that may come back by themselves. Nothing is shown when there are none, or only the one that is here anyway. */
export function agentManagement(here?: string):HTMLElement{
  const el=h('section',{class:'let-in',hidden:true},h('h3',{},BRING.manage));
  void privateCall('/me/agents').then(async r=>{
    if(!r.ok)return;
    const all=await r.json() as {id:string;name:string;last:number}[];
    if(!all.length || (here && all.length===1))return;
    el.hidden=false;
    for(const g of all.sort((a,b)=>b.last-a.last)){const row=h('div',{class:'let'},h('span',{},h('b',{},g.name),h('small',{},BRING.last(new Date(g.last).toLocaleString([], {day:'numeric',month:'short',hour:'2-digit',minute:'2-digit'})))),button(BRING.remove,()=>{void privateCall('/me/agents',{id:g.id}).then(r=>{if(r.ok){row.remove();if(!el.querySelector('.let'))el.hidden=true;}}).catch(()=>{});}));el.append(row);}
  }).catch(()=>{});
  return el;
}
