import { checkNotebook, editNotebook, emptyNotebook } from '../../shared/notes.ts';
import type { Notebook, NoteEdit } from '../../shared/notes.ts';
import { newId, sha256 } from '../../shared/small.ts';
import { currentTown, saveKey } from '../net/town.ts';
export const privateKey = (): string => { try { return JSON.parse(localStorage.getItem(saveKey()) ?? (currentTown()===location.origin?localStorage.getItem('beaver.save'):null) ?? '{}').key ?? ''; } catch { return ''; } };
export async function privateCall(path: string, body?: unknown): Promise<Response> {
  const origin = currentTown(); if (!origin) throw new Error('No town.');
  return fetch(origin+path, { method:body === undefined?'GET':'POST', headers:{Authorization:'Bearer '+privateKey(),...(body === undefined?{}:{'Content-Type':'application/json'})}, ...(body === undefined?{}:{body:JSON.stringify(body)}), signal:AbortSignal.timeout(4000) });
}
interface Local { book: Notebook; pending: NoteEdit[] }
export class Notes {
  book = emptyNotebook(); pending = false; private gone = false;
  /** One drawer for each beaver who has used this browser. */
  private get slot(): string {
    const key = privateKey(), plain = saveKey()+':notes';
    if (!key) return plain;
    const own = plain+':'+sha256(key).slice(0,16), loose = localStorage.getItem(plain);
    // Written before the town had given this beaver a key, or by an older version that had a single drawer.
    if (loose) { if (localStorage.getItem(own) === null) localStorage.setItem(own, loose); localStorage.removeItem(plain); }
    return own;
  }
  changed: () => void = () => {};
  constructor() { this.read(); window.addEventListener('storage',e => { if(e.key === this.slot){this.read();this.changed();} }); }
  private read(): Local { let local:Local = {book:emptyNotebook(),pending:[]}; try {local=JSON.parse(localStorage.getItem(this.slot)??JSON.stringify(local));}catch{/* empty */} this.book=local.book;this.pending=!!local.pending.length;return local; }
  private write(local: Local): void { const text=JSON.stringify(local),changed=text!==localStorage.getItem(this.slot);localStorage.setItem(this.slot,text);this.book=local.book;this.pending=!!local.pending.length;if(changed)this.changed(); }
  private async lock(run: () => Promise<void> | void): Promise<void> { if(navigator.locks) await navigator.locks.request(this.slot,run);else await run(); }
  /** Everything this browser holds of this beaver's notes. Call it while their key is still known. */
  wipe(): void { this.gone = true; localStorage.removeItem(this.slot); this.book = emptyNotebook(); this.pending = false; }
  async edit(op: NoteEdit): Promise<void> {
    await this.lock(() => {
      const local=this.read(),book=editNotebook(local.book,op,'You',Date.now(),newId('n')),earlier=local.pending.find(q=>q.id===op.id);
      if(earlier){local.pending=local.pending.filter(q=>q.id!==op.id);if(op.action==='undo'){const restored=book.notes.find(n=>n.id===op.id);op=restored?{action:'put',id:restored.id,title:restored.title,text:restored.text,base:earlier.base}:{action:'delete',id:op.id,base:earlier.base};}else op={...op,base:earlier.base};}
      local.pending.push(op);this.write({...local,book});
    });
    void this.sync();
  }
  async allow(yes: boolean): Promise<void> { const r=await privateCall('/me/notebook',{action:'allow',yes});if(!r.ok)throw new Error();await this.sync(); }
  async sync(): Promise<void> {
    if(!privateKey() || !navigator.onLine)return;
    const slot = this.slot, mine = () => this.slot === slot && !this.gone;
    await this.lock(async()=>{
      // Somebody else may be playing in this browser by the time the town answers, or this beaver may have been forgotten.
      if(!mine())return;
      const local=this.read();
      try {
        const r=await privateCall('/me/notebook');if(!r.ok)return;
        let book=await r.json() as Notebook;checkNotebook(book);if(!mine())return;
        while(local.pending.length){const op=local.pending[0]!,kept=await privateCall('/me/notebook',op);if(!kept.ok)throw new Error();book=await kept.json() as Notebook;if(!mine())return;local.pending.shift();this.write({book:local.pending.length?local.book:book,pending:local.pending});}
        this.write({book,pending:[]});
      }catch{/* The local copy and queue remain. */}
    });
  }
}
let sharedNotes: Notes | null=null;
export const notebook = ():Notes => sharedNotes ??= new Notes();
export function offlineMoment(text:string):void {
  const notes=notebook(),day=new Date().toISOString().slice(0,10),old=notes.book.notes.find(n=>n.id==='day-'+day);
  void notes.edit({action:'put',id:'day-'+day,title:day,text:(old?old.text+'\n':'')+'- '+text,base:old?.rev??0}).catch(()=>{});
}
